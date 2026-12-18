"""Checks for overlays/cloudflare: the Worker config, the file list and the package.json keys the overlay owns.
    python3 -m unittest tests.test_overlay -v"""
import datetime, json, os, re, unittest

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OVERLAY = os.path.join(REPO, "overlays", "cloudflare")
TEMPLATE = os.path.join(REPO, "template")
TEMPLATE_PACKAGE = os.path.join(TEMPLATE, "package.json")
TOKEN_RE = re.compile(r"\{\{[A-Z][A-Z0-9_]*\}\}")
EM_DASH = chr(0x2014)
# Files that stay in the template repository and describe the overlay; every other file is a product file.
META_FILES = {"README.md", "overlay.json"}


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def strip_jsonc(text):
    """Remove // and /* */ comments and trailing commas. A scanner, because `https://` can sit inside a string."""
    out, i, n, in_string = [], 0, len(text), False
    while i < n:
        c = text[i]
        if in_string:
            out.append(c)
            if c == "\\" and i + 1 < n:
                out.append(text[i + 1])
                i += 1
            elif c == '"':
                in_string = False
        elif c == '"':
            in_string = True
            out.append(c)
        elif text.startswith("//", i):
            while i < n and text[i] != "\n":
                i += 1
            continue
        elif text.startswith("/*", i):
            end = text.index("*/", i + 2)
            i = end + 2
            continue
        else:
            out.append(c)
        i += 1
    return re.sub(r",(\s*[}\]])", r"\1", "".join(out))


def load_jsonc(path):
    return json.loads(strip_jsonc(read(path)))


def overlay_files():
    found = []
    for base, dirs, files in os.walk(OVERLAY):
        dirs[:] = [d for d in dirs if d not in ("node_modules", ".open-next", ".wrangler")]
        for name in files:
            if name != ".DS_Store":
                found.append(os.path.relpath(os.path.join(base, name), OVERLAY).replace(os.sep, "/"))
    return sorted(found)


class StripJsoncTest(unittest.TestCase):
    def test_comment_markers_inside_strings_survive(self):
        parsed = json.loads(strip_jsonc('{ "url": "https://example.test/a", // note\n "b": [1, 2,], /* x */ "c": "/* y */" }'))
        self.assertEqual(parsed, {"url": "https://example.test/a", "b": [1, 2], "c": "/* y */"})


class WranglerConfigTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.config = load_jsonc(os.path.join(OVERLAY, "wrangler.jsonc"))

    def blocks(self):
        """The top level plus every named environment block."""
        return [self.config, *self.config.get("env", {}).values()]

    def test_name_uses_the_slug_token(self):
        self.assertEqual(self.config["name"], "{{PRODUCT_SLUG}}-frontend")

    def test_entry_and_assets_point_at_the_open_next_output(self):
        self.assertEqual(self.config["main"], ".open-next/worker.js")
        self.assertEqual(self.config["assets"], {"directory": ".open-next/assets", "binding": "ASSETS"})

    def test_compatibility_date_is_valid_and_not_in_the_future(self):
        date = datetime.date.fromisoformat(self.config["compatibility_date"])
        self.assertLessEqual(date, datetime.date.today())
        self.assertGreaterEqual(date, datetime.date(2024, 9, 23))

    def test_compatibility_flags(self):
        flags = self.config["compatibility_flags"]
        self.assertIn("nodejs_compat", flags)
        self.assertIn("global_fetch_strictly_public", flags)  # CF-004

    def test_edge_cache_is_on(self):
        self.assertEqual(self.config["cache"], {"enabled": True})  # CF-015

    def test_no_durable_object_binding_or_migration(self):  # CF-001
        for block in self.blocks():
            self.assertNotIn("durable_objects", block)
            self.assertNotIn("migrations", block)

    def test_self_reference_has_no_entrypoint_and_carries_props(self):  # CF-005
        (binding,) = [s for s in self.config["services"] if s["binding"] == "WORKER_SELF_REFERENCE"]
        self.assertEqual(binding["service"], self.config["name"])
        self.assertNotIn("entrypoint", binding)
        self.assertTrue(binding.get("props"))

    def test_no_account_id_routes_or_secrets(self):
        for block in self.blocks():
            for key in ("account_id", "route", "routes", "zone_id", "zone_name", "workers_dev", "secrets", "vars"):
                self.assertNotIn(key, block)

    def test_no_billed_binding_besides_the_r2_cache(self):
        for block in self.blocks():
            for key in ("kv_namespaces", "d1_databases", "queues", "hyperdrive", "vectorize"):
                self.assertNotIn(key, block)

    def test_r2_cache_bucket_binding_is_the_one_open_next_reads(self):
        (bucket,) = self.config["r2_buckets"]
        self.assertEqual(bucket, {"binding": "NEXT_INC_CACHE_R2_BUCKET", "bucket_name": "{{PRODUCT_SLUG}}-frontend-cache"})

    def test_cache_binding_name_matches_the_installed_open_next_package(self):
        package = os.path.join(TEMPLATE, "node_modules", "@opennextjs", "cloudflare", "dist", "api", "overrides", "incremental-cache", "r2-incremental-cache.js")
        if not os.path.isfile(package):
            self.skipTest("template/node_modules is not installed")
        self.assertIn('BINDING_NAME = "NEXT_INC_CACHE_R2_BUCKET"', read(package))


class OpenNextConfigTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.text = read(os.path.join(OVERLAY, "open-next.config.ts"))

    def test_incremental_cache_is_r2(self):
        self.assertIn("incrementalCache: r2IncrementalCache", self.text)
        self.assertIn("overrides/incremental-cache/r2-incremental-cache", self.text)
        self.assertNotIn("static-assets-incremental-cache", self.text)

    def test_queue_is_set_and_not_dummy(self):  # CF-006
        self.assertIn("queue: memoryQueue", self.text)
        self.assertNotRegex(self.text, r"queue:\s*['\"]dummy['\"]")

    def test_no_durable_object_override(self):  # CF-001
        self.assertNotIn("do-queue", self.text)
        self.assertNotIn("do-sharded-tag-cache", self.text)


class HeadersFileTest(unittest.TestCase):
    def test_assets_folder_is_one_year_immutable(self):  # CF-018
        text = read(os.path.join(OVERLAY, "public", "_headers"))
        self.assertRegex(text, r"(?m)^/assets/\*\n  Cache-Control: public, max-age=31536000, immutable$")
        self.assertIn("renamed, never replaced", text)

    def test_next_static_is_immutable_here_because_cloudflare_serves_it_without_the_worker(self):  # CF-007
        text = read(os.path.join(OVERLAY, "public", "_headers"))
        self.assertRegex(text, r"(?m)^/_next/static/\*\n  Cache-Control: public, max-age=31536000, immutable$")
        rules = [line for line in text.splitlines() if line.startswith("/")]
        self.assertEqual(rules, ["/assets/*", "/_next/static/*"])
        self.assertIn("without running the Worker", text)
        self.assertIn("max-age=0, must-revalidate", text)

    def test_readme_states_why_both_next_static_rules_exist(self):  # CF-007
        text = read(os.path.join(OVERLAY, "README.md"))
        self.assertIn("in two places (CF-007)", text)
        self.assertIn("without running the Worker", text)
        self.assertIn("max-age=0, must-revalidate", text)

    def test_no_content_security_policy(self):
        self.assertNotIn("Content-Security-Policy", read(os.path.join(OVERLAY, "public", "_headers")))


class OverlayManifestTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.manifest = json.loads(read(os.path.join(OVERLAY, "overlay.json")))

    def test_listed_files_exist(self):
        for rel in self.manifest["files"]:
            self.assertTrue(os.path.isfile(os.path.join(OVERLAY, rel)), rel)

    def test_every_product_file_is_listed(self):
        product_files = [f for f in overlay_files() if f not in META_FILES]
        self.assertEqual(sorted(self.manifest["files"]), product_files)

    def test_no_leftover_tokens_except_the_slug(self):
        for rel in overlay_files():
            for token in TOKEN_RE.findall(read(os.path.join(OVERLAY, rel))):
                self.assertEqual(token, "{{PRODUCT_SLUG}}", rel)

    def test_no_em_dash(self):
        for rel in overlay_files():
            self.assertNotIn(EM_DASH, read(os.path.join(OVERLAY, rel)), rel)

    def test_template_package_json_has_the_owned_keys(self):
        package = json.loads(read(TEMPLATE_PACKAGE))
        owned = self.manifest["packageJson"]
        for key in owned["scripts"]:
            self.assertIn(key, package["scripts"])
        for key in owned["dependencies"]:
            self.assertIn(key, package["dependencies"])
        for key in owned["devDependencies"]:
            self.assertIn(key, package["devDependencies"])

    def test_preview_uses_the_open_next_cli_and_deploy_goes_through_the_deploy_script(self):  # CF-023
        scripts = json.loads(read(TEMPLATE_PACKAGE))["scripts"]
        self.assertIn("opennextjs-cloudflare build", scripts["preview"])
        self.assertIn("opennextjs-cloudflare preview", scripts["preview"])
        self.assertEqual(scripts["deploy"], "node scripts/deploy-cloudflare.ts")
        self.assertEqual(scripts["size-budget"], "node scripts/size-budget.ts")

    def test_typegen_scripts_run_next_and_wrangler_typegen_first(self):
        scripts = json.loads(read(TEMPLATE_PACKAGE))["scripts"]
        self.assertTrue(scripts["check"].startswith("pnpm exec next typegen && pnpm cf-typegen && "))
        self.assertTrue(scripts["typecheck"].startswith("next typegen && pnpm cf-typegen && "))
        self.assertIn("cloudflare-env.d.ts", scripts["cf-typegen"])


class ScriptsTest(unittest.TestCase):
    """CF-008, CF-023, CF-024 and TOOLING-007 for the scripts the overlay ships."""

    @classmethod
    def setUpClass(cls):
        cls.scripts = os.path.join(OVERLAY, "scripts")

    def test_every_script_is_typescript(self):
        for base, _dirs, files in os.walk(self.scripts):
            for name in files:
                self.assertTrue(name.endswith(".ts") or name == "size-budget.baseline.json", name)

    def test_deploy_script_builds_checks_the_budget_then_deploys_through_open_next(self):
        text = read(os.path.join(self.scripts, "deploy-cloudflare.ts"))
        order = [text.index(marker) for marker in ("'opennextjs-cloudflare', 'build'", "scripts/size-budget.ts", "'opennextjs-cloudflare', 'deploy'")]
        self.assertEqual(order, sorted(order))
        self.assertIn("skew", text.lower())

    def test_baseline_is_a_real_measurement_under_the_worker_limit(self):
        baseline = json.loads(read(os.path.join(self.scripts, "size-budget.baseline.json")))
        self.assertEqual(sorted(baseline), ["clientLargestChunkBytes", "workerBytes", "workerGzipBytes"])
        for value in baseline.values():
            self.assertIsInstance(value, int)
            self.assertGreater(value, 0)
        self.assertLess(baseline["workerGzipBytes"], 8 * 1024 * 1024)  # CF-024
        self.assertLess(baseline["workerGzipBytes"], baseline["workerBytes"])

    def test_budget_limits_follow_the_rules(self):
        text = read(os.path.join(self.scripts, "lib", "sizeBudget.ts"))
        self.assertIn("8 * 1024 * 1024", text)  # CF-024
        self.assertIn("GROWTH_LIMIT = 0.05", text)  # CF-008, CF-024


class TemplateSideTest(unittest.TestCase):
    """Files in template/ that the overlay depends on."""

    def test_next_config_sets_no_hsts_and_sets_immutable_static_headers_in_production(self):  # CF-019, CF-007
        text = read(os.path.join(TEMPLATE, "next.config.ts"))
        self.assertNotIn("'Strict-Transport-Security'", text)
        self.assertIn("source: '/_next/static/:path*'", text)
        self.assertIn("public, max-age=31536000, immutable", text)
        self.assertIn("...(isProduction", text)

    def test_next_config_is_a_function_of_the_phase(self):
        text = read(os.path.join(TEMPLATE, "next.config.ts"))
        self.assertIn("export default function nextConfig(phase: string)", text)
        self.assertIn("PHASE_PRODUCTION_BUILD", text)
        self.assertIn("PHASE_PRODUCTION_SERVER", text)

    def test_generated_cloudflare_types_are_ignored_by_git_and_the_formatter(self):
        self.assertIn("cloudflare-env.d.ts", read(os.path.join(TEMPLATE, ".gitignore")).splitlines())
        self.assertIn(".dev.vars", read(os.path.join(TEMPLATE, ".gitignore")).splitlines())
        vite = read(os.path.join(TEMPLATE, "vite.config.ts"))
        self.assertEqual(vite.count("'cloudflare-env.d.ts'"), 2)  # the fmt and lint ignore lists

    def test_knip_reads_script_tests(self):
        self.assertIn("scripts/**/tests/**/*.ts", json.loads(read(os.path.join(TEMPLATE, "knip.json")))["entry"])


if __name__ == "__main__":
    unittest.main()
