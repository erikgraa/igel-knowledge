import copy
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from unittest.mock import patch

from curate_slides import candidates, issue_body
from deck import load_featured

ROOT = Path(__file__).resolve().parent.parent
GENERATED = (
    "data.js", "feed.json", "feed.xml", "api/featured.json", "api/releases.json",
    "api/os.json", "api/ums.json", "api/latest.json", "api/support.json",
)


def write_deck(directory, deck, name=None):
    path = directory / (name or f"{deck['id']}.json")
    path.write_text(json.dumps(deck, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return path


class DeckTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.directory = Path(self.temp.name)
        self.earlier = json.loads((ROOT / "json" / "featured" / "ums-12.14.100.json").read_text(encoding="utf-8"))
        self.later = copy.deepcopy(self.earlier)
        self.later.update(id="ums-12.15.100", version="12.15.100", date="2026-11-16")
        self.update = {
            "deck": self.earlier["id"], "slide": self.earlier["slides"][0]["title"],
            "change": "Enhanced", "detail": "Explicitly documented enhancement.",
        }
        self.later["historyUpdates"] = [self.update]
        write_deck(self.directory, self.earlier)

    def test_aggregation_orders_decks_and_preserves_public_history_shape(self):
        write_deck(self.directory, self.later)
        decks = load_featured(self.directory)
        self.assertEqual([d["id"] for d in decks], [self.later["id"], self.earlier["id"]])
        self.assertNotIn("historyUpdates", decks[0])
        self.assertEqual(decks[1]["slides"][0]["history"], [{
            "release": self.later["id"], "change": "Enhanced", "detail": self.update["detail"],
        }])
        self.assertEqual(load_featured(self.directory), decks)
        self.assertNotIn("history", json.loads(
            (self.directory / f"{self.earlier['id']}.json").read_text(encoding="utf-8"))["slides"][0])

    def test_invalid_sources_fail_with_filename(self):
        cases = [
            ([], "bad.json", "deck is not an object"),
            (self.later, "wrong.json", "filename must match"),
            ({**self.later, "historyUpdates": [{}]}, None, "historyUpdates"),
            ({**self.later, "slides": []}, None, "slides must have"),
        ]
        for deck, name, message in cases:
            with self.subTest(message=message):
                path = write_deck(self.directory, deck, name)
                with self.assertRaisesRegex(ValueError, message) as error:
                    load_featured(self.directory)
                self.assertIn(path.name, str(error.exception))
                path.unlink()
        (self.directory / "broken.json").write_text("{", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "broken.json"):
            load_featured(self.directory)

    def test_history_targets_must_be_unique_earlier_slides_of_same_product(self):
        cases = [
            ({**self.update, "deck": "ums-0.0.0"}, {}, "earlier"),
            ({**self.update, "deck": self.later["id"]}, {}, "earlier"),
            (self.update, {"date": self.earlier["date"]}, "earlier"),
            (self.update, {"id": "icg-12.15.100", "product": "icg"}, "earlier"),
            ({**self.update, "slide": "No such slide"}, {}, "exactly once"),
        ]
        for update, changes, message in cases:
            with self.subTest(update=update, changes=changes):
                deck = {**self.later, **changes, "historyUpdates": [update]}
                path = write_deck(self.directory, deck)
                with self.assertRaisesRegex(ValueError, message):
                    load_featured(self.directory)
                path.unlink()
        self.later["historyUpdates"].append(copy.deepcopy(self.update))
        write_deck(self.directory, self.later)
        with self.assertRaisesRegex(ValueError, "duplicate history"):
            load_featured(self.directory)

    def test_inline_histories_cannot_reintroduce_shared_source_edits(self):
        self.earlier["slides"][0]["history"] = []
        write_deck(self.directory, self.earlier)
        with self.assertRaisesRegex(ValueError, "later release's historyUpdates"):
            load_featured(self.directory)

    def test_curator_reads_sources_and_requests_only_release_owned_changes(self):
        release = {**self.later, "kind": "major", "name": "IGEL UMS 12.15.100"}
        with patch("curate_slides.FEATURED", self.directory), patch("curate_slides.catalog", return_value=[release]):
            self.assertEqual([r["id"] for r in candidates(100000, 3)], [release["id"]])
            write_deck(self.directory, self.later)
            self.assertEqual(candidates(100000, 3), [])
        with patch("curate_slides.release_notes", return_value=("https://example.com", "Release notes", "A new feature.")):
            body = issue_body(release)
        self.assertIn("Commit only `json/featured/ums-12.15.100.json`", body)
        self.assertIn("historyUpdates", body)
        self.assertIn("Do not edit earlier decks", body)
        self.assertNotIn("`json/featured.json`", body)


class IndependentSlideshowTests(unittest.TestCase):
    def test_independent_prs_merge_in_both_orders_and_build_complete_assets(self):
        with tempfile.TemporaryDirectory() as temp:
            repo = Path(temp)
            for folder in ("scripts", "json", "site"):
                shutil.copytree(ROOT / folder, repo / folder, ignore=shutil.ignore_patterns("__pycache__"))
            for name in ("VERSION", ".gitignore"):
                shutil.copyfile(ROOT / name, repo / name)
            for name in GENERATED:
                (repo / "site" / name).unlink(missing_ok=True)
            sources = repo / "json" / "featured"
            additions = []
            for rid in ("ums-12.15.100", "ums-12.16.100"):
                path = sources / f"{rid}.json"
                additions.append(json.loads(path.read_text(encoding="utf-8")))
                path.unlink()
            # Both additions update the same earlier slide, but own separate files.
            common = copy.deepcopy(additions[0]["historyUpdates"][0])
            additions[1]["historyUpdates"].append({**common, "detail": "Independent PR regression fixture."})
            env = {**os.environ, "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": os.devnull}
            env.pop("GITHUB_OUTPUT", None)

            def run(*args, check=True):
                result = subprocess.run(args, cwd=repo, env=env, text=True, encoding="utf-8",
                                        stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
                if check:
                    self.assertEqual(result.returncode, 0, result.stdout)
                return result

            def git(*args):
                return run("git", *args).stdout.strip()

            def build():
                run(sys.executable, str(repo / "scripts" / "build.py"), "--offline")
                self.assertEqual(git("status", "--porcelain"), "", "build changed tracked sources")

            git("init", "--quiet", "-b", "base")
            git("config", "user.name", "Slideshow regression test")
            git("config", "user.email", "test@example.invalid")
            git("config", "core.autocrlf", "false")
            run(sys.executable, str(repo / "scripts" / "build.py"), "--offline")
            git("add", ".")
            git("commit", "--quiet", "-m", "Shared base")
            for index, deck in enumerate(additions):
                git("checkout", "--quiet", "-b", f"pr-{index}", "base")
                write_deck(sources, deck)
                run(sys.executable, str(repo / "scripts" / "build.py"), "--offline")
                git("add", ".")
                self.assertEqual(git("diff", "--cached", "--name-only"), f"json/featured/{deck['id']}.json")
                git("commit", "--quiet", "-m", f"Add {deck['id']}")
            for index, order in enumerate((("pr-0", "pr-1"), ("pr-1", "pr-0"))):
                git("checkout", "--quiet", "-b", f"merge-{index}", "base")
                for branch in order:
                    git("merge", "--quiet", "--no-edit", branch)
                for name in GENERATED:
                    (repo / "site" / name).unlink(missing_ok=True)
                build()
                site = repo / "site"

                def read(name):
                    return json.loads((site / name).read_text(encoding="utf-8"))

                featured = read("api/featured.json")
                self.assertEqual(featured, load_featured(sources))
                self.assertEqual({d["id"] for d in featured}, {p.stem for p in sources.glob("*.json")})
                self.assertTrue({"ums-12.16.100", "icg-12.13.100", "icg-12.14.100", "icg-12.15.100"}
                                <= {d["id"] for d in featured})
                target = next(d for d in featured if d["id"] == common["deck"])
                slide = next(s for s in target["slides"] if s["title"] == common["slide"])
                self.assertEqual([h["release"] for h in slide["history"]],
                                 ["ums-12.15.100", "ums-12.16.100"])
                releases = read("api/releases.json")
                self.assertEqual(releases["count"], len(releases["releases"]))
                for product in ("os", "ums"):
                    self.assertEqual(read(f"api/{product}.json"),
                                     [r for r in releases["releases"] if r["product"] == product])
                data = json.loads((site / "data.js").read_text(encoding="utf-8")
                                  .removeprefix("window.IGEL=").removesuffix(";\n"))
                self.assertEqual(data["featured"], featured)
                self.assertEqual(data["releases"], releases["releases"])
                self.assertEqual(len(read("feed.json")["items"]), releases["count"])
                self.assertEqual(len(ET.parse(site / "feed.xml").findall("./channel/item")), releases["count"])
                for name in ("api/latest.json", "api/support.json", "api/issues.json", "api/advisories.json",
                             "api/security-highlights.json", "api/ums-environments.json"):
                    self.assertTrue(read(name), name)
                snapshot = {name: (site / name).read_bytes() for name in GENERATED}
                build()
                self.assertEqual(snapshot, {name: (site / name).read_bytes() for name in GENERATED})

            invalid = copy.deepcopy(additions[1])
            invalid["date"] = "2026-12-17"
            write_deck(sources, invalid)
            failed = run(sys.executable, str(repo / "scripts" / "build.py"), "--offline", check=False)
            self.assertNotEqual(failed.returncode, 0)
            self.assertIn("deck must match a catalog release", failed.stdout)


if __name__ == "__main__":
    unittest.main()
