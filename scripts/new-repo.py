#!/usr/bin/env python3
"""Create a product frontend repository from the Next.js template.

Usage: python3 scripts/new-repo.py --name "Sample Product" --slug sample-product \\
           --pitch "One line." --target <dir> [--modules Orders,session-packs] \\
           [--date YYYY-MM-DD] [--no-git]
Exit code: 2 on bad input or a leftover token, otherwise 0."""
import argparse, datetime, json, os, re, shutil, subprocess, sys

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
TEMPLATE = os.path.join(REPO, "template")
MODULE_TEMPLATE = os.path.join(REPO, "module-template")
OVERLAYS = os.path.join(REPO, "overlays")
DEFAULT_OVERLAY = "cloudflare"

TOKEN_RE = re.compile(r"\{\{[A-Z][A-Z0-9_]*\}\}")
SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]*$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
KEBAB_RE = re.compile(r"^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$")
STUDLY_RE = re.compile(r"^[A-Z][A-Za-z0-9]*$")
BAD_NAME_CHARS = '"\'\\$&<>\n\r'
# Compared after normalization to kebab-case.
SAMPLE_FEATURE = "health"
REFUSED_FEATURES = {"global-ui", "lib", "constants", "providers", "types", "app", "api", "cached", "tests"}
# Never copied from the template, the overlay or the module scaffold.
SKIP_NAMES = {"node_modules", ".next", ".open-next", ".wrangler", "__pycache__", ".DS_Store"}
JSON_SUFFIXES = (".json", ".jsonc")
# Files at the root of an overlay that describe the overlay and stay in this repository. The overlay README would
# otherwise replace the product README.
OVERLAY_META_FILES = {"README.md", "overlay.json"}


class InputError(Exception):
    pass


def substitute(text, tokens):
    for key, value in tokens.items():
        text = text.replace(key, value)
    return text


def substitute_file_text(name, text, tokens):
    """JSON files get JSON-escaped values, so a quote in the pitch cannot break them."""
    if not name.endswith(JSON_SUFFIXES):
        return substitute(text, tokens)
    escaped = {k: json.dumps(v, ensure_ascii=False)[1:-1] for k, v in tokens.items()}
    return substitute(text, escaped)


def copy_symlink(src, dest):
    if os.path.lexists(dest):
        os.remove(dest)
    os.symlink(os.readlink(src), dest)


def copy_tree(source, target, tokens, skip_root_files=()):
    """Copy source into target, substituting tokens in names and text. Existing files are overwritten.
    `skip_root_files` names files at the root of source that are not copied.

    Symlinks are copied as symlinks, never followed: os.walk lists a symlink to a directory in
    `dirs` without descending, and shutil.copy would follow a symlink to a file."""
    for root, dirs, files in os.walk(source, followlinks=False):
        dirs[:] = sorted(d for d in dirs if d not in SKIP_NAMES)
        rel_root = os.path.relpath(root, source)
        dest_root = target if rel_root == "." else os.path.join(target, substitute(rel_root, tokens))
        os.makedirs(dest_root, exist_ok=True)
        for name in dirs:
            src = os.path.join(root, name)
            if os.path.islink(src):
                copy_symlink(src, os.path.join(dest_root, substitute(name, tokens)))
        for name in sorted(files):
            if name in SKIP_NAMES or (rel_root == "." and name in skip_root_files):
                continue
            src = os.path.join(root, name)
            dest = os.path.join(dest_root, substitute(name, tokens))
            if os.path.islink(src):
                copy_symlink(src, dest)
                continue
            if os.path.lexists(dest):
                os.remove(dest)
            try:
                with open(src, encoding="utf-8", newline="") as f:
                    text = f.read()
            except UnicodeDecodeError:
                shutil.copy2(src, dest)
                continue
            with open(dest, "w", encoding="utf-8", newline="") as f:
                f.write(substitute_file_text(name, text, tokens))
            shutil.copymode(src, dest)


def apply_overlay(overlay_dir, target, tokens):
    """Copy an overlay folder on top of the generated repo. A missing folder is a warning, not an error."""
    if not os.path.isdir(overlay_dir):
        print(f"warning: overlay folder {overlay_dir} not found; continuing without it", file=sys.stderr)
        return False
    copy_tree(overlay_dir, target, tokens, skip_root_files=OVERLAY_META_FILES)
    return True


def leftover_tokens(target):
    found = []
    for root, dirs, files in os.walk(target, followlinks=False):
        dirs[:] = [d for d in dirs if d not in (".git", "node_modules", ".next", ".open-next", ".wrangler")]
        for name in dirs + files:
            if TOKEN_RE.search(name):
                found.append(os.path.relpath(os.path.join(root, name), target))
        for name in files:
            path = os.path.join(root, name)
            if os.path.islink(path):
                continue
            try:
                with open(path, encoding="utf-8") as f:
                    if TOKEN_RE.search(f.read()):
                        found.append(os.path.relpath(path, target))
            except UnicodeDecodeError:
                pass
    return sorted(set(found))


def to_kebab(item):
    """Orders, SessionPacks, orders and session-packs all work. Anything else raises InputError."""
    if KEBAB_RE.match(item):
        return item
    if STUDLY_RE.match(item):
        words = re.sub(r"(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])", "-", item)
        return words.lower()
    raise InputError(f"feature name {item!r} must be StudlyCase (Orders, SessionPacks) or lowercase kebab-case (orders, session-packs), letters and digits only")


def to_pascal(kebab):
    return "".join(word[:1].upper() + word[1:] for word in kebab.split("-"))


def parse_modules(raw):
    """Return a list of (kebab, pascal) pairs from the --modules value."""
    if not raw:
        return []
    seen = {}
    modules = []
    for item in (part.strip() for part in raw.split(",")):
        if not item:
            raise InputError("--modules has an empty name; check for a stray comma or space")
        kebab = to_kebab(item)
        if kebab == SAMPLE_FEATURE:
            raise InputError(f"feature name {item!r} is already in the template (src/features/{SAMPLE_FEATURE})")
        if kebab in REFUSED_FEATURES:
            raise InputError(f"feature name {item!r} becomes {kebab!r}, which is reserved for shared code")
        if kebab in seen:
            raise InputError(f"feature name {item!r} is listed twice: it becomes {kebab!r}, the same as {seen[kebab]!r}")
        seen[kebab] = item
        modules.append((kebab, to_pascal(kebab)))
    return modules


def validate(args):
    if not args.name.strip() or any(c in args.name for c in BAD_NAME_CHARS):
        raise InputError("--name must be non-empty and contain no double quote, apostrophe, backslash, dollar sign, ampersand, less-than or greater-than sign, or newline")
    if not SLUG_RE.match(args.slug) or args.slug.endswith("-") or "--" in args.slug:
        raise InputError("--slug must be lowercase letters, digits and single hyphens, starting with a letter or digit, with no trailing hyphen, for example sample-product")
    if "\n" in args.pitch or "\r" in args.pitch:
        raise InputError("--pitch must be one line")
    if not DATE_RE.match(args.date):
        raise InputError(f"--date must be YYYY-MM-DD, got {args.date!r}")
    try:
        datetime.date.fromisoformat(args.date)
    except ValueError:
        raise InputError(f"--date must be a real date in YYYY-MM-DD form, got {args.date!r}")
    return parse_modules(args.modules)


def run_git(target, *args):
    subprocess.run(["git", *args], cwd=target, check=True, stdout=subprocess.DEVNULL)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--name", required=True, help="product name, e.g. 'Sample Product'")
    ap.add_argument("--slug", required=True, help="product slug, e.g. sample-product")
    ap.add_argument("--pitch", required=True, help="one-line product pitch")
    ap.add_argument("--target", required=True, help="directory to create the repository in")
    ap.add_argument("--modules", help="comma-separated feature names to scaffold, StudlyCase or kebab-case, e.g. Orders,session-packs")
    ap.add_argument("--date", default=datetime.date.today().isoformat(), help="YYYY-MM-DD, default today")
    ap.add_argument("--no-git", action="store_true", help="skip git init and the first commit")
    args = ap.parse_args(argv)

    try:
        modules = validate(args)
    except InputError as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    target = os.path.abspath(args.target)
    if os.path.exists(target) and (not os.path.isdir(target) or os.listdir(target)):
        print(f"error: {target} exists and is not an empty directory; refusing to write into it", file=sys.stderr)
        return 2

    tokens = {"{{PRODUCT_NAME}}": args.name, "{{PRODUCT_SLUG}}": args.slug,
              "{{PRODUCT_PITCH}}": args.pitch, "{{DATE}}": args.date}
    os.makedirs(target, exist_ok=True)
    copy_tree(TEMPLATE, target, tokens)
    apply_overlay(os.path.join(OVERLAYS, DEFAULT_OVERLAY), target, tokens)
    for kebab, pascal in modules:
        copy_tree(MODULE_TEMPLATE, target, {**tokens, "{{MODULE}}": kebab, "{{MODULE_PASCAL}}": pascal})

    left = leftover_tokens(target)
    if left:
        print("error: unreplaced {{ tokens remain in:", file=sys.stderr)
        for rel in left:
            print(f"  {rel}", file=sys.stderr)
        return 2

    if not args.no_git:
        run_git(target, "init", "-b", "main")
        run_git(target, "add", "-A")
        run_git(target, "commit", "-m", f"Create the {args.name} frontend repo from the Next.js template")

    print(f"Created {target}")
    print(f"Features: {', '.join([SAMPLE_FEATURE, *(kebab for kebab, _ in modules)])}")
    print("Next: run the setup and check commands in .factory/recipe.yml")
    return 0


if __name__ == "__main__":
    sys.exit(main())
