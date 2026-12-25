"""Gate run: generate a sample product and run every step of its .factory/recipe.yml, in order, from a clean environment.

Needs network for `pnpm install` and several minutes, so it only runs when NEXTJS_TEMPLATE_GATES=1:
    NEXTJS_TEMPLATE_GATES=1 python3 -m unittest tests.test_gates -v"""
import os, re, subprocess, sys, tempfile, time, unittest

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SCRIPT = os.path.join(REPO, "scripts", "new-repo.py")
STEP_TIMEOUT = 1800
# Variables the recipe steps have to set themselves, so a value in the caller's shell cannot hide a missing one.
STRIPPED_ENV = ("NEXT_PUBLIC_API_BASE_URL", "NEXT_PUBLIC_SITE_URL", "NEXT_PUBLIC_APP_ENVIRONMENT", "NEXTJS_TEMPLATE_GATES")


def parse_recipe(path):
    """Reads the restricted recipe shape: sections, `- name:` lines and one-line `run:` lines.
    Returns a list of (section, name, command) in file order."""
    steps, section, name = [], None, None
    with open(path, encoding="utf-8") as f:
        for number, line in enumerate(f.read().splitlines(), 1):
            if not line.strip() or line.lstrip().startswith("#") or line == "version: 1":
                continue
            if m := re.fullmatch(r"(setup|checks|teardown):(?: \[\])?", line):
                section = m.group(1)
            elif m := re.fullmatch(r"  - name: (.+)", line):
                name = m.group(1).strip()
            elif m := re.fullmatch(r"    run: (.+)", line):
                steps.append((section, name, m.group(1).strip()))
            else:
                raise ValueError(f"{path}:{number}: not in the recipe shape: {line!r}")
    return steps


def clean_env():
    env = {k: v for k, v in os.environ.items() if k not in STRIPPED_ENV}
    # A git repository in a temp directory has to find no hook path from the caller's shell.
    env.pop("GIT_DIR", None)
    env.pop("GIT_WORK_TREE", None)
    return env


def git(repo, *args):
    return subprocess.run(["git", "-c", "user.name=Gate Run", "-c", "user.email=gate-run@example.test", *args],
                          cwd=repo, capture_output=True, text=True)


class ParseRecipeTest(unittest.TestCase):
    """Always runs: the parser the gate run depends on."""

    def test_reads_sections_names_and_commands(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "recipe.yml")
            with open(path, "w", encoding="utf-8") as f:
                f.write("version: 1\nsetup:\n  - name: a\n    run: echo a\nchecks:\n  - name: b\n    run: echo b && echo c\nteardown: []\n")
            self.assertEqual(parse_recipe(path), [("setup", "a", "echo a"), ("checks", "b", "echo b && echo c")])

    def test_rejects_a_line_outside_the_shape(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "recipe.yml")
            with open(path, "w", encoding="utf-8") as f:
                f.write("version: 1\nchecks:\n  - name: b\n    run: |\n      echo b\n")
            with self.assertRaises(ValueError):
                parse_recipe(path)

    def test_the_root_recipe_does_not_set_the_gate_variable_in_the_unit_step(self):
        steps = {name: command for _section, name, command in parse_recipe(os.path.join(REPO, ".factory", "recipe.yml"))}
        self.assertNotIn("NEXTJS_TEMPLATE_GATES", steps["unit"])
        self.assertIn("NEXTJS_TEMPLATE_GATES=1", steps["gates"])


@unittest.skipUnless(os.environ.get("NEXTJS_TEMPLATE_GATES") == "1", "set NEXTJS_TEMPLATE_GATES=1 to run the gate run")
class GateRunTest(unittest.TestCase):
    NAME, SLUG, MODULES = "Sample Product", "sample-product", "Orders,SessionPacks"
    # Over 82 characters and with an apostrophe: either one breaks a pitch written straight into a TypeScript string.
    PITCH = "The gate run's sample pitch, long enough to pass one hundred columns if it ever lands in a TypeScript string."

    def test_every_recipe_step_of_a_generated_product_passes(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = os.path.join(tmp, self.SLUG)
            made = subprocess.run([sys.executable, SCRIPT, "--name", self.NAME, "--slug", self.SLUG, "--pitch", self.PITCH,
                                   "--target", repo, "--no-git", "--modules", self.MODULES], capture_output=True, text=True)
            self.assertEqual(made.returncode, 0, made.stdout + made.stderr)
            # The product needs its own git repository: `pnpm install` runs `vp config`, which writes hook settings into the nearest one.
            self.assertEqual(git(repo, "init", "-q", "-b", "main").returncode, 0)
            self.assertEqual(git(repo, "add", "-A").returncode, 0)
            committed = git(repo, "commit", "-q", "-m", "Gate run")
            self.assertEqual(committed.returncode, 0, committed.stdout + committed.stderr)

            steps = parse_recipe(os.path.join(repo, ".factory", "recipe.yml"))
            self.assertIn("checks", [section for section, _name, _command in steps])
            env = clean_env()
            failures, table = [], []
            try:
                for section in ("setup", "checks"):
                    for _section, step, command in (s for s in steps if s[0] == section):
                        start = time.time()
                        try:
                            r = subprocess.run(command, shell=True, cwd=repo, env=env, capture_output=True, text=True, timeout=STEP_TIMEOUT)
                            code, output = r.returncode, r.stdout + r.stderr
                        except subprocess.TimeoutExpired as e:
                            code, output = -1, f"timed out after {STEP_TIMEOUT}s\n{e.stdout or ''}{e.stderr or ''}"
                        table.append(f"{self.SLUG} {section}/{step}: exit {code} in {time.time() - start:.1f}s")
                        if code != 0:
                            failures.append(f"{section}/{step}: {command}\n{output[-3000:]}")
                            if section == "setup":
                                break
                    if section == "setup" and failures:
                        break
                # Token substitution rewrites package.json; the committed lockfile has to keep matching it without a change.
                again = subprocess.run("pnpm install --frozen-lockfile", shell=True, cwd=repo, env=env, capture_output=True, text=True, timeout=STEP_TIMEOUT)
                table.append(f"{self.SLUG} lockfile/frozen-install: exit {again.returncode}")
                if again.returncode != 0:
                    failures.append("pnpm install --frozen-lockfile after token substitution\n" + (again.stdout + again.stderr)[-3000:])
                changed = git(repo, "status", "--porcelain", "--", "pnpm-lock.yaml").stdout.strip()
                if changed:
                    failures.append(f"pnpm-lock.yaml changed during the run: {changed}")
            finally:
                for section, step, command in steps:
                    if section == "teardown":
                        subprocess.run(command, shell=True, cwd=repo, env=env, capture_output=True, text=True, timeout=STEP_TIMEOUT)
            print("\n" + "\n".join(table))
            self.assertEqual(failures, [], "\n".join(failures))


if __name__ == "__main__":
    unittest.main()
