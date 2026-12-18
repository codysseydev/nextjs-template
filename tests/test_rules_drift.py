"""Rule copies: template/.ai/rules/ must match scripts/rules-manifest.json and the Next.js Kanon in codysseydev/codyssey-skills.

Without network or a checkout the tests check the copies against the manifest (sha256), the layout, the
`paths:` frontmatter, the id map in index.md, the text rules (no em dash, no private project name) and the
`.claude/rules` symlink. With KANON_SKILLS_DIR set to a git checkout of codysseydev/codyssey-skills that has the
pinned commit, one more test compares every copy with its source file at that commit. The unit tests build a
fake source repository in a temp directory and need neither.
    python3 -m unittest tests.test_rules_drift -v
    KANON_SKILLS_DIR=/path/to/codyssey-skills python3 -m unittest tests.test_rules_drift -v"""
import importlib.util, json, os, re, subprocess, tempfile, unittest

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SCRIPT = os.path.join(REPO, "scripts", "sync-rules.py")
MANIFEST = os.path.join(REPO, "scripts", "rules-manifest.json")
RULES = os.path.join(REPO, "template", ".ai", "rules")
CLAUDE_RULES = os.path.join(REPO, "template", ".claude", "rules")
INDEX = os.path.join(RULES, "index.md")

spec = importlib.util.spec_from_file_location("sync_rules", SCRIPT)
sync_rules = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync_rules)

# Files without `paths:` frontmatter: the source has none, so Claude Code loads them in every session.
UNSCOPED = {"index.md", "core.md"}
REQUIRED = UNSCOPED | {
    "structure.md", "data-and-rendering.md", "types-and-tests.md", "ui-a11y-seo.md",
    "design-principles.md", "access-and-security.md", "tooling.md", "overlays/cloudflare.md",
}
# The Kanon source project is private. index.md names it once, as the source of the rules.
PRIVATE_NAMES = {"codyssey-frontend": {"index.md"}}
EM_DASH = chr(0x2014)
# An id that index.md reserves and never defines carries this word in its note.
RESERVED = re.compile(r"reserved", re.I)


def read_text(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def manifest():
    with open(MANIFEST, encoding="utf-8") as f:
        return json.load(f)


def id_map_rows():
    """[(id, file, note)] from the Id map table of index.md. A file `core.md` (core-kanon) row maps to core.md."""
    section = read_text(INDEX).split("\n## Id map\n", 1)[1]
    rows = re.findall(r"^\| ([A-Z]+-\d{3}) \| `([^`]+)`[^|]*\|[^|]*\|[^|]*\|([^|]*)\|", section, re.M)
    return rows


def defined_ids(path):
    return re.findall(r"^- `([A-Z]+-\d{3})`", read_text(path), re.M)


class RulesDriftTest(unittest.TestCase):
    def test_manifest_shape(self):
        doc = manifest()
        self.assertEqual("codysseydev/codyssey-skills", doc["source"]["repository"])
        self.assertRegex(doc["source"]["commit"], r"^[0-9a-f]{40}$")
        paths = [e["path"] for e in doc["files"]]
        self.assertEqual(sorted(paths), paths, "manifest files are not sorted by path")
        self.assertEqual(len(paths), len(set(paths)), "manifest lists a path twice")
        for e in doc["files"]:
            self.assertRegex(e["sha256"], r"^[0-9a-f]{64}$", e["path"])
            self.assertTrue(e["source"].startswith("kanon/"), e["path"])
            self.assertTrue(e["path"].endswith(".md"), e["path"])

    def test_manifest_has_the_expected_layout(self):
        paths = {e["path"] for e in manifest()["files"]}
        self.assertLessEqual(REQUIRED, paths)
        self.assertTrue(any(p.startswith("add-ons/") for p in paths), "no add-on rule files")

    def test_every_manifest_file_exists_with_the_recorded_sha256(self):
        for e in manifest()["files"]:
            target = os.path.join(RULES, e["path"])
            self.assertTrue(os.path.isfile(target), e["path"] + " is missing")
            with open(target, "rb") as f:
                self.assertEqual(e["sha256"], sync_rules.sha256(f.read()), e["path"] + " differs from the manifest")

    def test_no_extra_files_under_rules(self):
        listed = {e["path"] for e in manifest()["files"]}
        self.assertEqual([], sorted(set(sync_rules.rule_files(RULES)) - listed))

    def test_check_mode_is_clean(self):
        self.assertEqual([], sync_rules.check())

    def test_rule_files_have_paths_frontmatter(self):
        for e in manifest()["files"]:
            text = read_text(os.path.join(RULES, e["path"]))
            if e["path"] in UNSCOPED:
                self.assertFalse(text.startswith("---"), e["path"] + " is expected to have no frontmatter")
                continue
            m = re.match(r"^---\npaths:\n((?:  - '[^'\n]+'\n)+)---\n", text)
            self.assertIsNotNone(m, e["path"] + " has no `paths:` frontmatter of quoted globs")

    def test_index_id_map_matches_the_shipped_files(self):
        rows = id_map_rows()
        self.assertGreater(len(rows), 300, "the Id map of index.md did not parse")
        ids = [r[0] for r in rows]
        self.assertEqual(len(ids), len(set(ids)), "index.md maps an id twice")
        shipped = [e["path"] for e in manifest()["files"] if e["path"] != "index.md"]
        homes = {}
        for path in shipped:
            for rule_id in defined_ids(os.path.join(RULES, path)):
                homes.setdefault(rule_id, []).append(path)
        for rule_id, file, note in rows:
            found = homes.get(rule_id, [])
            if not found and RESERVED.search(note):
                continue
            self.assertEqual([file], found, f"{rule_id} should be defined once, in {file}")

    def test_every_defined_id_is_in_the_map_or_in_core(self):
        mapped = {r[0] for r in id_map_rows()}
        for e in manifest()["files"]:
            if e["path"] == "index.md" or e["path"] == "core.md":
                continue
            for rule_id in defined_ids(os.path.join(RULES, e["path"])):
                self.assertIn(rule_id, mapped, f"{rule_id} in {e['path']} is not in the index.md Id map")

    def test_no_em_dash_in_shipped_rules(self):
        for e in manifest()["files"]:
            self.assertNotIn(EM_DASH, read_text(os.path.join(RULES, e["path"])), e["path"] + " has an em dash")

    def test_no_private_project_names_in_shipped_rules(self):
        for e in manifest()["files"]:
            text = read_text(os.path.join(RULES, e["path"]))
            for name, allowed in PRIVATE_NAMES.items():
                if e["path"] not in allowed:
                    self.assertNotIn(name, text, f"{e['path']} names the private project {name}")

    def test_claude_rules_is_a_relative_symlink_to_ai_rules(self):
        self.assertTrue(os.path.islink(CLAUDE_RULES), "template/.claude/rules is not a symlink")
        self.assertEqual(os.path.join("..", ".ai", "rules"), os.readlink(CLAUDE_RULES))
        self.assertEqual(os.path.realpath(RULES), os.path.realpath(CLAUDE_RULES))
        self.assertTrue(os.path.isfile(os.path.join(CLAUDE_RULES, "index.md")))

    @unittest.skipUnless(os.environ.get("KANON_SKILLS_DIR"),
                         "KANON_SKILLS_DIR is not set: skipping the comparison with codysseydev/codyssey-skills "
                         "(point it at a git checkout that has the pinned commit)")
    def test_copies_equal_the_source_at_the_pinned_commit(self):
        repo = os.path.abspath(os.environ["KANON_SKILLS_DIR"])
        commit = manifest()["source"]["commit"]
        if not sync_rules.has_commit(repo, commit):
            self.skipTest(f"{repo} does not have the pinned commit {commit}: fetch it there to run this test")
        self.assertEqual([], sync_rules.source_problems(repo))


class SyncRulesTest(unittest.TestCase):
    """Runs the script's functions against a fake source repository with two commits."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.src = os.path.join(self.tmp.name, "src")
        self.rules = os.path.join(self.tmp.name, "rules")
        self.manifest_path = os.path.join(self.tmp.name, "manifest.json")
        os.makedirs(self.src)
        self.git("init", "--quiet")
        self.write("kanon/nextjs-kanon/references/index.md", b"# Index\r\n")
        self.write("kanon/nextjs-kanon/references/structure.md", b"---\npaths:\n  - 'src/**'\n---\n\n# S\n")
        self.write("kanon/nextjs-kanon/references/add-ons/axios.md", b"# Axios\n")
        self.write("kanon/nextjs-kanon/references/overlays/cloudflare.md", b"# CF\n")
        self.write("kanon/core-kanon/references/core.md", b"# Core\n")
        self.write("kanon/core-kanon/SKILL.md", b"# not shipped\n")
        self.first = self.commit("first")
        sync_rules.sync(self.src, self.first, self.rules, self.manifest_path, update=True)

    def git(self, *args):
        return subprocess.run(
            ["git", "-c", "user.name=t", "-c", "user.email=t@example.com", *args],
            cwd=self.src, check=True, capture_output=True, text=True).stdout.strip()

    def commit(self, message):
        self.git("add", "-A")
        self.git("commit", "--quiet", "-m", message)
        return self.git("rev-parse", "HEAD")

    def write(self, path, data):
        full = os.path.join(self.src, path)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "wb") as f:
            f.write(data)

    def doc(self):
        with open(self.manifest_path, encoding="utf-8") as f:
            return json.load(f)

    def check(self):
        return sync_rules.check(self.rules, self.doc())

    def test_update_copies_the_mapped_files_byte_for_byte(self):
        paths = [e["path"] for e in self.doc()["files"]]
        self.assertEqual(["add-ons/axios.md", "core.md", "index.md", "overlays/cloudflare.md", "structure.md"], paths)
        with open(os.path.join(self.rules, "index.md"), "rb") as f:
            self.assertEqual(b"# Index\r\n", f.read())
        self.assertEqual(self.first, self.doc()["source"]["commit"])

    def test_check_is_clean_after_update(self):
        self.assertEqual([], self.check())

    def test_check_reports_a_changed_copy(self):
        with open(os.path.join(self.rules, "core.md"), "ab") as f:
            f.write(b"edit\n")
        self.assertEqual(["core.md: differs from the manifest sha256"], self.check())

    def test_check_reports_a_missing_copy(self):
        os.remove(os.path.join(self.rules, "add-ons", "axios.md"))
        self.assertEqual(["add-ons/axios.md: missing"], self.check())

    def test_check_reports_a_stray_file(self):
        with open(os.path.join(self.rules, "extra.md"), "w") as f:
            f.write("# Extra\n")
        self.assertEqual(["extra.md: in .ai/rules/ but not in the manifest"], self.check())

    def test_check_writes_nothing(self):
        target = os.path.join(self.rules, "core.md")
        with open(target, "ab") as f:
            f.write(b"edit\n")
        with open(target, "rb") as f:
            before = f.read()
        self.check()
        with open(target, "rb") as f:
            self.assertEqual(before, f.read())

    def test_sync_restores_a_drifted_copy_from_the_pinned_commit(self):
        with open(os.path.join(self.rules, "core.md"), "ab") as f:
            f.write(b"edit\n")
        os.remove(os.path.join(self.rules, "index.md"))
        self.write("kanon/core-kanon/references/core.md", b"# Core, newer\n")
        self.commit("second")
        notes, problems = sync_rules.sync(self.src, self.first, self.rules, self.manifest_path)
        self.assertEqual([], problems)
        self.assertEqual(["updated core.md", "updated index.md"], notes)
        self.assertEqual([], self.check())

    def test_sync_does_not_move_the_pin(self):
        self.write("kanon/core-kanon/references/core.md", b"# Core, newer\n")
        self.commit("second")
        sync_rules.sync(self.src, self.first, self.rules, self.manifest_path)
        self.assertEqual(self.first, self.doc()["source"]["commit"])

    def test_sync_rejects_a_source_that_does_not_hash_as_recorded(self):
        doc = self.doc()
        doc["files"][0]["sha256"] = "0" * 64
        with open(self.manifest_path, "w", encoding="utf-8") as f:
            json.dump(doc, f)
        _, problems = sync_rules.sync(self.src, self.first, self.rules, self.manifest_path)
        self.assertEqual(1, len(problems))
        self.assertIn("does not match the manifest sha256", problems[0])

    def test_update_moves_the_pin_and_finds_a_new_file(self):
        self.write("kanon/nextjs-kanon/references/add-ons/zod.md", b"# Zod\n")
        self.write("kanon/core-kanon/references/core.md", b"# Core, newer\n")
        second = self.commit("second")
        notes, problems = sync_rules.sync(self.src, second, self.rules, self.manifest_path, update=True)
        self.assertEqual([], problems)
        self.assertIn("added add-ons/zod.md", notes)
        self.assertIn("updated core.md", notes)
        self.assertEqual(second, self.doc()["source"]["commit"])
        self.assertEqual([], self.check())

    def test_update_removes_a_copy_whose_source_is_gone(self):
        self.git("rm", "--quiet", "kanon/nextjs-kanon/references/add-ons/axios.md")
        second = self.commit("second")
        notes, _ = sync_rules.sync(self.src, second, self.rules, self.manifest_path, update=True)
        self.assertIn("removed add-ons/axios.md", notes)
        self.assertFalse(os.path.exists(os.path.join(self.rules, "add-ons", "axios.md")))
        self.assertEqual([], self.check())

    def test_update_reports_a_file_in_a_watched_folder_that_no_layout_maps(self):
        self.write("kanon/nextjs-kanon/references/recipes/new.md", b"# New\n")
        second = self.commit("second")
        _, problems = sync_rules.sync(self.src, second, self.rules, self.manifest_path, update=True)
        self.assertEqual(["kanon/nextjs-kanon/references/recipes/new.md: in a watched source folder but not mapped by LAYOUT"], problems)

    def test_update_reads_git_objects_not_the_working_tree(self):
        self.write("kanon/core-kanon/references/core.md", b"# Uncommitted\n")
        sync_rules.sync(self.src, self.first, self.rules, self.manifest_path, update=True)
        with open(os.path.join(self.rules, "core.md"), "rb") as f:
            self.assertEqual(b"# Core\n", f.read())

    def test_source_problems_clean_and_changed(self):
        self.assertEqual([], sync_rules.source_problems(self.src, self.rules, self.doc()))
        with open(os.path.join(self.rules, "core.md"), "ab") as f:
            f.write(b"edit\n")
        problems = sync_rules.source_problems(self.src, self.rules, self.doc())
        self.assertEqual(1, len(problems))
        self.assertTrue(problems[0].startswith("core.md: differs from kanon/core-kanon/references/core.md"))

    def test_skill_md_is_not_shipped(self):
        self.assertFalse(any(e["path"].endswith("SKILL.md") for e in self.doc()["files"]))


if __name__ == "__main__":
    unittest.main()
