#!/usr/bin/env python3
"""Keep template/.ai/rules/ in line with the Next.js Kanon in the public Kanon source repository.

The rule files are byte-for-byte copies of files in codysseydev/codyssey-skills at one pinned
commit. scripts/rules-manifest.json records that commit and, for every copy, its path under
template/.ai/rules/, its source path and its sha256. Bytes are read from the source repository's
git objects at the pinned commit, so a dirty or differently checked out working tree never leaks in.

What ships (source path in the source repository -> path under template/.ai/rules/):
    kanon/nextjs-kanon/references/*.md              -> *.md           (index.md and the seven core files)
    kanon/nextjs-kanon/references/add-ons/*.md      -> add-ons/*.md
    kanon/nextjs-kanon/references/overlays/*.md     -> overlays/*.md
    kanon/core-kanon/references/core.md             -> core.md        (the language-agnostic rules)

    python3 scripts/sync-rules.py                   write every copy from the pinned commit
    python3 scripts/sync-rules.py --check           offline: copies match the manifest, no extra files
    python3 scripts/sync-rules.py --update          move the pin to the newest main, rewrite copies and manifest
    python3 scripts/sync-rules.py --update --ref <rev>   move the pin to <rev> instead

This script lives at the template repository root, not under template/scripts/: the scripts/
folder of a generated product holds TypeScript and its JSON data files only (rule TOOLING-007).

Source of the references, first match wins:
    --skills <dir>, then the KANON_SKILLS_DIR environment variable (both: a git checkout of the
    Kanon source repository), then a shallow fetch into .cache/codyssey-skills (needs network)."""
import argparse, hashlib, json, os, re, subprocess, sys

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
MANIFEST = os.path.join(REPO, "scripts", "rules-manifest.json")
RULES = os.path.join(REPO, "template", ".ai", "rules")
CACHE = os.path.join(REPO, ".cache", "codyssey-skills")
SOURCE_REPOSITORY = "codysseydev/codyssey-skills"
SOURCE_URL = "https://github.com/" + SOURCE_REPOSITORY

# (pattern over the source path, template for the path under template/.ai/rules/)
LAYOUT = [
    (re.compile(r"^kanon/nextjs-kanon/references/((?:add-ons/|overlays/)?[^/]+\.md)$"), r"\1"),
    (re.compile(r"^kanon/core-kanon/references/core\.md$"), "core.md"),
]
# Folders whose every file should map. A file here that LAYOUT does not map is reported, not skipped silently.
WATCHED = ("kanon/nextjs-kanon/references/", "kanon/core-kanon/references/")


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def git(*args, cwd=None, binary=False):
    run = subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True)
    return run.stdout if binary else run.stdout.decode("utf-8").strip()


def has_commit(repo, commit):
    return subprocess.run(["git", "cat-file", "-e", commit + "^{commit}"], cwd=repo, capture_output=True).returncode == 0


def blob(repo, commit, path):
    return git("show", f"{commit}:{path}", cwd=repo, binary=True)


def source_paths(repo, commit):
    return git("ls-tree", "-r", "--name-only", commit, cwd=repo).splitlines()


def destination(source):
    for pattern, template in LAYOUT:
        m = pattern.match(source)
        if m:
            return m.expand(template)
    return None


def plan(repo, commit):
    """Returns ({path under rules dir: source path}, [source paths in watched folders that no layout rule maps])."""
    mapped, unmapped = {}, []
    for source in source_paths(repo, commit):
        dest = destination(source)
        if dest:
            mapped[dest] = source
        elif source.startswith(WATCHED):
            unmapped.append(source)
    return mapped, unmapped


def load_manifest(path=MANIFEST):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def manifest_text(commit, entries):
    doc = {
        "source": {"repository": SOURCE_REPOSITORY, "commit": commit},
        "files": [{"path": p, "source": s, "sha256": h} for p, (s, h) in sorted(entries.items())],
    }
    return json.dumps(doc, indent=2) + "\n"


def rule_files(rules_dir):
    found = []
    for root, _, names in os.walk(rules_dir):
        for name in names:
            found.append(os.path.relpath(os.path.join(root, name), rules_dir).replace(os.sep, "/"))
    return sorted(found)


def read_bytes(path):
    with open(path, "rb") as f:
        return f.read()


def write_bytes(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(data)


def check(rules_dir=RULES, manifest=None):
    """Offline. Returns the problems: a listed copy that is missing or differs, a file that is not listed."""
    files = (load_manifest() if manifest is None else manifest)["files"]
    problems = []
    for entry in files:
        target = os.path.join(rules_dir, entry["path"])
        if not os.path.isfile(target):
            problems.append(f"{entry['path']}: missing")
        elif sha256(read_bytes(target)) != entry["sha256"]:
            problems.append(f"{entry['path']}: differs from the manifest sha256")
    listed = {e["path"] for e in files}
    for path in rule_files(rules_dir) if os.path.isdir(rules_dir) else []:
        if path not in listed:
            problems.append(f"{path}: in .ai/rules/ but not in the manifest")
    return problems


def source_problems(repo, rules_dir=RULES, manifest=None):
    """Compares every copy with its source file at the pinned commit. Needs a git checkout that has the commit."""
    doc = load_manifest() if manifest is None else manifest
    commit = doc["source"]["commit"]
    problems = []
    for entry in doc["files"]:
        try:
            want = blob(repo, commit, entry["source"])
        except subprocess.CalledProcessError:
            problems.append(f"{entry['path']}: source {entry['source']} not found at {commit[:12]}")
            continue
        target = os.path.join(rules_dir, entry["path"])
        if not os.path.isfile(target):
            problems.append(f"{entry['path']}: missing")
        elif read_bytes(target) != want:
            problems.append(f"{entry['path']}: differs from {entry['source']} at {commit[:12]}")
        elif sha256(want) != entry["sha256"]:
            problems.append(f"{entry['path']}: manifest sha256 is not the sha256 of {entry['source']} at {commit[:12]}")
    return problems


def sync(repo, commit, rules_dir=RULES, manifest_path=MANIFEST, update=False):
    """Writes the copies (and, with `update`, the manifest) from `commit` of the source repository.
    Returns (notes, problems). Without `update` the manifest is only read and every copy must hash as it records."""
    mapped, unmapped = plan(repo, commit) if update else (None, [])
    notes, problems = [], [f"{s}: in a watched source folder but not mapped by LAYOUT" for s in unmapped]
    old = {e["path"]: e for e in (load_manifest(manifest_path)["files"] if os.path.isfile(manifest_path) else [])}
    if update:
        wanted = {dest: (source, None) for dest, source in mapped.items()}
    else:
        wanted = {p: (e["source"], e["sha256"]) for p, e in old.items()}
    entries = {}
    for dest, (source, recorded) in sorted(wanted.items()):
        try:
            data = blob(repo, commit, source)
        except subprocess.CalledProcessError:
            problems.append(f"{dest}: source {source} not found at {commit[:12]}")
            continue
        digest = sha256(data)
        if recorded and digest != recorded:
            problems.append(f"{dest}: {source} at {commit[:12]} does not match the manifest sha256")
            continue
        target = os.path.join(rules_dir, dest)
        if not os.path.isfile(target) or read_bytes(target) != data:
            write_bytes(target, data)
            notes.append(("added " if dest not in old else "updated ") + dest)
        entries[dest] = (source, digest)
    if update:
        for dest in sorted(set(old) - set(entries)):
            target = os.path.join(rules_dir, dest)
            if os.path.isfile(target):
                os.remove(target)
            notes.append("removed " + dest)
        text = manifest_text(commit, entries)
        if not os.path.isfile(manifest_path) or read_bytes(manifest_path).decode("utf-8") != text:
            with open(manifest_path, "w", encoding="utf-8", newline="") as f:
                f.write(text)
            notes.append(f"manifest pinned at {commit}")
    for path in rule_files(rules_dir) if os.path.isdir(rules_dir) else []:
        if path not in wanted:
            problems.append(f"{path}: in .ai/rules/ but not in the manifest")
    return notes, problems


def fetch_cache(ref):
    """Shallow-fetches `ref` (a branch, tag or commit sha) from the public source repository into .cache/."""
    if not os.path.isdir(os.path.join(CACHE, ".git")):
        os.makedirs(CACHE, exist_ok=True)
        git("init", "--quiet", cwd=CACHE)
    git("fetch", "--quiet", "--depth", "1", SOURCE_URL, ref, cwd=CACHE)
    return CACHE, git("rev-parse", "FETCH_HEAD", cwd=CACHE)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true", help="offline: exit 1 when a copy differs from the manifest or a file is not listed")
    ap.add_argument("--update", action="store_true", help="move the pin to --ref (default: newest main), rewrite copies and manifest")
    ap.add_argument("--ref", help="with --update: the revision to pin (branch, tag or sha); default main, or HEAD with --skills")
    ap.add_argument("--skills", help="path to a git checkout of the Kanon source repository")
    args = ap.parse_args(argv)
    if args.check:
        problems = check()
        if problems:
            print("Rule copies drifted from the manifest. Run: python3 scripts/sync-rules.py", file=sys.stderr)
            print("\n".join(problems), file=sys.stderr)
            return 1
        print(f"{len(load_manifest()['files'])} rule copies match the manifest.")
        return 0
    if args.ref and not args.update:
        ap.error("--ref needs --update")
    given = args.skills or os.environ.get("KANON_SKILLS_DIR")
    if args.update:
        if given:
            repo = os.path.abspath(given)
            commit = git("rev-parse", "--verify", (args.ref or "HEAD") + "^{commit}", cwd=repo)
        else:
            repo, commit = fetch_cache(args.ref or "main")
    else:
        commit = load_manifest()["source"]["commit"]
        if given:
            repo = os.path.abspath(given)
            if not has_commit(repo, commit):
                print(f"{repo} does not have the pinned commit {commit}. Fetch it there, or run without --skills.", file=sys.stderr)
                return 1
        else:
            repo, _ = fetch_cache(commit)
    notes, problems = sync(repo, commit, update=args.update)
    for n in notes:
        print(n)
    for p in problems:
        print("WARNING " + p, file=sys.stderr)
    print(f"{len(load_manifest()['files'])} rule copies in line with {SOURCE_REPOSITORY} at {commit[:12]}.")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
