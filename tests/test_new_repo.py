"""Dry run: build sample repositories from fixture templates and from the real template. No Node needed."""
import contextlib, datetime, importlib.util, io, json, os, re, stat, subprocess, sys, tempfile, unittest
from unittest import mock

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SCRIPT = os.path.join(REPO, "scripts", "new-repo.py")
REAL_TEMPLATE = os.path.join(REPO, "template")
REAL_MODULE_TEMPLATE = os.path.join(REPO, "module-template")
EM_DASH = chr(0x2014)
TOKEN_RE = re.compile(r"\{\{[A-Z][A-Z0-9_]*\}\}")

spec = importlib.util.spec_from_file_location("new_repo", SCRIPT)
new_repo = importlib.util.module_from_spec(spec)
spec.loader.exec_module(new_repo)

GIT_ENV = {
    "GIT_AUTHOR_NAME": "Test Author", "GIT_AUTHOR_EMAIL": "author@example.test",
    "GIT_COMMITTER_NAME": "Test Committer", "GIT_COMMITTER_EMAIL": "committer@example.test",
    "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": os.devnull,
}


def write(path, text="", mode=None):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="") as f:
        f.write(text)
    if mode is not None:
        os.chmod(path, mode)


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def all_paths(root):
    for base, dirs, files in os.walk(root):
        dirs[:] = [d for d in dirs if d != ".git"]
        for name in dirs + files:
            yield os.path.join(base, name)


def file_texts(root):
    for path in all_paths(root):
        if os.path.isfile(path) and not os.path.islink(path):
            try:
                yield path, read(path)
            except UnicodeDecodeError:
                continue


def build_fixture_template(root):
    """A small tokenized app with the traps the script must handle: a symlinked directory, a mode bit, a binary, build dirs."""
    write(os.path.join(root, "package.json"), '{\n  "name": "{{PRODUCT_SLUG}}",\n  "description": "{{PRODUCT_PITCH}}"\n}\n')
    write(os.path.join(root, "tsconfig.jsonc"), '{ "note": "{{PRODUCT_NAME}}" }\n')
    write(os.path.join(root, "README.md"), "# {{PRODUCT_NAME}}\n\n{{PRODUCT_PITCH}}\n\nCreated {{DATE}} as {{PRODUCT_SLUG}}.\n")
    write(os.path.join(root, "docs", "{{PRODUCT_SLUG}}-notes.md"), "Notes for {{PRODUCT_NAME}}\n")
    write(os.path.join(root, "src", "features", "health", "Health.tsx"), "export function Health() {\n  return <section>{{PRODUCT_NAME}}</section>;\n}\n")
    write(os.path.join(root, ".ai", "rules", "structure.md"), "# Rules for {{PRODUCT_NAME}}\n")
    os.makedirs(os.path.join(root, ".claude"), exist_ok=True)
    os.symlink("../.ai/rules", os.path.join(root, ".claude", "rules"))
    write(os.path.join(root, "bin", "run.sh"), "#!/bin/sh\necho {{PRODUCT_SLUG}}\n", mode=0o755)
    with open(os.path.join(root, "logo.bin"), "wb") as f:
        f.write(b"\x89PNG\xff\xfe\x00{{PRODUCT_NAME}}\x80")
    for junk in ("node_modules/pkg/index.js", ".next/cache/x.js", ".open-next/worker.js", ".wrangler/state/x.sqlite",
                 "src/__pycache__/x.pyc", "src/features/health/node_modules/y.js"):
        write(os.path.join(root, *junk.split("/")), "junk {{PRODUCT_NAME}}\n")
    write(os.path.join(root, ".DS_Store"), "junk")
    return root


class Result:
    def __init__(self, code, out, err):
        self.returncode, self.stdout, self.stderr = code, out, err


class NewRepoTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.template = build_fixture_template(os.path.join(self.tmp.name, "fixture-template"))
        self.overlays = os.path.join(self.tmp.name, "fixture-overlays")
        self.repo = os.path.join(self.tmp.name, "sample-product")

    def run_main(self, extra=(), target=None, name="Sample Product", slug="sample-product", pitch="One line.", date="2026-11-19",
                 template=None, overlays=None, git_env=True):
        # The "=" form keeps a value that starts with a hyphen from being read as a flag.
        argv = [f"--name={name}", f"--slug={slug}", f"--pitch={pitch}", f"--target={target or self.repo}"]
        if date is not None:
            argv.append(f"--date={date}")
        extra = list(extra)
        while extra:
            flag = extra.pop(0)
            argv.append(f"{flag}={extra.pop(0)}" if flag == "--modules" else flag)
        out, err = io.StringIO(), io.StringIO()
        env = {**GIT_ENV, "HOME": self.tmp.name} if git_env else {}
        with mock.patch.object(new_repo, "TEMPLATE", template or self.template), \
                mock.patch.object(new_repo, "MODULE_TEMPLATE", REAL_MODULE_TEMPLATE), \
                mock.patch.object(new_repo, "OVERLAYS", overlays or self.overlays), \
                mock.patch.dict(os.environ, env), \
                contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            try:
                code = new_repo.main(argv)
            except SystemExit as e:
                code = e.code
        return Result(code, out.getvalue(), err.getvalue())

    def build(self, extra=("--no-git",), **kwargs):
        r = self.run_main(extra, **kwargs)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        return r

    def make_overlay(self, files):
        folder = os.path.join(self.overlays, new_repo.DEFAULT_OVERLAY)
        for rel, text in files.items():
            write(os.path.join(folder, *rel.split("/")), text)
        return folder

    # happy path

    def test_happy_path_replaces_tokens_in_names_and_text(self):
        r = self.build()
        self.assertEqual(r.stdout.splitlines()[0], f"Created {self.repo}")
        self.assertEqual(r.stdout.splitlines()[1], "Features: health")
        self.assertEqual(r.stdout.splitlines()[2], "Next: run the setup and check commands in .factory/recipe.yml")
        self.assertEqual(read(os.path.join(self.repo, "README.md")),
                         "# Sample Product\n\nOne line.\n\nCreated 2026-11-19 as sample-product.\n")
        self.assertEqual(read(os.path.join(self.repo, "docs", "sample-product-notes.md")), "Notes for Sample Product\n")
        self.assertIn("<section>Sample Product</section>", read(os.path.join(self.repo, "src", "features", "health", "Health.tsx")))
        self.assertEqual(json.loads(read(os.path.join(self.repo, "package.json"))), {"name": "sample-product", "description": "One line."})
        for path in all_paths(self.repo):
            self.assertIsNone(TOKEN_RE.search(os.path.basename(path)), path)
        for path, text in file_texts(self.repo):
            self.assertIsNone(TOKEN_RE.search(text), path)

    def test_date_defaults_to_today(self):
        self.build(date=None)
        today = datetime.date.today().isoformat()
        text = read(os.path.join(self.repo, "README.md"))
        self.assertTrue(f"Created {today} " in text or f"Created {(datetime.date.today() - datetime.timedelta(days=1)).isoformat()} " in text, text)

    def test_binary_file_is_copied_unchanged(self):
        self.build()
        with open(os.path.join(self.repo, "logo.bin"), "rb") as f:
            self.assertEqual(f.read(), b"\x89PNG\xff\xfe\x00{{PRODUCT_NAME}}\x80")

    def test_file_mode_is_preserved(self):
        self.build()
        mode = os.stat(os.path.join(self.repo, "bin", "run.sh")).st_mode
        self.assertTrue(mode & stat.S_IXUSR, oct(mode))
        self.assertFalse(os.stat(os.path.join(self.repo, "README.md")).st_mode & stat.S_IXUSR)

    def test_build_and_cache_dirs_are_never_copied(self):
        self.build()
        names = {os.path.basename(p) for p in all_paths(self.repo)}
        for skipped in ("node_modules", ".next", ".open-next", ".wrangler", "__pycache__", ".DS_Store", "x.pyc", "worker.js"):
            self.assertNotIn(skipped, names)
        self.assertFalse(os.path.exists(os.path.join(self.repo, "src", "features", "health", "node_modules")))

    # symlinks

    def test_symlinked_directory_is_copied_as_a_symlink(self):
        self.build()
        link = os.path.join(self.repo, ".claude", "rules")
        self.assertTrue(os.path.islink(link))
        self.assertEqual(os.readlink(link), "../.ai/rules")
        self.assertEqual(read(os.path.join(link, "structure.md")), "# Rules for Sample Product\n")

    def test_symlink_to_a_file_is_copied_as_a_symlink(self):
        os.symlink("README.md", os.path.join(self.template, "LINK.md"))
        self.build()
        self.assertTrue(os.path.islink(os.path.join(self.repo, "LINK.md")))
        self.assertEqual(os.readlink(os.path.join(self.repo, "LINK.md")), "README.md")

    def test_dangling_symlink_does_not_break_the_run(self):
        os.symlink("../nowhere", os.path.join(self.template, "dangling"))
        self.build()
        self.assertEqual(os.readlink(os.path.join(self.repo, "dangling")), "../nowhere")

    # modules

    def test_modules_conversion_table(self):
        table = (("Orders", "orders", "Orders"), ("SessionPacks", "session-packs", "SessionPacks"),
                 ("orders", "orders", "Orders"), ("session-packs", "session-packs", "SessionPacks"),
                 ("Orders2", "orders2", "Orders2"), ("APIKeys", "api-keys", "ApiKeys"), ("order-2", "order-2", "Order2"))
        for index, (raw, kebab, pascal) in enumerate(table):
            with self.subTest(raw):
                target = os.path.join(self.tmp.name, f"t{index}")
                r = self.run_main(["--modules", raw, "--no-git"], target=target)
                self.assertEqual(r.returncode, 0, r.stderr)
                self.assertEqual(r.stdout.splitlines()[1], f"Features: health, {kebab}")
                folder = os.path.join(target, "src", "features", kebab)
                self.assertEqual(sorted(os.listdir(folder)), sorted(["tests", f"{pascal}.tsx"]))
                self.assertEqual(os.listdir(os.path.join(folder, "tests")), [f"{pascal}.test.tsx"])
                self.assertIn(f"export function {pascal}()", read(os.path.join(folder, f"{pascal}.tsx")))
                self.assertIn(f"from '../{pascal}'", read(os.path.join(folder, "tests", f"{pascal}.test.tsx")))

    def test_several_modules_are_scaffolded_in_order(self):
        r = self.build(["--modules", "Orders, session-packs ,Billing", "--no-git"])
        self.assertEqual(r.stdout.splitlines()[1], "Features: health, orders, session-packs, billing")
        features = os.path.join(self.repo, "src", "features")
        self.assertEqual(sorted(os.listdir(features)), ["billing", "health", "orders", "session-packs"])

    def test_module_scaffold_follows_the_structure_rules(self):
        self.build(["--modules", "SessionPacks", "--no-git"])
        folder = os.path.join(self.repo, "src", "features", "session-packs")
        component = read(os.path.join(folder, "SessionPacks.tsx"))
        test = read(os.path.join(folder, "tests", "SessionPacks.test.tsx"))
        self.assertNotIn("export default", component)
        self.assertNotIn("export default", test)
        self.assertNotIn("<main", component, "app/layout.tsx owns the one <main>")
        self.assertIn("<section", component)
        self.assertIn("export function SessionPacks()", component)
        self.assertIn("from 'vite-plus/test'", test)
        self.assertNotIn("from 'vitest'", test)
        self.assertIn("@testing-library/react", test)
        self.assertEqual(len(re.findall(r"^\s*(?:import|export)\b", component, re.M)), 1, "only the named export, no imports")
        for text in (component, test):
            self.assertNotIn("{{", text)
            self.assertNotIn(EM_DASH, text)

    def test_module_names_that_are_not_studly_or_kebab_exit_2(self):
        for raw in ("Session_Packs", "session packs", "Orders!", "2orders", "Session-Packs", "orders-", "-orders", "or--ders",
                    "ordersPacks", "Ord ers", "orders,", ",orders", "Orders,,Billing", "../orders", "orders/x", "é"):
            with self.subTest(raw):
                target = os.path.join(self.tmp.name, "bad")
                r = self.run_main(["--modules", raw], target=target)
                self.assertEqual(r.returncode, 2, r.stderr)
                self.assertTrue(r.stderr.startswith("error: "), r.stderr)
                self.assertFalse(os.path.exists(target))

    def test_refused_module_names_exit_2(self):
        refused = ("global-ui", "GlobalUi", "health", "Health", "lib", "Lib", "constants", "Constants", "providers", "types",
                   "Types", "app", "App", "api", "API", "Api", "cached", "Cached", "tests", "Tests")
        for raw in refused:
            with self.subTest(raw):
                target = os.path.join(self.tmp.name, "bad")
                r = self.run_main(["--modules", f"orders,{raw}"], target=target)
                self.assertEqual(r.returncode, 2, r.stderr)
                self.assertIn(repr(raw), r.stderr)
                self.assertFalse(os.path.exists(target))

    def test_duplicates_are_detected_after_normalization(self):
        for raw in ("Orders,orders", "orders,Orders", "SessionPacks,session-packs", "session-packs,SessionPacks", "Orders,Orders"):
            with self.subTest(raw):
                target = os.path.join(self.tmp.name, "bad")
                r = self.run_main(["--modules", raw], target=target)
                self.assertEqual(r.returncode, 2, r.stderr)
                self.assertIn("listed twice", r.stderr)
                self.assertFalse(os.path.exists(target))

    def test_distinct_names_that_share_a_prefix_are_not_duplicates(self):
        self.build(["--modules", "Order,Orders,order-items", "--no-git"])

    # input checks

    def test_bad_input_exits_2_and_creates_nothing(self):
        cases = (
            ("slug upper case", {"slug": "Sample"}), ("slug space", {"slug": "Bad Slug"}), ("slug leading hyphen", {"slug": "-a"}),
            ("slug trailing hyphen", {"slug": "a-"}), ("slug double hyphen", {"slug": "a--b"}), ("slug underscore", {"slug": "a_b"}),
            ("slug empty", {"slug": ""}),
            ("name quote", {"name": 'Has "quote"'}), ("name backslash", {"name": "Back\\slash"}), ("name dollar", {"name": "Cost $5"}),
            ("name apostrophe", {"name": "Bob's Desk"}), ("name ampersand", {"name": "Desk & Co"}), ("name less-than", {"name": "A <b> tag"}),
            ("name greater-than", {"name": "Up > down"}), ("name newline", {"name": "Two\nLines"}), ("name carriage return", {"name": "Two\rLines"}), ("name empty", {"name": ""}),
            ("name blank", {"name": "   "}),
            ("pitch newline", {"pitch": "one\ntwo"}), ("pitch carriage return", {"pitch": "one\rtwo"}),
            ("date word", {"date": "yesterday"}), ("date compact", {"date": "20261119"}), ("date slashes", {"date": "2026/11/19"}),
            ("date month 13", {"date": "2026-13-01"}), ("date day 32", {"date": "2026-01-32"}), ("date empty", {"date": ""}),
        )
        for label, kwargs in cases:
            with self.subTest(label):
                target = os.path.join(self.tmp.name, "bad")
                r = self.run_main(target=target, **kwargs)
                self.assertEqual(r.returncode, 2, (label, r.stderr))
                self.assertTrue(r.stderr.startswith("error: "), r.stderr)
                self.assertFalse(os.path.exists(target), label)

    def test_good_edge_input_is_accepted(self):
        for kwargs in ({"slug": "a"}, {"slug": "0-day"}, {"slug": "a1-b2-c3"}, {"name": "Zürich Café"}, {"name": "Desk Co. (2026)"},
                       {"pitch": "Says 'hi' and \"hi\" \\ back."}, {"date": "2024-02-29"}):
            with self.subTest(kwargs):
                target = os.path.join(self.tmp.name, "good")
                r = self.run_main(["--no-git"], target=target, **kwargs)
                self.assertEqual(r.returncode, 0, r.stderr)
                shutil_rmtree(target)

    def test_missing_required_argument_exits_2(self):
        err = io.StringIO()
        with contextlib.redirect_stderr(err), self.assertRaises(SystemExit) as cm:
            new_repo.main(["--name", "X", "--slug", "x"])
        self.assertEqual(cm.exception.code, 2)

    def test_refuses_non_empty_target(self):
        write(os.path.join(self.repo, "keep.txt"), "mine")
        r = self.run_main()
        self.assertEqual(r.returncode, 2)
        self.assertIn("refusing to write", r.stderr)
        self.assertEqual(os.listdir(self.repo), ["keep.txt"])
        self.assertEqual(read(os.path.join(self.repo, "keep.txt")), "mine")

    def test_refuses_a_target_that_is_a_file(self):
        write(self.repo, "a file")
        r = self.run_main()
        self.assertEqual(r.returncode, 2)
        self.assertEqual(read(self.repo), "a file")

    def test_accepts_an_existing_empty_target(self):
        os.makedirs(self.repo)
        self.build()
        self.assertTrue(os.path.isfile(os.path.join(self.repo, "README.md")))

    def test_running_twice_into_the_same_target_refuses(self):
        self.build()
        before = read(os.path.join(self.repo, "README.md"))
        r = self.run_main()
        self.assertEqual(r.returncode, 2)
        self.assertEqual(read(os.path.join(self.repo, "README.md")), before)
        r = self.run_main(["--no-git"])
        self.assertEqual(r.returncode, 2)

    def test_running_twice_with_git_refuses_and_keeps_one_commit(self):
        self.build(())
        r = self.run_main(())
        self.assertEqual(r.returncode, 2)
        log = subprocess.run(["git", "log", "--format=%s"], cwd=self.repo, capture_output=True, text=True, env={**os.environ, **GIT_ENV})
        self.assertEqual(len(log.stdout.splitlines()), 1)

    # leftover tokens

    def test_leftover_token_in_text_exits_2_and_lists_the_file(self):
        write(os.path.join(self.template, "docs", "extra.md"), "Owner: {{UNKNOWN_TOKEN}}\n")
        r = self.run_main()
        self.assertEqual(r.returncode, 2)
        self.assertIn("unreplaced {{ tokens remain in:", r.stderr)
        self.assertIn("  docs/extra.md", r.stderr.splitlines())
        self.assertEqual(r.stdout, "", "no Created line after a failure")

    def test_leftover_token_in_a_file_name_and_a_directory_name_is_listed(self):
        write(os.path.join(self.template, "{{OTHER}}.txt"), "x\n")
        write(os.path.join(self.template, "src", "{{DIR}}", "a.txt"), "x\n")
        r = self.run_main()
        self.assertEqual(r.returncode, 2)
        lines = r.stderr.splitlines()
        self.assertIn("  {{OTHER}}.txt", lines)
        self.assertIn("  src/{{DIR}}", lines)

    def test_leftover_scan_ignores_tokens_in_build_dirs_and_binaries(self):
        # fixture junk dirs hold {{PRODUCT_NAME}} but are never copied; the binary keeps its bytes and is not scanned
        write(os.path.join(self.template, "logo2.bin"), "")
        with open(os.path.join(self.template, "logo2.bin"), "wb") as f:
            f.write(b"\xff\xfe{{NOT_A_TOKEN_HERE}}\x80")
        self.build()

    def test_lowercase_and_spaced_braces_are_not_tokens(self):
        write(os.path.join(self.template, ".github", "workflows", "ci.yml"), "run: echo ${{ secrets.TOKEN }} {{ lower }} {{Mixed}}\n")
        self.build()

    def test_leftover_scan_finds_a_token_a_value_smuggles_in(self):
        r = self.run_main(pitch="Uses {{SMUGGLED}} here")
        self.assertEqual(r.returncode, 2)
        self.assertIn("  README.md", r.stderr.splitlines())

    # JSON escaping

    def test_json_files_get_escaped_values(self):
        pitch = 'Say "hi" \\ there, café.'
        self.build(pitch=pitch)
        data = json.loads(read(os.path.join(self.repo, "package.json")))
        self.assertEqual(data["description"], pitch)
        self.assertEqual(json.loads(read(os.path.join(self.repo, "tsconfig.jsonc")))["note"], "Sample Product")

    def test_non_json_files_get_the_raw_value(self):
        pitch = 'Say "hi" \\ there.'
        self.build(pitch=pitch)
        self.assertIn(pitch, read(os.path.join(self.repo, "README.md")))

    def test_jsonc_file_gets_escaped_values(self):
        write(os.path.join(self.template, "wrangler.jsonc"), '{ "name": "{{PRODUCT_SLUG}}", "note": "{{PRODUCT_PITCH}}" }\n')
        self.build(pitch='A "quoted" pitch')
        self.assertEqual(json.loads(read(os.path.join(self.repo, "wrangler.jsonc")))["note"], 'A "quoted" pitch')

    def test_crlf_line_endings_survive(self):
        with open(os.path.join(self.template, "crlf.txt"), "wb") as f:
            f.write(b"{{PRODUCT_NAME}}\r\nline two\r\n")
        self.build()
        with open(os.path.join(self.repo, "crlf.txt"), "rb") as f:
            self.assertEqual(f.read(), b"Sample Product\r\nline two\r\n")

    # git

    def test_git_first_commit_and_branch_need_no_global_identity(self):
        self.build(())
        env = {**os.environ, **GIT_ENV}
        log = subprocess.run(["git", "log", "--format=%s"], cwd=self.repo, capture_output=True, text=True, env=env)
        self.assertEqual(log.stdout.strip(), "Create the Sample Product frontend repo from the Next.js template")
        branch = subprocess.run(["git", "rev-parse", "--abbrev-ref", "HEAD"], cwd=self.repo, capture_output=True, text=True, env=env)
        self.assertEqual(branch.stdout.strip(), "main")
        status = subprocess.run(["git", "status", "--porcelain"], cwd=self.repo, capture_output=True, text=True, env=env)
        self.assertEqual(status.stdout, "", "everything is committed")
        author = subprocess.run(["git", "log", "-1", "--format=%an <%ae>"], cwd=self.repo, capture_output=True, text=True, env=env)
        self.assertEqual(author.stdout.strip(), "Test Author <author@example.test>")

    def test_git_commit_stores_the_symlink_as_a_symlink(self):
        self.build(())
        tree = subprocess.run(["git", "ls-files", "-s", ".claude/rules"], cwd=self.repo, capture_output=True, text=True,
                              env={**os.environ, **GIT_ENV})
        self.assertTrue(tree.stdout.startswith("120000 "), tree.stdout)

    def test_git_commit_leaves_out_nothing_that_was_copied_and_adds_no_junk(self):
        self.build(())
        files = subprocess.run(["git", "ls-files"], cwd=self.repo, capture_output=True, text=True, env={**os.environ, **GIT_ENV}).stdout.split()
        self.assertIn("README.md", files)
        self.assertIn("docs/sample-product-notes.md", files)
        self.assertFalse([f for f in files if "node_modules" in f or ".next" in f or ".wrangler" in f])

    def test_no_git_flag_makes_no_git_dir(self):
        self.build()
        self.assertFalse(os.path.exists(os.path.join(self.repo, ".git")))

    # overlay

    def test_overlay_is_copied_on_top_with_tokens_substituted(self):
        self.make_overlay({"wrangler.jsonc": '{ "name": "{{PRODUCT_SLUG}}", "note": "{{PRODUCT_PITCH}}" }\n',
                           "deploy/{{PRODUCT_SLUG}}.md": "{{DATE}}\n", "package.json": '{ "name": "{{PRODUCT_SLUG}}-overlaid" }\n'})
        self.build(pitch='Quote "q"')
        wrangler = json.loads(read(os.path.join(self.repo, "wrangler.jsonc")))
        self.assertEqual(wrangler, {"name": "sample-product", "note": 'Quote "q"'})
        self.assertEqual(read(os.path.join(self.repo, "deploy", "sample-product.md")), "2026-11-19\n")
        self.assertEqual(json.loads(read(os.path.join(self.repo, "package.json"))), {"name": "sample-product-overlaid"}, "the overlay wins over the template")
        self.assertTrue(os.path.isfile(os.path.join(self.repo, "README.md")), "template files the overlay leaves alone stay")

    def test_overlay_readme_and_manifest_are_not_copied(self):
        self.make_overlay({"README.md": "# Overlay notes for {{PRODUCT_NAME}}\n", "overlay.json": '{ "name": "{{PRODUCT_SLUG}}" }\n',
                           "wrangler.jsonc": "{}\n"})
        self.build()
        self.assertEqual(read(os.path.join(self.repo, "README.md")),
                         "# Sample Product\n\nOne line.\n\nCreated 2026-11-19 as sample-product.\n", "the product keeps the template README")
        self.assertFalse(os.path.exists(os.path.join(self.repo, "overlay.json")))
        self.assertTrue(os.path.isfile(os.path.join(self.repo, "wrangler.jsonc")))

    def test_only_the_overlay_root_readme_and_manifest_are_skipped(self):
        self.make_overlay({"docs/README.md": "nested {{PRODUCT_NAME}}\n", "config/overlay.json": '{ "n": "{{PRODUCT_SLUG}}" }\n'})
        self.build()
        self.assertEqual(read(os.path.join(self.repo, "docs", "README.md")), "nested Sample Product\n")
        self.assertEqual(json.loads(read(os.path.join(self.repo, "config", "overlay.json"))), {"n": "sample-product"})

    def test_a_readme_in_the_template_is_still_copied(self):
        self.build()
        self.assertTrue(read(os.path.join(self.repo, "README.md")).startswith("# Sample Product"))

    def test_overlay_can_replace_a_symlink_without_writing_through_it(self):
        self.make_overlay({".claude/rules": "now a plain file\n"})
        self.build()
        self.assertFalse(os.path.islink(os.path.join(self.repo, ".claude", "rules")))
        self.assertEqual(read(os.path.join(self.repo, ".claude", "rules")), "now a plain file\n")
        self.assertEqual(read(os.path.join(self.repo, ".ai", "rules", "structure.md")), "# Rules for Sample Product\n")

    def test_overlay_leftover_token_exits_2(self):
        self.make_overlay({"wrangler.jsonc": '{ "x": "{{NOPE}}" }\n'})
        r = self.run_main()
        self.assertEqual(r.returncode, 2)
        self.assertIn("  wrangler.jsonc", r.stderr.splitlines())

    def test_missing_overlay_warns_on_stderr_and_still_succeeds(self):
        self.assertFalse(os.path.exists(self.overlays))
        r = self.run_main(["--no-git"])
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("warning:", r.stderr)
        self.assertIn("overlay", r.stderr)
        self.assertEqual(r.stdout.splitlines()[0], f"Created {self.repo}")

    def test_present_overlay_prints_no_warning(self):
        self.make_overlay({"a.txt": "x\n"})
        r = self.run_main(["--no-git"])
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(r.stderr, "")

    def test_apply_overlay_takes_any_folder(self):
        folder = os.path.join(self.tmp.name, "other-overlay")
        write(os.path.join(folder, "other.txt"), "{{PRODUCT_NAME}}\n")
        os.makedirs(self.repo)
        self.assertTrue(new_repo.apply_overlay(folder, self.repo, {"{{PRODUCT_NAME}}": "Sample Product"}))
        self.assertEqual(read(os.path.join(self.repo, "other.txt")), "Sample Product\n")
        self.assertFalse(new_repo.apply_overlay(os.path.join(self.tmp.name, "missing"), self.repo, {}))

    # the script as a program

    def test_cli_bad_input_exits_2_in_a_subprocess(self):
        target = os.path.join(self.tmp.name, "cli-bad")
        r = subprocess.run([sys.executable, SCRIPT, "--name", "X", "--slug", "Bad Slug", "--pitch", "p", "--target", target],
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 2, r.stderr)
        self.assertIn("--slug", r.stderr)
        self.assertFalse(os.path.exists(target))

    def test_cli_help_lists_the_contract_flags(self):
        r = subprocess.run([sys.executable, SCRIPT, "--help"], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0)
        for flag in ("--name", "--slug", "--pitch", "--target", "--date", "--no-git", "--modules"):
            self.assertIn(flag, r.stdout)
        for gone in ("--namespace",):
            self.assertNotIn(gone, r.stdout)

    def test_own_files_have_no_em_dash(self):
        own = [SCRIPT, os.path.abspath(__file__)]
        for path, text in file_texts(REAL_MODULE_TEMPLATE):
            own.append(path)
        for path in own:
            self.assertNotIn(EM_DASH, read(path), path)
        for path in all_paths(REAL_MODULE_TEMPLATE):
            self.assertNotIn(EM_DASH, os.path.basename(path), path)


def shutil_rmtree(path):
    import shutil
    shutil.rmtree(path)


@unittest.skipUnless(os.path.isfile(os.path.join(REAL_TEMPLATE, "package.json")),
                     "template/package.json is absent: the real template is not built yet, so the integration test is skipped")
class RealTemplateTest(unittest.TestCase):
    LONG_PITCH = "A sample pitch that is long enough to push a line of TypeScript past the one hundred columns Oxfmt allows."
    # (label, name, pitch). `--name` refuses quotes, apostrophes and backslashes, so its one case is a long name.
    HOSTILE_VALUES = (
        ("long pitch", "Sample Product", LONG_PITCH),
        ("apostrophe in the pitch", "Sample Product", "The team's sample pitch."),
        ("backslash in the pitch", "Sample Product", "A sample \\ pitch."),
        ("double quote in the pitch", "Sample Product", 'A "sample" pitch.'),
        ("all of them in a long pitch", "Sample Product", f"The team's \"sample\" \\ pitch. {LONG_PITCH}"),
        ("long name", "Sample Product for Several Small Teams", "One line."),
    )

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.repo = os.path.join(self.tmp.name, "sample-product")

    def run_script(self, *extra):
        return subprocess.run([sys.executable, SCRIPT, "--name", "Sample Product", "--slug", "sample-product",
                               "--pitch", 'A "quoted" pitch.', "--target", self.repo, "--date", "2026-11-19", *extra],
                              capture_output=True, text=True, env={**os.environ, **GIT_ENV, "HOME": self.tmp.name})

    def test_real_template_builds_with_modules_and_no_tokens_left(self):
        r = self.run_script("--modules", "Orders,session-packs", "--no-git")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(r.stdout.splitlines()[1], "Features: health, orders, session-packs")
        for path in all_paths(self.repo):
            self.assertIsNone(TOKEN_RE.search(os.path.basename(path)), path)
        for path, text in file_texts(self.repo):
            self.assertIsNone(TOKEN_RE.search(text), path)
        for kebab, pascal in (("orders", "Orders"), ("session-packs", "SessionPacks")):
            self.assertTrue(os.path.isfile(os.path.join(self.repo, "src", "features", kebab, f"{pascal}.tsx")))
            self.assertTrue(os.path.isfile(os.path.join(self.repo, "src", "features", kebab, "tests", f"{pascal}.test.tsx")))
        self.assertTrue(os.path.isdir(os.path.join(self.repo, "src", "features", "health")))
        self.assertEqual(json.loads(read(os.path.join(self.repo, "package.json")))["name"], "sample-product-frontend")

    def generate(self, folder, name, pitch):
        repo = os.path.join(self.tmp.name, folder)
        r = self.run_script("--name", name, "--pitch", pitch, "--target", repo, "--modules", "Orders,session-packs", "--no-git")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        return repo

    def typescript_files(self, repo):
        files = {}
        for path in all_paths(repo):
            if path.endswith((".ts", ".tsx")):
                with open(path, "rb") as f:
                    files[os.path.relpath(path, repo)] = f.read()
        return files

    def test_real_template_typescript_does_not_depend_on_the_name_or_the_pitch(self):
        plain = self.typescript_files(self.generate("plain", "Sample Product", "One line."))
        for path in ("app/layout.tsx", "open-next.config.ts", "src/features/orders/Orders.tsx"):
            self.assertIn(path, plain)
        for number, (label, name, pitch) in enumerate(self.HOSTILE_VALUES):
            with self.subTest(label):
                files = self.typescript_files(self.generate(f"hostile-{number}", name, pitch))
                self.assertEqual(sorted(files), sorted(plain))
                self.assertEqual([path for path in plain if files[path] != plain[path]], [])

    def test_real_template_product_json_holds_the_exact_name_and_pitch(self):
        for number, (label, name, pitch) in enumerate(self.HOSTILE_VALUES):
            with self.subTest(label):
                repo = self.generate(f"product-{number}", name, pitch)
                product = json.loads(read(os.path.join(repo, "src", "constants", "product.json")))
                self.assertEqual(product, {"name": name, "pitch": pitch})

    def test_real_template_claude_rules_is_a_symlink_to_ai_rules(self):
        r = self.run_script("--no-git")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        link = os.path.join(self.repo, ".claude", "rules")
        self.assertTrue(os.path.islink(link), ".claude/rules must be a symlink in the generated repo")
        self.assertEqual(os.readlink(link), "../.ai/rules")

    def test_real_template_keeps_the_template_readme_and_drops_the_overlay_meta_files(self):
        r = self.run_script("--no-git")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        readme = read(os.path.join(self.repo, "README.md"))
        self.assertTrue(readme.startswith("# Sample Product frontend"), readme[:40])
        self.assertIn("## Deploy", readme)
        self.assertIn("sample-product-frontend-cache", readme)
        self.assertIn("Strict-Transport-Security", readme)
        self.assertFalse(os.path.exists(os.path.join(self.repo, "overlay.json")))
        self.assertTrue(os.path.isfile(os.path.join(self.repo, "wrangler.jsonc")), "the overlay files themselves are copied")
        self.assertTrue(os.path.isfile(os.path.join(self.repo, "scripts", "size-budget.baseline.json")))

    def test_real_template_never_ships_build_output(self):
        r = self.run_script("--no-git")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        names = {os.path.basename(p) for p in all_paths(self.repo)}
        for skipped in ("node_modules", ".next", ".open-next", ".wrangler", "__pycache__", ".DS_Store"):
            self.assertNotIn(skipped, names)

    def test_real_template_first_commit(self):
        r = self.run_script()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        log = subprocess.run(["git", "log", "--format=%s"], cwd=self.repo, capture_output=True, text=True, env={**os.environ, **GIT_ENV})
        self.assertEqual(log.stdout.strip(), "Create the Sample Product frontend repo from the Next.js template")


if __name__ == "__main__":
    unittest.main()
