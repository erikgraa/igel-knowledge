import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from issues import INDEX, RELEASES, article_entries, assemble, enrich, icg_document, icg_slugs, load_json, os_entries, readme_entries
from release_ids import os_release
from security_highlights import fixed_by_release


class IssuesTest(unittest.TestCase):
    def test_icg_index_uses_published_base_for_current_and_legacy_releases(self):
        base = "https://kb.igel.com/en/igel-cloud-gateway/12.15/"
        page = """<a href="/en/igel-cloud-gateway/12.15/notes-for-release-icg-12-15-110">Latest</a>
<a href="/en/igel-cloud-gateway/12.15/notes-for-release-2-05-110">Legacy</a>
<a href="/en/igel-cloud-gateway/12.15/notes-for-release-icg-12-15-110">Duplicate</a>
<a href="/en/igel-cloud-gateway/12x15/notes-for-release-1-01-100">Wrong base</a>"""
        with patch("issues.get", return_value=page) as get:
            self.assertEqual(icg_slugs(), ["notes-for-release-icg-12-15-110", "notes-for-release-2-05-110"])
        get.assert_called_once_with(base + "icg-release-notes")

    def test_icg_index_errors_remain_fatal(self):
        with patch("issues.get", return_value="<article>No release links</article>"):
            with self.assertRaisesRegex(ValueError, "no release links"):
                icg_slugs()
        with patch("issues.get", side_effect=HTTPError("index", 404, "Not Found", {}, None)):
            with self.assertRaises(HTTPError):
                icg_slugs()

    def test_icg_document_follows_sections_under_published_base(self):
        base = "https://kb.igel.com/en/igel-cloud-gateway/12.15/"
        pages = {
            base + "notes-for-release-icg-12-09-100": """<article><h1>Notes for Release ICG 12.09.100</h1>
<section><a href="/en/igel-cloud-gateway/12.15/known-issues-icg-12-09-100">Known issues</a></section></article>""",
            base + "known-issues-icg-12-09-100": """<article><h1>Known Issues ICG 12.09.100</h1>
<section><p>Connection fails.</p></section></article>""",
        }
        with patch("issues.get", side_effect=pages.__getitem__):
            release, docs = icg_document("notes-for-release-icg-12-09-100")
        self.assertEqual(release["url"], base + "notes-for-release-icg-12-09-100")
        self.assertEqual(docs, [(base + "known-issues-icg-12-09-100", [("known", "", "Connection fails.")])])

    def test_limitations_keep_their_source_kind_without_duplicate_known_records(self):
        notes = """## Limitations
- Missing feature.
## Known Issues
- Device does not support HTTPS.
## Resolved Issues
- Fixed an unsupported mode."""
        rows = assemble([{"id": "os-1", "product": "os"}], [[("notes", os_entries(notes))]], {})["issues"]
        self.assertEqual([r["kind"] for r in rows], ["limitation", "known", "fixed"])
        self.assertTrue(rows[1]["limitation"])
        self.assertNotIn("limitation", rows[2])
    def test_os_release_link_preserves_exact_hotfix_build(self):
        r = os_release({"v": "12.10.1+2", "pub": "12.10.1 PR 2", "d": "2026-11-20"})
        self.assertEqual(r["url"], "https://app.igel.com/app/base_system/12.10.1%2B2/history")

    def test_changelog_boundaries_and_nested_workaround(self):
        notes = """## New Features
- Not a fix
## Known Issues
- **WiFi**
    - Connection fails
        - Workaround: reconnect.
- Ungrouped issue
## Resolved Issues
- Fixed scrolling
## Tasks
- Not a fix either"""
        self.assertEqual(list(os_entries(notes)), [
            ("known", "WiFi", "Connection fails Workaround: reconnect."),
            ("known", "", "Ungrouped issue"), ("fixed", "", "Fixed scrolling")])

    def test_readme_excludes_embedded_release_and_checks_version(self):
        notes = """Version 12.02.130
========
Resolved issues:
========
[Search]
- Fixed: Search timeout.
========
Including changes from UMS Version 12.02.120
Version 12.02.120
========
Resolved issues:
========
- Fixed: Older issue."""
        self.assertEqual(list(readme_entries(notes, "12.02.130")), [("fixed", "Search", "Fixed: Search timeout.")])
        with self.assertRaises(ValueError):
            list(readme_entries(notes, "12.02.120"))

    def test_ums_workaround_is_not_a_separate_known_issue(self):
        page = """<article><h1>Known Issues IGEL UMS 12.04.120</h1><section><h3>Devices</h3>
<ul><li>Shadowing fails if:<ul><li>Linux server</li><li>local browser</li></ul></li></ul>
<p>Workaround:</p><ul><li>Use a remote browser.</li></ul><script>unrelated</script></section></article>"""
        self.assertEqual(list(article_entries(page, "12.04.120", "known")), [
            ("known", "Devices", "Shadowing fails if: Linux server local browser Workaround: Use a remote browser.")])

    def test_refresh_reuses_enrichment_without_guessing_status(self):
        releases = [{"id": rid, "product": "os"} for rid in ["os-2", "os-1"]]
        known = ("known", "WiFi", "Disconnects.")
        fixed = ("fixed", "Desktop", "Fixed scrolling.")
        fetched = [[("url2", [fixed, fixed])], [("url1", [known])]]
        old = assemble(releases, fetched, {})
        with patch("issues.enrich", side_effect=AssertionError("unnecessary enrichment")):
            self.assertEqual(assemble(releases, fetched, old), old)
        self.assertEqual([(r["kind"], r["releases"]) for r in old["issues"]],
                         [("fixed", ["os-2"]), ("known", ["os-1"])])
        changed = assemble(releases, [[("url2", [fixed, known])], [("url1", [known])]], old)
        self.assertEqual(changed["issues"][1]["releases"], ["os-2", "os-1"])

    def test_enriches_only_known_product_problems(self):
        notes = """## Known Issues
- Updated Linux kernel to address vulnerabilities.
- After updating the Linux kernel, the device fails to start.
## Resolved Issues
- Fixed: Security Logging was missing for LDAP users.
## Security Fixes
- Updated ca-certificates."""
        with patch("issues.enrich", return_value={"headline": "Boot failure"}) as enrich:
            rows = assemble([{"id": "os-1", "product": "os"}], [[("url", os_entries(notes))]], {})["issues"]
        enrich.assert_called_once_with("", "After updating the Linux kernel, the device fails to start.")
        self.assertEqual(len(rows), 3)
        self.assertNotIn("securityFix", rows[1])
        self.assertTrue(rows[2]["securityFix"])
        self.assertTrue(all("enrichment" not in r for r in rows if r["kind"] == "fixed"))

    def test_remedies_require_documented_guidance(self):
        data = enrich("Audio", "Sound stops. Possible solution: Reconnect the device.")
        self.assertEqual(data["symptoms"], "Sound stops.")
        self.assertEqual(data["remedy"], {"label": "Possible solution", "text": "Reconnect the device."})
        self.assertNotIn("remedy", enrich("Audio", "Sound stops. No workaround: still under investigation."))
        self.assertIsNone(enrich("", "Workaround: Reconnect."))

    def test_disappearing_observation_keeps_exact_source_until_it_reappears(self):
        releases = [{"id": "os-1", "product": "os"}]
        known, fixed = ("known", "", "Sound stops."), ("fixed", "", "Fixed scrolling.")
        old = assemble(releases, [[("original", [known, fixed])]], {})
        current = [[("replacement", [fixed])]]
        saved = assemble(releases, current, old)
        row = next(i for i in saved["issues"] if i["kind"] == "known")
        self.assertEqual(row["archivedSources"], {"os-1": "original"})
        self.assertEqual(row["enrichment"]["symptoms"], known[2])
        self.assertEqual(assemble(releases, current, saved), saved)
        restored = assemble(releases, [[("replacement", [known, fixed])]], saved)
        self.assertNotIn("archivedSources", restored["issues"][0])

    def test_timestamps_track_observations_not_release_dates(self):
        release = {"id": "os-1", "product": "os", "date": "2024-01-01"}
        known = ("known", "", "Sound stops.")
        fixed = ("fixed", "", "Fixed scrolling.")
        def run(day, rows, old):
            return assemble([release], [[("url", rows)]], old, observed=day)
        first = run("2026-01-10", [known, fixed], {})
        self.assertEqual(run("2026-01-17", [fixed, known], first)["noteHistory"], first["noteHistory"])
        edited = run("2026-01-24", [known, ("known", "", "Mouse freezes."), fixed], first)
        self.assertEqual(edited["issues"][0]["firstSeen"], "2026-01-10")
        self.assertEqual(edited["issues"][1]["firstSeen"], "2026-01-24")
        self.assertEqual(edited["noteHistory"]["os-1"]["known"]["updated"], "2026-01-24")
        self.assertNotIn("updated", edited["noteHistory"]["os-1"]["fixed"])
        restored = run("2026-02-07", [known, fixed], run("2026-01-31", [fixed], first))
        self.assertNotIn("updated", restored["noteHistory"]["os-1"]["known"])

    def test_shipped_index_resolves_to_real_releases_and_sources(self):
        data = load_json(INDEX)
        releases = {r["id"]: r for r in load_json(RELEASES)["releases"]}
        releases.update({r["id"]: r for r in data["cloudReleases"]})
        rows = data["issues"]
        fixed = fixed_by_release(rows)
        for rid, release in releases.items():
            if release["product"] != "icg":
                self.assertEqual(release["security"]["cves"], sorted(fixed.get(rid, ())))
        self.assertEqual(len({r["id"] for r in rows}), len(rows))
        self.assertEqual({(r["product"], r["kind"]) for r in rows if r["kind"] != "limitation"},
                         {(p, k) for p in ["ums", "os", "icg"] for k in ["known", "fixed"]})
        for r in rows:
            if "enrichment" in r:
                self.assertIn(r["kind"], ("known", "limitation"))
                self.assertTrue(r["enrichment"]["symptoms"])
            elif r["kind"] == "fixed":
                self.assertNotIn("enrichment", r)
            for rid in r["releases"]:
                self.assertEqual(releases[rid]["product"], r["product"])
                self.assertRegex(data["sources"][rid][r["kind"]], r"^https://(app|kb)\.igel\.com/")
