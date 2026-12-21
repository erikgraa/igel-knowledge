"""Refresh small, sourced OS/UMS release highlights from IGEL's exact build notes."""
import html
import json
import re
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from urllib.error import URLError
from urllib.parse import urljoin

from curate_slides import APPS, ROOT, get, load_json
from deck import load_featured
from issues import Article
from release_ids import os_release
from update_data import UMS_PAGE

CACHE = ROOT / "json" / "lesser-highlights.json"
SECTIONS = {"new features": "feature", "resolved issues": "fix", "fixed bugs": "fix",
            "security fixes": "security", "security fix": "security"}
LABEL = {"feature": "New features", "fix": "Resolved issues", "security": "Security fixes"}
KEY = re.compile(r"`([a-z][\w%-]*(?:\.[\w%-]+){2,})`")
NOTABLE = re.compile(r"\b(citrix|avd|zoom|teams|hardware|wi-fi|touchscreen|dock|display|printer)\b", re.I)


def markdown_entries(notes):
    """Each change is the lead bullet, not a setup instruction or table nested inside it."""
    kind = area = lead = key = None
    depth = area_depth = -1
    first = True
    for line in [*notes.expandtabs(4).splitlines(), "#"]:
        heading = re.match(r"^(#{1,2})(?:\s+(.*)|$)", line)
        bullet = re.match(r"^(\s*)[-*]\s+(.+)", line)
        indent = len(bullet[1]) if bullet else -1
        if heading or (bullet and indent <= depth):
            if lead:
                yield kind, area or LABEL[kind], lead, key
            lead = key = None
        if heading:
            if heading[1] == "#" and not first:
                break  # never cross into an older changelog
            first = False
            kind = SECTIONS.get((heading[2] or "").lower().strip()) if heading[1] == "##" else None
            depth = area_depth = -1
            area = None
        elif kind and bullet and not lead:
            if indent <= area_depth:
                area = None
            if category := re.fullmatch(r"\*\*(.+?)\*\*:?", bullet[2].strip()):
                area, area_depth = category[1], indent
            else:
                lead, depth = bullet[2].strip(), indent
        elif lead and not bullet and line.strip() and not line.strip().startswith(("|", "```")) and not key:
            # Unindented prose belongs to the lead; structured examples do not.
            if not line.startswith(" "):
                lead += " " + line.strip()
        if lead and not key and (m := KEY.search(line)):
            key = m[1]


def article_entries(page, version, title, kind):
    article = Article()
    article.feed(page)
    if not article.blocks or not re.fullmatch(rf"{title} (?:IGEL )?UMS {re.escape(version)}",
                                               article.blocks[0][1], re.I):
        raise ValueError(f"wrong {title} article for {version}")
    area = LABEL[kind]
    for tag, text in article.blocks[1:]:
        if re.match(r"^Including (?:changes|features) from\b", text, re.I):
            break
        if m := re.match(r"^(?:Release|Version)\s+(\d+\.\d+\.\d+)\b", text, re.I):
            if m[1] != version:
                break
            continue
        if tag == "li" or (tag == "p" and re.match(r"^(?:added|changed|fixed|resolved|updated|removed)\b", text, re.I)):
            yield kind, area, text, None
        elif tag.startswith("h") or (tag == "p" and len(text) < 70 and not text.endswith(".")):
            area = text


def readme_entries(notes, version):
    parts = re.split(r"(?im)^Version[ \t]+([\d.]+)[ \t]*$", notes.replace("\r", ""), maxsplit=2)
    if len(parts) < 3 or parts[1] != version:
        raise ValueError(f"wrong Readme for {version}")
    body = re.split(r"(?im)^\s*Including (?:changes|features) from\b", parts[2], maxsplit=1)[0]
    sections = re.split(r"(?m)^={5,}[ \t]*\n([^\n=]+)\n={5,}[ \t]*$", body)
    for title, content in zip(sections[1::2], sections[2::2]):
        if kind := SECTIONS.get(title.strip().rstrip(":").lower()):
            area = LABEL[kind]
            for block in re.split(r"(?m)^(?=- |\[[^\]\n]+\][ \t]*$)", content):
                block = block.strip()
                if block.startswith("[") and block.endswith("]"):
                    area = block[1:-1]
                elif block.startswith("- "):
                    yield kind, area, " ".join(block[2:].split()), None


def select(entries, slides=()):
    def words(s):
        return set(re.findall(r"[\w%-]{4,}", s.lower())) - {
            "added", "with", "that", "from", "igel", "support", "device", "devices", "version"}
    curated = [words(s["title"] + " " + s["what"]) for s in slides]
    ranked = []
    for kind, area, text, key, source in entries:
        text = " ".join(text.replace("`", "").split())
        if (len(text) < 12 or text.endswith(":") or text.startswith(("|", "http"))
                or re.match(r"^(?:note:|workaround:|to enable\b|affected parameters?:)", text, re.I)):
            continue
        if len(text) > 340:
            # Quote complete sentences only; avoid severing conditions or registry values.
            first = re.split(r"(?<=[.!?])\s+", text, maxsplit=1)[0]
            if len(first) > 340:
                continue
            text = first
        if key and key not in text:
            text += f" ({key})"
        tokens = words(text)
        overlap = max((len(tokens & slide) / max(1, min(len(tokens), len(slide))) for slide in curated), default=0)
        score = {"feature": 30, "fix": 16, "security": 8}[kind]
        score += 6 * bool(key or re.search(r"parameter|registry|template key", text, re.I))
        score += 5 * bool(NOTABLE.search(area + " " + text))
        score -= 9 * bool(re.match(r"^(?:updat|upgrad)ed\b", text, re.I))
        score -= 28 * (overlap >= .38)
        ranked.append((score, {"text": text, "area": area, "source": source}))
    result = []
    while ranked and len(result) < 5:
        _, best = max(ranked, key=lambda pair: pair[0] - 3 * sum(h["area"] == pair[1]["area"] for h in result))
        result.append(best)
        ranked = [p for p in ranked if p[1]["text"].casefold() != best["text"].casefold()]
    return result


@lru_cache(maxsize=None)
def os_notes(version, source):
    if source != f"https://app.igel.com/api/application/base_system/{version}/app.json":
        raise ValueError(f"unexpected App Portal URL for {version}")
    data = json.loads(get(source))
    if data["version"] != version or data["name"] != "base_system":
        raise ValueError(f"unexpected manifest for {version}")
    notes = data["changelog"]["en"]
    baseline = re.match(r"^# Changes since:\s*12\.(\d+)\.(\d+)(?: LTS)?(?: (?:PR |BUILD )(\d+)|\+(\d+))?\s*$", notes, re.M | re.I)
    prior = None
    if baseline:
        revision = baseline[3] or baseline[4]
        prior = f"12.{int(baseline[1])}.{int(baseline[2])}" + ("+" + revision if revision else "")
    packages = {(p["package"], p["architecture"]): p["version"] for p in data.get("used_debian_packages", [])}
    return list(markdown_entries(notes)), prior, packages


def os_highlights(version, apps, builds, slides):
    source = apps[version]
    entries, prior, packages = os_notes(version, source)
    earlier = builds[:builds.index(version)]
    if prior in earlier:
        # Some "Changes since" sections repeat earlier PR bullets verbatim, and
        # feature releases can include patch notes from the entire previous line.
        lines = {v.rsplit(".", 1)[0] for v in (version, prior)}
        carried = {e[2].casefold() for v in earlier[earlier.index(prior):]
                   if v in apps and v.rsplit(".", 1)[0] in lines
                   for e in os_notes(v, apps[v])[0]}
        entries = [e for e in entries if e[2].casefold() not in carried]
    if items := select(((*e, source) for e in entries), slides):
        return items
    # When there is no documented change bullet, report changed bundled versions
    # only against IGEL's named comparison build, without implying a fix.
    if prior in earlier and prior in apps:
        previous = os_notes(prior, apps[prior])[2]
        if previous:
            return [{"text": f"Bundled {name}: {value}.", "area": "Bundled component", "source": source}
                    for (name, arch), value in packages.items() if previous.get((name, arch)) != value][:5]
    return []


def ums_highlights(version, slides):
    slug = version.replace(".", "-")
    url = UMS_PAGE.format(slug)
    page = get(url)
    links = {urljoin(url, html.unescape(h)) for h in re.findall(r'href="([^"]+)"', page)}
    entries = []
    for path, title, kind in [("new-features", "New Features", "feature"), ("resolved-issues", "Resolved Issues", "fix")]:
        for prefix in ("igel-ums-", "ums-"):
            source = url.rsplit("/", 1)[0] + "/" + path + "-" + prefix + slug
            if source in links:
                entries.extend((*e, source) for e in article_entries(get(source), version, title, kind))
                break
    if not entries:
        for source in sorted(links):
            if re.match(r"https://kb\.igel\.com/__attachments/[^?]+\.txt(?:\?|$)", source, re.I):
                entries.extend((*e, url) for e in readme_entries(get(source), version))
                break
    return select(entries, slides)


def main():
    apps = {a["version"]: a["package"]["app"] for a in json.loads(get(APPS)) if a.get("name") == "base_system"}
    decks = {f["id"]: f["slides"] for f in load_featured()}
    targets = [(os_release(r)["id"], r["v"]) for r in load_json(ROOT / "json" / "os-dates.json")]
    builds = [version for _, version in targets]
    targets += [("ums-" + r["v"], r["v"]) for r in load_json(ROOT / "json" / "ums-dates.json")]
    cache = load_json(CACHE) if CACHE.exists() else {}

    def refresh(target):
        rid, version = target
        slides = decks.get(rid, ())
        try:
            items = os_highlights(version, apps, builds, slides) if rid.startswith("os-") else ums_highlights(version, slides)
            if items:
                return rid, items
            raise ValueError("no version-specific changes found")
        except (KeyError, URLError, TimeoutError, ValueError) as error:
            print(f"warning: {rid}: {error}; retaining any cached highlights")
            return rid, cache.get(rid, [])

    with ThreadPoolExecutor(max_workers=5) as pool:
        result = dict(pool.map(refresh, targets))
    temp = CACHE.with_suffix(".tmp")
    temp.write_text(json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
    temp.replace(CACHE)
    missing = [rid for rid, rows in result.items() if not rows]
    print(f"{len(result)-len(missing)}/{len(result)} releases have sourced highlights")
    if missing:
        print("No source-backed highlights:", ", ".join(missing))


if __name__ == "__main__":
    main()
