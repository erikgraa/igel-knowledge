"""Build site data, feeds and the static JSON API from json/*.json.

Inputs:  json/featured.json (hand-curated slides), json/os-dates.json, json/ums-dates.json, VERSION
Outputs: site/data.js, site/feed.xml, site/feed.json, site/api/*.json, version stamp in site/*.html

The base URL used in feeds is configurable: --base-url, or the SITE_URL environment variable.
The "generated" timestamp only changes when the content changes, so rebuilding
unchanged data produces no diff.
"""
import argparse, hashlib, json, os, re, html, sys
from collections import Counter
from datetime import datetime, timezone
from email.utils import format_datetime
from pathlib import Path

from deck import validate as validate_deck
from release_ids import os_release
from security_highlights import fixed_by_release
from update_urgency import rate_release

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
DEFAULT_BASE = "https://igel.graa.dev/"
UMS_NOTES = "https://kb.igel.com/en/universal-management-suite/current/notes-for-release-igel-ums-{}"
REPO = "https://github.com/erikgraa/igel-knowledge"

ap = argparse.ArgumentParser()
ap.add_argument("--base-url", default=os.environ.get("SITE_URL") or DEFAULT_BASE)
args = ap.parse_args()
BASE = args.base_url.rstrip("/") + "/"
VERSION = (ROOT / "VERSION").read_text(encoding="utf-8").strip()


def load(name):
    return json.loads((ROOT / "json" / name).read_text(encoding="utf-8-sig"))


featured = load("featured.json")
for f in featured:
    if problems := validate_deck(f):
        sys.exit(f"json/featured.json: {f.get('id')}: " + "; ".join(problems))


def ums_release(row):
    v, d = row["v"], row["d"]
    if v == "12.06.120" and d == "2024-01-16":
        d = "2025-01-16"  # KB typo: released after 12.06.110 (2024-12-10)
    kind = "major" if v.endswith(".100") else "patch"
    return {"id": f"ums-{v}", "product": "ums", "name": f"IGEL UMS {v}", "version": v,
            "label": v, "date": d, "kind": kind, "lts": False,
            "url": UMS_NOTES.format(v.replace(".", "-"))}


releases = [os_release(r) for r in load("os-dates.json")] + [ums_release(r) for r in load("ums-dates.json")]
lesser = load("lesser-highlights.json")
for r in releases:
    r["lesserHighlights"] = lesser.get(r["id"], [])
issue_snapshot = json.loads((SITE / "api" / "issues.json").read_text(encoding="utf-8"))
cloud_releases = issue_snapshot["cloudReleases"]
fixed_cves = fixed_by_release(issue_snapshot["issues"])
for r in releases:
    r["security"] = {"cves": sorted(fixed_cves.get(r["id"], ()))}
by_id = {r["id"]: r for r in releases + cloud_releases}
for f in featured:
    r = by_id[f["id"]]
    for slide in f["slides"]:
        for h in slide.get("history", []):
            later = by_id.get(h["release"])
            if not later or later["product"] != r["product"] or later["date"] <= r["date"]:
                sys.exit(f"{f['id']}: expected a later {r['product']} release for {h['release']}")
    r["featured"] = True
    r["highlights"] = [s["title"] for s in f["slides"]]
    if f["product"] == "ums":
        r["url"] = f["source"]
releases.sort(key=lambda r: (r["date"], r["id"]), reverse=True)


def latest(product, lts=None):
    return next((r for r in releases if r["product"] == product and (lts is None or r["lts"] == lts)), None)


# Newest by date per product: IGEL OS "latest" is the newest regular (non-LTS) build, "osLts" the newest LTS build
LATEST = {"os": latest("os", False), "osLts": latest("os", True), "ums": latest("ums")}
for r in releases:
    r["latest"] = r is LATEST["os"] or r is LATEST["ums"]
    r["latestLts"] = r is LATEST["osLts"]


# ---------- support / lifecycle ----------
LIFECYCLE_URL = "https://kb.igel.com/en/igel-product-information/current/igel-product-lifecycle"
LIFECYCLE_CACHE = ROOT / "json" / "lifecycle.json"
LIFECYCLE_FIELDS = ("os12MinYears", "ltsYears", "ltsOverlapMonths", "umsMinYears", "os12Milestone",
                    "os11Eom", "ums6Eom", "os11Eol", "ums6Eol", "pageHash")
MAINTAINED_DAYS = 120
TODAY = datetime.now(timezone.utc).date()


def fetch_lifecycle():
    """Parse IGEL's lifecycle page every build; fall back to the committed cache if offline or the layout changed."""
    cached = json.loads(LIFECYCLE_CACHE.read_text(encoding="utf-8")) if LIFECYCLE_CACHE.exists() else None
    try:
        from urllib.request import Request, urlopen
        raw = urlopen(Request(LIFECYCLE_URL, headers={"User-Agent": "igel-knowledge (+" + REPO + ")"}), timeout=30).read().decode("utf-8", "replace")
        t = re.sub(r"<(script|style)[\s\S]*?</\1>", " ", raw)
        t = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", t)))

        def find(pat):
            m = re.search(pat, t, re.I)
            if not m:
                raise ValueError(f"pattern not found: {pat}")
            return m.group(1)

        def iso(s):
            for f in ("%B %d, %Y", "%B %Y"):
                try:
                    return datetime.strptime(s.strip(), f).date().isoformat()
                except ValueError:
                    pass
            raise ValueError(f"not a date: {s}")

        words = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6}
        num = lambda s: int(s) if s.isdigit() else words[s.lower()]
        eom_dates = re.findall(r"([A-Z][a-z]+ \d{1,2}, \d{4})", find(r"EOM - End of Maintenance (IGEL OS 11:.*?)Explanation of Terms"))
        lc = {
            "source": LIFECYCLE_URL,
            "os12MinYears": num(find(r"at minimum a full (\w+)-year product lifecycle for every stable software release version of IGEL OS 12")),
            "ltsYears": num(find(r"An LTS version has a (\w+)-year lifecycle")),
            "ltsOverlapMonths": num(find(r"at least (\w+) months? of (?:support )?overlap")),
            "umsMinYears": num(find(r"Universal Management Suite \(UMS\) IGEL guarantees at minimum a full (\w+)-year")),
            "os12Milestone": find(r"Next Lifecycle Milestone Update to be provided in ([A-Z][a-z]+ \d{4})"),
            "os11Eom": iso(eom_dates[0]),
            "ums6Eom": iso(eom_dates[1]),
            "os11Eol": iso(find(r"EOL - End of Life IGEL OS 12: IGEL OS 11: UMS 6: ICG 2: Next Lifecycle Update in [A-Z][a-z]+ \d{4} ([A-Z][a-z]+ \d{4})")),
        }
        lc["ums6Eol"] = lc["os11Eol"]  # same overview row ("April 2023")
        lc["pageHash"] = hashlib.sha256(t.encode()).hexdigest()[:16]
        changed = bool(cached and cached.get("pageHash") != lc["pageHash"])
        text = json.dumps(lc, indent=2) + "\n"
        if not cached or LIFECYCLE_CACHE.read_text(encoding="utf-8") != text:
            LIFECYCLE_CACHE.write_text(text, encoding="utf-8", newline="\n")
        return {**lc, "checked": TODAY.isoformat(), "stale": False}, changed
    except Exception as e:
        if not cached:
            raise
        print(f"WARN lifecycle fetch/parse failed, using cached json/lifecycle.json: {e}")
        return {**cached, "checked": None, "stale": True}, False


LC, LC_CHANGED = fetch_lifecycle()


def add_years(iso_date, years):
    y, m, d = map(int, iso_date.split("-"))
    return f"{y + years:04d}-{m:02d}-{min(d, 28) if m == 2 else d:02d}"


def line_of(r):
    return r["product"] + "-" + ".".join(str(int(p)) for p in r["version"].split(".")[:2])


lines = {}
for r in sorted(releases, key=lambda r: (r["date"], r["id"])):
    lid = line_of(r)
    L = lines.setdefault(lid, {"id": lid, "product": r["product"], "line": lid.split("-", 1)[1],
                               "first": r["date"], "last": r["date"], "builds": 0, "lts": False})
    L.update(last=r["date"], latestBuild=r["label"], latestId=r["id"], builds=L["builds"] + 1)
    if r["lts"]:
        L["lts"] = True
        L.setdefault("ltsStart", r["date"])

# Derived, not published by IGEL: current = line of the latest release, lts = line of the latest LTS,
# maintained = got a build in the last MAINTAINED_DAYS days, superseded = everything else
cur_line = {"os": line_of(LATEST["os"]), "ums": line_of(LATEST["ums"])}
lts_line = line_of(LATEST["osLts"]) if LATEST["osLts"] else None
for L in lines.values():
    age = (TODAY - datetime.fromisoformat(L["last"]).date()).days
    upgrade = LATEST[L["product"]]["label"]
    if L["id"] == cur_line[L["product"]]:
        L.update(status="current", note="Newest release line. Gets features and fixes.")
    elif L["id"] == lts_line:
        L.update(status="lts", eos=add_years(L["ltsStart"], LC["ltsYears"]), eosBasis="derived",
                 note=f"Long-term support: bug and security fixes only. Estimated end = first LTS build + {LC['ltsYears']} years (IGEL rule).")
    elif age <= MAINTAINED_DAYS:
        L.update(status="maintained", note=f"Still receiving builds (last {L['last']}). Plan the move to {upgrade}.")
    else:
        L.update(status="superseded", note=f"No builds for {age} days. IGEL ships fixes in newer lines: upgrade to {upgrade}.")

ratings = json.loads((SITE / "api" / "security-highlights.json").read_text(encoding="utf-8"))["ratings"]
exploited = set(load("exploited-cves.json")["cves"])
fixes_by_build = {}
documented_fixes = Counter()
for issue in issue_snapshot["issues"]:
    if issue["kind"] == "fixed":
        documented_fixes.update(set(issue["releases"]))
        for rid in issue["releases"]:
            if rid not in issue.get("archivedSources", {}):
                fixes_by_build.setdefault(rid, []).append(issue)
precautions = {f["id"] for f in featured if f.get("upgradeNotes")}
for r in releases:
    L = lines[line_of(r)]
    r["documentedFixCount"] = documented_fixes[r["id"]]
    # A selected highlight can quote just the first sentence of an indexed fix.
    fix_texts = [i["text"].replace("`", "") for i in fixes_by_build.get(r["id"], [])]
    for highlight in r["lesserHighlights"]:
        if any(text.startswith(highlight["text"]) for text in fix_texts):
            highlight["documentedFix"] = True
    r["support"] = {"line": L["line"], "status": L["status"]} | ({"eos": L["eos"]} if "eos" in L else {})
    scores = [ratings[c]["score"] for c in r["security"]["cves"] if c in ratings]
    r["security"]["severityCounts"] = {
        "critical": sum(s >= 9 for s in scores), "high": sum(7 <= s < 9 for s in scores),
        "belowHigh": sum(s < 7 for s in scores), "notIndexed": len(r["security"]["cves"]) - len(scores),
    }
    r["urgency"] = rate_release(r, L, ratings, fixes_by_build.get(r["id"], []), r["id"] in precautions, TODAY, exploited)

GENERATIONS = [
    {"product": "os", "name": "IGEL OS 12", "status": "supported", "end": None,
     "detail": f"≥{LC['os12MinYears']}-year lifecycle per stable release. Next lifecycle milestone update: {LC['os12Milestone']}."},
    {"product": "ums", "name": "UMS 12", "status": "supported", "end": None,
     "detail": f"≥{LC['umsMinYears']}-year lifecycle per stable release. Manages IGEL OS 11 and IGEL OS 12."},
    {"product": "os", "name": "IGEL OS 11", "eol": LC["os11Eol"], "end": LC["os11Eom"],
     "detail": "Updates (maintenance) only with active IGEL maintenance or an IGEL OS 11 subscription."},
    {"product": "ums", "name": "UMS 6", "eol": LC["ums6Eol"], "end": LC["ums6Eom"],
     "detail": "Bug-fix maintenance only; UMS 12 replaces it."},
]
for g in GENERATIONS:
    if g["end"]:
        g["status"] = "ended" if g["end"] < TODAY.isoformat() else "ending"

SUPPORT = {"asOf": TODAY.isoformat(), "policy": LC, "maintainedDays": MAINTAINED_DAYS, "generations": GENERATIONS,
           "lines": sorted(lines.values(), key=lambda L: (L["product"], [int(p) for p in L["line"].split(".")]), reverse=True)}


# Keep the previous timestamp when nothing but the timestamp would change
generated = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
prev_rel, prev_feat = SITE / "api" / "releases.json", SITE / "api" / "featured.json"
if prev_rel.exists() and prev_feat.exists():
    old = json.loads(prev_rel.read_text(encoding="utf-8"))
    if (old.get("releases") == releases and old.get("version") == VERSION and old.get("base") == BASE
            and json.loads(prev_feat.read_text(encoding="utf-8")) == featured):
        generated = old["generated"]
gen_dt = datetime.strptime(generated, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)

(SITE / "api").mkdir(parents=True, exist_ok=True)


# Date-only fields refresh on every build; a file whose only change is one of these is not a material change
VOLATILE = re.compile(r'"(asOf|checked|stale)": ?(null|true|false|"[^"]*")')
material = []


def write(path, text):
    p = SITE / path
    old = p.read_text(encoding="utf-8") if p.exists() else None
    if old != text:
        p.write_text(text, encoding="utf-8", newline="\n")
        if old is None or VOLATILE.sub("", old) != VOLATILE.sub("", text):
            material.append(path)


def dump(path, obj):
    write(path, json.dumps(obj, ensure_ascii=False, indent=2) + "\n")


meta = {"generated": generated, "version": VERSION, "base": BASE}
dump("api/releases.json", {**meta, "count": len(releases), "releases": releases})
dump("api/os.json", [r for r in releases if r["product"] == "os"])
dump("api/ums.json", [r for r in releases if r["product"] == "ums"])
dump("api/latest.json", {**meta, **LATEST})
dump("api/featured.json", featured)
dump("api/support.json", {**meta, **SUPPORT})


def summary(r):
    if r.get("highlights"):
        return "Highlights: " + "; ".join(r["highlights"])
    return f"{r['name']} released {r['date']}."


def page(r):
    return f"{BASE}release.html?id={r['id']}"


def pubdate(d):
    return datetime.strptime(d, "%Y-%m-%d").replace(tzinfo=timezone.utc)


items = [f"""  <item>
    <title>{html.escape(r['name'])}</title>
    <link>{page(r)}</link>
    <guid isPermaLink="false">{r['id']}</guid>
    <category>{'IGEL OS' if r['product'] == 'os' else 'IGEL UMS'}</category>
    <pubDate>{format_datetime(pubdate(r['date']))}</pubDate>
    <description>{html.escape(summary(r))}</description>
  </item>""" for r in releases]
write("feed.xml", f"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>IGEL Knowledge: IGEL OS 12 &amp; UMS 12</title>
  <link>{BASE}</link>
  <atom:link href="{BASE}feed.xml" rel="self" type="application/rss+xml"/>
  <description>New IGEL OS 12 and UMS 12 releases with feature highlights.</description>
  <generator>IGEL Knowledge {VERSION}</generator>
  <lastBuildDate>{format_datetime(gen_dt)}</lastBuildDate>
{chr(10).join(items)}
</channel>
</rss>
""")

dump("feed.json", {
    "version": "https://jsonfeed.org/version/1.1",
    "title": "IGEL Knowledge: IGEL OS 12 & UMS 12",
    "home_page_url": BASE, "feed_url": BASE + "feed.json",
    "items": [{"id": r["id"], "title": r["name"], "url": page(r),
               "external_url": r["url"], "content_text": summary(r),
               "date_published": r["date"] + "T00:00:00Z",
               "tags": [r["product"], r["kind"]] + (["lts"] if r["lts"] else [])} for r in releases]})

announced = {}
for notice in json.loads((SITE / "api" / "advisories.json").read_text(encoding="utf-8")):
    for target in notice["targets"]:
        if target["announced"] and target["build"] not in by_id:
            item = announced.setdefault(target["build"], {"track": target["track"], "label": target["label"], "notices": {}})
            item["notices"][notice["id"]] = notice["url"]

write("data.js", "window.IGEL=" + json.dumps(
    {**meta, "releases": releases, "cloudReleases": cloud_releases, "featured": featured, "announcedFixes": list(announced.values()),
     "latest": {k: v["id"] if v else None for k, v in LATEST.items()}, "support": SUPPORT}, ensure_ascii=False) + ";\n")

# Stamp the version into every page footer so it also shows without JavaScript
stamp = f'<a class="ver" href="{REPO}/blob/main/CHANGELOG.md" target="_blank" rel="noopener">IGEL Knowledge v{VERSION}</a>'
repo_link = f'<a class="repo-source" href="{REPO}" target="_blank" rel="noopener">{REPO}</a>'
for p in SITE.glob("*.html"):
    text = p.read_text(encoding="utf-8")
    new = re.sub(r'(IGEL Knowledge )?<a class="ver"[^>]*>[^<]*</a>', stamp, text)
    new = new.replace(f'<a href="{REPO}">source</a>', repo_link)
    new = re.sub(r'<a class="repo-source"[^>]*>[^<]*</a>', repo_link, new)
    if repo_link not in new:
        new = new.replace(stamp, stamp + " · " + repo_link)
    if new != text:
        p.write_text(new, encoding="utf-8", newline="\n")
        material.append(p.name)

# Link previews (Open Graph / Twitter card) built from each page's own <title> and description, so they follow BASE
def social(page, text):
    esc = lambda s: s.replace('"', "&quot;")
    title = re.search(r"<title>(.*?)</title>", text, re.S).group(1).strip()
    m = re.search(r'<meta name="description" content="([^"]*)"', text)
    desc = m.group(1) if m else "What's new in IGEL OS 12 and IGEL UMS 12: release pages, timeline, support status and a JSON API."
    url = BASE if page == "index.html" else BASE + page
    tags = [("property", "og:type", "website"), ("property", "og:site_name", "IGEL Knowledge"),
            ("property", "og:title", title), ("property", "og:description", desc), ("property", "og:url", url),
            ("property", "og:image", BASE + "og.png"), ("property", "og:image:width", "1200"),
            ("property", "og:image:height", "630"), ("property", "og:image:alt", "IGEL Knowledge: issue search and release notes for OS, UMS and Cloud Gateway"),
            ("name", "twitter:card", "summary_large_image"), ("name", "twitter:title", title),
            ("name", "twitter:description", desc), ("name", "twitter:image", BASE + "og.png")]
    return "<!-- social -->\n" + "\n".join(f'<meta {a}="{k}" content="{esc(v)}">' for a, k, v in tags) + "\n<!-- /social -->"

for p in SITE.glob("*.html"):
    if p.name == "404.html":
        continue
    text = p.read_text(encoding="utf-8")
    block = social(p.name, text)
    if "<!-- social -->" in text:
        new = re.sub(r"<!-- social -->.*?<!-- /social -->", lambda _: block, text, flags=re.S)
    else:
        new = re.sub(r'(<link rel="icon"[^>]*>)', lambda m: block + "\n" + m.group(1), text, count=1)
    if new != text:
        p.write_text(new, encoding="utf-8", newline="\n")
        material.append(p.name)

# Cache busting: every local script and stylesheet link carries a hash of the file it points to,
# so a browser that kept an older copy fetches the new one after each deploy.
def stamp_assets(text):
    def repl(m):
        f = SITE / m.group(2)
        if not f.is_file():
            return m.group(0)
        h = hashlib.sha256(f.read_bytes()).hexdigest()[:10]
        return f'{m.group(1)}="{m.group(2)}?v={h}"'
    return re.sub(r'\b(src|href)="([\w.-]+\.(?:js|css))(?:\?v=[0-9a-f]+)?"', repl, text)

for p in SITE.glob("*.html"):
    text = p.read_text(encoding="utf-8")
    new = stamp_assets(text)
    if new != text:
        p.write_text(new, encoding="utf-8", newline="\n")
        material.append(p.name)

if os.environ.get("GITHUB_OUTPUT"):
    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as out:
        out.write(f"material={'true' if material else 'false'}\n")
        out.write(f"lifecycle_changed={'true' if LC_CHANGED else 'false'}\n")
        out.write(f"lifecycle_stale={'true' if LC.get('stale') else 'false'}\n")
        out.write(f"lifecycle_hash={LC['pageHash']}\n")

print(f"IGEL Knowledge {VERSION}: {len(releases)} releases ({len(featured)} featured), {len(lines)} support lines, base {BASE}")
print(f"lifecycle: hash {LC['pageHash']}" + (" (changed)" if LC_CHANGED else "") + (" (STALE cache)" if LC.get("stale") else ""))
print("material changes: " + (", ".join(material) if material else "none"))
