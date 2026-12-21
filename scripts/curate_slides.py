"""Find feature releases without a slideshow and prepare a Copilot coding agent task for each.

  python scripts/curate_slides.py --list [--since-days 365] [--max 3]   # JSON list of candidates
  python scripts/curate_slides.py --issue ums-12.13.100 > body.md       # issue body with the release notes

Candidates are feature releases (kind "major") from site/api/releases.json without a deck in
json/featured/<release-id>.json, newest first. Build the catalog with scripts/build.py first.
The issue body embeds IGEL's release notes (IGEL OS: App Portal
app.json changelog; UMS: the Readme attached to the KB release page), so the coding agent does not
need network access to IGEL's sites, plus the deck rules. draft-slides.yml opens the issue and
assigns it to Copilot, which writes the deck and opens a pull request.
"""
import argparse, html, json, os, re, sys, urllib.error, urllib.parse, urllib.request
from datetime import date, timedelta
from pathlib import Path

from deck import LABELS, load_featured

ROOT = Path(__file__).resolve().parent.parent
FEATURED = ROOT / "json" / "featured"
RELEASES = ROOT / "site" / "api" / "releases.json"
APPS = "https://app.igel.com/api/applications"
# GitHub caps issue bodies at 65,536 characters
MAX_NOTES = int(os.environ.get("MAX_NOTES_CHARS", "50000"))
UA = {"User-Agent": "Mozilla/5.0 (compatible; igel-knowledge-curator; +https://github.com/erikgraa/igel-knowledge)"}


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return r.read().decode("utf-8-sig", "replace")


def load_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def catalog():
    cloud = load_json(RELEASES.with_name("issues.json"))["cloudReleases"]
    return load_json(RELEASES)["releases"] + [dict(r, kind="major" if r["version"].endswith(".100") else "patch") for r in cloud]


def candidates(since_days, limit):
    featured = {d["id"] for d in load_featured(FEATURED)}
    cutoff = (date.today() - timedelta(days=since_days)).isoformat()
    rel = [r for r in catalog()
           if r["kind"] == "major" and r["id"] not in featured and r.get("date", "") >= cutoff]
    rel.sort(key=lambda r: r["date"], reverse=True)
    return [{"id": r["id"], "name": r["name"], "date": r["date"]} for r in rel[:limit]]


def text_of(page):
    page = re.sub(r"(?is)<(script|style|nav|header|footer)\b.*?</\1>", " ", page)
    page = re.sub(r"(?i)<br\s*/?>|</(p|li|h\d|tr|div)>", "\n", page)
    page = re.sub(r"(?i)<li[^>]*>", "\n- ", page)
    page = html.unescape(re.sub(r"<[^>]+>", " ", page))
    page = re.sub(r"[ \t\r\f\v]+", " ", page)
    return re.sub(r"\n\s*\n+", "\n", page).strip()


def release_notes(r):
    """Returns (source URL, source label, notes text)."""
    if r["product"] in ("ums", "icg"):
        page = get(r["url"])
        # The KB page is a short header that links the full Readme as a .txt attachment
        m = re.search(r'href="([^"]+?\.txt[^"]*)"', page)
        if m:
            return r["url"], f"IGEL KB: {r['name']} release notes", get(urllib.parse.urljoin(r["url"], html.unescape(m.group(1))))
        return r["url"], f"IGEL KB: {r['name']} release notes", text_of(page)
    apps = [a for a in json.loads(get(APPS)) if a.get("name") == "base_system"]
    rows = load_json(ROOT / "json" / "os-dates.json")
    wanted = {row["v"] for row in rows if re.sub(r"^12\.0+(\d)", r"12.\1", row["pub"]).split(" ")[0] == r["version"]
              and " PR " not in row["pub"]}
    app = next((a for a in apps if a["version"] in wanted), None)
    if not app:
        raise LookupError(f"no App Portal entry for {r['name']}")
    url = app["package"]["app"]
    notes = (json.loads(get(url)).get("changelog") or {}).get("en") or ""
    if not notes.strip():
        raise LookupError(f"empty changelog in {url}")
    return url, f"IGEL App Portal changelog (Base System {r['version']})", notes


def issue_body(r):
    try:
        source, label, notes = release_notes(r)
        trimmed = len(notes) > MAX_NOTES
        notes_md = f"<details><summary>Release notes ({label}){' — trimmed' if trimmed else ''}</summary>\n\n````text\n{notes[:MAX_NOTES]}\n````\n</details>"
    except (urllib.error.URLError, LookupError, ValueError) as e:
        source, label = r["url"], "release notes"
        notes_md = f"> ⚠ The release notes could not be fetched automatically ({e}). Use {r['url']}."
    example = "os-12.9.0" if r["product"] == "os" else "ums-12.14.100"
    return f"""Write the featured slideshow for **{r['name']}** ({r['date']}) as one object in `json/featured/{r['id']}.json`.

**Fixed fields**
```json
{{"id": "{r['id']}", "product": "{r['product']}", "version": "{r['version']}", "date": "{r['date']}",
 "source": "{source}", "sourceLabel": "{label}"}}
```

**Rules**
- Follow the format of the existing decks (e.g. `json/featured/{example}.json`); `scripts/deck.py` is the schema. The build orders decks by product and newest date.
- Use **only** facts from the release notes below. Never invent settings, registry keys, menu paths, commands or API endpoints.
- If these notes explicitly enhance, remove or replace an earlier highlight, add a top-level `historyUpdates` entry in THIS release's file with `deck` (the earlier release id), `slide` (its exact slide title), `change` (`Enhanced`, `Removed` or `Replaced`), and `detail` explaining the scope. The build adds the public `history` entry to the earlier slide. Do not edit earlier decks. Never infer removal or continued availability from silence.
- When the notes explicitly drop a supported host OS or database, include a highlight with area `Supported environment` naming the platform and version. Do not leave upgrade blockers only in tidbits.
- Use the `Warning` snippet label for a required compatibility check or pre-upgrade precaution; keep general information labeled `Info`.
- Add `upgradeNotes` only for upgrade, rollback or compatibility precautions explicitly documented for this release. Preserve the affected versions, hardware and other conditions. Do not infer a supported upgrade path.
- `slides`: the 3–6 most significant new features (no overview slide; it is generated). Each has `area`, `title`, `what` (1–2 sentences), `why` (1–2 sentences on why an admin cares) and `enable` (1–3 snippets).
- `enable[].label` is one of: {", ".join(sorted(LABELS))}. Use `IGEL OS shell` (`setparam <key> <value>`) only when the notes name the registry key, and `IMI API`/`PowerShell` only for documented endpoints; otherwise `Info`.
- Add `"note": "⚠ …"` to any slide with a detail the notes don't state (e.g. an exact menu path).
- `tidbits`: 2–4 `[emoji, html]` pairs with notable facts; only `<b>`, `<i>`, `<code>`, `<kbd>` tags. `stack`: bundled component versions named in the notes.
- Write "IGEL" in uppercase; plain, concise English.
- Run `python3 scripts/build.py --offline` and `python3 -m unittest discover -s scripts`. Commit only `json/featured/{r['id']}.json`, including any history updates. Do not commit generated `site/` assets, a shared deck list, or unrelated cache changes; CI builds the complete site for Pages and containers.

{notes_md}
"""


def output(**kv):
    if out := os.environ.get("GITHUB_OUTPUT"):
        with open(out, "a", encoding="utf-8") as f:
            for k, v in kv.items():
                f.write(f"{k}={v}\n")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--issue", metavar="RELEASE_ID")
    ap.add_argument("--since-days", type=int, default=365)
    ap.add_argument("--max", type=int, default=3)
    a = ap.parse_args()
    if a.list:
        c = candidates(a.since_days, a.max)
        print(json.dumps(c))
        output(candidates=json.dumps(c))
        return 0
    if a.issue:
        r = next((x for x in catalog() if x["id"] == a.issue), None)
        if not r:
            sys.exit(f"unknown release {a.issue}")
        sys.stdout.reconfigure(encoding="utf-8")
        print(issue_body(r))
        return 0
    ap.error("use --list or --issue")


if __name__ == "__main__":
    sys.exit(main())
