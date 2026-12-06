"""Refresh the static issue index from version-specific IGEL documentation."""
import hashlib
import html
import json
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit
from urllib.error import HTTPError

from curate_slides import APPS, RELEASES, ROOT, get, load_json
from release_ids import os_release
from update_data import UMS_PAGE

INDEX = ROOT / "site" / "api" / "issues.json"
ICG_BASE = "https://kb.igel.com/en/igel-cloud-gateway/current/"
DUALBOOT_BASE = "https://kb.igel.com/igel-business-continuity-disaster-recovery/current/"
APP_PRODUCTS = {"imh": "IGEL Managed Hypervisor", "imc": "IGEL Managed Containers"}
ENRICHMENT = 3
SECTIONS = {"known issues": "known", "resolved issues": "fixed", "fixed bugs": "fixed",
            "known limitations": "limitation", "limitations": "limitation",
            "known issues and important information": "known",
            "security fix": "security", "security fixes": "security"}
CHILD_SECTIONS = {"known-issues": "known", "resolved-issues": "fixed", "known-limitations": "limitation",
                  "limitations": "limitation"}
LIMITATION = re.compile(r"\blimitations?\b|\b(?:not (?:yet )?supported|does not support|only supports?|unsupported)\b", re.I)

SECURITY_EVIDENCE = re.compile(r"\b(?:CVE-\d{4}-\d{4,}|ISN-\d{4}-\d+|security (?:issues?|fix(?:es)?|updates?|patch(?:es)?)|vulnerabilit(?:y|ies))\b", re.I)
# Only a completed maintenance statement, not "after updating Linux ... the device fails".
PACKAGE_UPDATE = re.compile(
    r"^(?:updated|upgraded|patched)\s+(?:the\s+)?[\w.+:-]+(?:\s+(?:kernel|package|library))?"
    r"(?:\s+(?:from|to)\s+(?:version\s+)?[\w.+:~-]+){0,2}"
    r"\s+(?:to\s+(?:address|fix|resolve|mitigate)|for)\s+"
    r"(?:known\s+)?(?:security\s+(?:issues?|vulnerabilit(?:y|ies)|fixes)|vulnerabilit(?:y|ies)|CVE-\d{4}-\d{4,}|CVEs?)"
    r"(?:[\s,:;()/-]*(?:CVE-\d{4}-\d{4,}|and))*[.)\s]*$", re.I)


def os_entries(notes):
    kind, area, entry = None, "", []
    depth = area_depth = -1
    for line in [*notes.expandtabs(4).splitlines(), "#"]:
        heading = re.match(r"^(#{1,2})(?:\s+(.*)|$)", line)
        bullet = re.match(r"^(\s*)[-*]\s+(.+)", line)
        category = bullet and re.fullmatch(r"\*\*(.+?)\*\*:?", bullet[2].strip())
        indent = len(bullet[1]) if bullet else -1
        if heading or category or (bullet and (indent <= depth or not entry)):
            if entry:
                yield kind, area, " ".join(entry)
            entry = []
        if heading:
            kind = SECTIONS.get((heading[2] or "").strip().lower()) if heading[1] == "##" else None
            area, area_depth = "", -1
        elif kind and category:
            area, area_depth = category[1], indent
        elif kind and bullet:
            if indent <= area_depth:
                area, area_depth = "", -1
            if not entry:
                depth = indent
            entry.append(bullet[2].strip())
        elif kind and entry and line.strip():
            entry.append(line.strip())


class Article(HTMLParser):
    """Read text blocks in the article body, not navigation, scripts or examples."""
    def __init__(self):
        super().__init__()
        self.article = self.section = False
        self.block = self.skip = None
        self.nested_items = 0
        self.blocks = []

    def handle_starttag(self, tag, attrs):
        if self.skip:
            return
        if tag == "article":
            self.article = True
        elif self.article and tag == "section":
            self.section = True
        elif self.article and tag in ("script", "style", "pre", "i18n-message"):
            self.skip = tag
        elif self.article and (tag == "h1" or self.section and tag in ("h2", "h3", "h4", "p", "li")):
            if not self.block:
                self.block, self.parts = tag, []
            elif self.block == "li" and tag == "li":
                self.nested_items += 1
                self.parts.append(" ")
            elif tag == "p":
                self.parts.append(" ")
        elif self.block and tag in ("br", "p"):
            self.parts.append(" ")

    def handle_data(self, data):
        if self.block and not self.skip:
            self.parts.append(data)

    def handle_endtag(self, tag):
        if self.skip:
            if tag == self.skip:
                self.skip = None
        elif tag == self.block:
            if tag == "li" and self.nested_items:
                self.nested_items -= 1
                return
            if text := " ".join("".join(self.parts).split()):
                self.blocks.append((tag, text))
            self.block = None
        elif tag == "article":
            self.section = self.article = False


def article_entries(page, version, kind, product="ums"):
    parser = Article()
    parser.feed(page)
    title = {"known": "Known Issues", "fixed": "Resolved Issues", "limitation": "(?:Known )?Limitations"}[kind]
    prefix = r"(?:IGEL )?UMS " if product == "ums" else r"(?:(?:IGEL )?ICG )?"
    if not parser.blocks or not re.fullmatch(rf"{title} {prefix}{re.escape(version)}",
                                              parser.blocks[0][1], re.I):
        raise ValueError(f"expected {title} for {product.upper()} {version}")
    area, paragraph = "", []
    previous_tag, detail = None, False
    for tag, text in [*parser.blocks[1:], ("h2", "")]:
        if kind == "limitation" and tag == "p":
            if text.startswith('Check also the "Feature Matrix:'):
                continue
            if text.startswith("UMS ") and not text.endswith((".", ":", "!")):
                tag = "h2"
        if tag.startswith("h"):
            if kind == "known" and tag in ("h3", "h4") and text.lower() in {
                    "symptom", "environment", "problem", "solution", "workaround"}:
                detail = True
                if text.lower() != "symptom":
                    paragraph.append(text + ":")
                continue
            if paragraph:
                yield kind, area, " ".join(paragraph)
            paragraph, detail = [], False
            if m := re.fullmatch(r"(?:Release|Version) ([\d.]+)", text, re.I):
                if m[1] != version:
                    break
                area = ""
            else:
                area = text
        elif kind == "fixed":
            if (product == "icg" and tag == "li") or re.match(r"^(?:fixed|resolved|corrected)\b", text, re.I):
                yield ("security" if SECTIONS.get(area.lower()) == "security" else kind), area, text
            elif tag == "p" and len(text) < 80:
                area = text
        else:
            if tag == previous_tag == "li" and not detail and paragraph:
                yield kind, area, " ".join(paragraph)
                paragraph = []
            if tag == "p":
                detail = True
            paragraph.append(text)
        previous_tag = tag


def documents(release, apps):
    version = release["version"]
    if release["product"] == "os":
        url = apps[release["id"]]
        notes = json.loads(get(url))["changelog"]["en"]
        if not notes.strip():
            raise ValueError(f"empty changelog: {url}")
        return [(url, list(os_entries(notes)))]
    slug = version.replace(".", "-")
    release_url = UMS_PAGE.format(slug)
    page = get(release_url)
    sections = {}
    for href in re.findall(r'href="([^"]+)"', page):
        url = urljoin(release_url, html.unescape(href))
        match = re.fullmatch(rf"/en/universal-management-suite/current/({'|'.join(CHILD_SECTIONS)})-(?:igel-)?ums-{slug}",
                             urlsplit(url).path)
        if match and urlsplit(url).netloc == "kb.igel.com":
            sections[CHILD_SECTIONS[match[1]]] = url
    docs = [(url, list(article_entries(get(url), version, kind))) for kind, url in sections.items()]
    if attachment := re.search(r'href="([^"]+?\.txt[^"]*)"', page, re.I):
        url = urljoin(release_url, html.unescape(attachment[1]))
        if urlsplit(url).hostname == "kb.igel.com":
            notes = get(url)
            if not sections or re.search(rf"(?im)^Version\s+{re.escape(version)}\s*$", notes.split("Including changes from")[0]):
                docs.append((release_url, [e for e in readme_entries(notes, version) if e[0] not in sections
                                           and (not sections or e[0] in ("known", "limitation"))]))
    if not docs:
        raise ValueError(f"no version-specific issue articles: {release_url}")
    return docs


def icg_document(slug):
    version = slug.removeprefix("notes-for-release-").removeprefix("icg-").replace("-", ".")
    url = ICG_BASE + slug
    page = get(url)
    article = Article()
    article.feed(page)
    if not article.blocks or not re.fullmatch(rf"Notes for Release (?:ICG )?{re.escape(version)}", article.blocks[0][1], re.I):
        raise ValueError(f"unexpected ICG release page: {url}")
    release = dict(id="icg-" + version, product="icg", version=version, name="IGEL Cloud Gateway " + version, url=url)
    blocks = [v for _, v in article.blocks]
    if "Release Date:" in blocks:
        d = blocks[blocks.index("Release Date:") + 1]
        release["date"] = datetime.strptime(d, "%d.%m.%Y" if "." in d else "%Y-%m-%d").date().isoformat()
    sections = {}
    for href in re.findall(r'href="([^"]+)"', page):
        target = urljoin(url, html.unescape(href))
        match = re.fullmatch(re.escape(ICG_BASE) + rf"({'|'.join(CHILD_SECTIONS)})-(?:icg-)?{version.replace('.', '-')}", target)
        if match:
            sections[CHILD_SECTIONS[match[1]]] = target
    docs = [(target, list(article_entries(get(target), version, kind, "icg"))) for kind, target in sections.items()]
    if attachment := re.search(r'href="([^"]+?\.txt[^"]*)"', page, re.I):
        target = urljoin(url, html.unescape(attachment[1]))
        if urlsplit(target).hostname != "kb.igel.com":
            raise ValueError(f"unexpected ICG Readme host: {url}")
        docs.append((url, [row for row in readme_entries(get(target), version) if row[0] not in sections]))
    return release, docs


def app_product_document(name, version, app_url):
    """IMH/IMC ship as IGEL Apps; their changelog uses the same ## heading style as the OS base system."""
    data = json.loads(get(app_url))
    notes = (data.get("changelog") or {}).get("en", "") or ""
    release = dict(id=f"{name}-{version}", product=name, version=version,
                   name=f"{APP_PRODUCTS[name]} {version}", url=f"https://app.igel.com/app/{name}")
    if build_date := data.get("build_date"):
        release["date"] = datetime.fromtimestamp(build_date, tz=timezone.utc).date().isoformat()
    docs = [(app_url, list(os_entries(notes)))] if notes.strip() else []
    return release, docs


def dualboot_releases():
    index_url = DUALBOOT_BASE + "igel-os-dual-boot-release-notes"
    slugs = list(dict.fromkeys(re.findall(
        r'href="(/igel-business-continuity-disaster-recovery/current/igel-os-dual-boot-[\d-]+-release-notes)"',
        get(index_url))))
    if not slugs:
        raise ValueError("no Dual Boot release links found")
    return [urljoin(index_url, slug) for slug in slugs]


def dualboot_document(url):
    """Narrative release notes, not a Known/Resolved Issues list: index the release, not per-issue text."""
    article = Article()
    article.feed(get(url))
    if not article.blocks:
        raise ValueError(f"unexpected Dual Boot release page: {url}")
    title = article.blocks[0][1]
    match = re.fullmatch(r"IGEL OS Dual Boot ([\d.]+) Release Notes", title, re.I)
    if not match:
        raise ValueError(f"unexpected Dual Boot title: {title}")
    version = match[1]
    release = dict(id=f"dualboot-{version}", product="dualboot", version=version,
                   name=f"IGEL OS Dual Boot {version}", url=url)
    text = "\n".join(s for _, s in article.blocks)
    if dm := re.search(r"Release date:\s*(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\s+(\d{4})", text, re.I):
        release["date"] = datetime.strptime(f"{dm[1]} {dm[2]} {dm[3]}", "%d %B %Y").date().isoformat()
    return release, []


def readme_entries(notes, version):
    versions = re.split(r"(?im)^Version\s+([\d.]+)\s*$", notes, maxsplit=2)
    if len(versions) < 3 or versions[1] != version:
        raise ValueError(f"Readme does not start with version {version}")
    current = re.split(r"(?im)^Including changes from\b", versions[2])[0]
    parts = re.split(r"(?m)^={5,}[ \t]*\r?\n([^\n=]+)\n={5,}[^\n]*", current)
    for heading, body in zip(parts[1::2], parts[2::2]):
        kind = SECTIONS.get(heading.strip().rstrip(":").lower())
        if not kind:
            continue
        area = ""
        for block in re.split(r"(?m)^(?=- |\[[^\]\n]+\]\s*$)", body):
            lines = [line for line in block.strip().splitlines() if not re.fullmatch(r"=+", line.strip())]
            if lines and lines[0].startswith("[") and lines[0].endswith("]"):
                area, lines = lines[0][1:-1], lines[1:]
            if lines:
                text = " ".join(lines).removeprefix("- ").strip()
                if text and (kind in ("known", "limitation", "security") or re.match(r"(fixed|resolved|corrected)\b", text, re.I)):
                    yield kind, area, text


ALIASES = {"Wi-Fi": "wireless WLAN", "WiFi": "wireless WLAN", "SSO": "single sign-on",
           "IdP": "identity provider", "LDAP": "directory authentication",
           "ICG": "IGEL Cloud Gateway", "RDP": "remote desktop", "DNS": "domain name system",
           "HID": "human interface device", "TPM": "trusted platform module",
           "Bluetooth": "wireless pairing", "display": "screen monitor"}


REMEDY = re.compile(r"(?:^|(?<=[.!?])\s+)(?P<label>(?:(?:possible|the)\s+)?(?:workaround|mitigation|solution|fix)(?: here is)?)\s*:\s*", re.I)


def enrich(area, text):
    hay = area + " " + text
    marker = REMEDY.search(text)
    symptoms = text[:marker.start()].strip() if marker else text
    # A standalone fragment is not evidence of a symptom/remedy pair.
    if not symptoms:
        return None
    statement = symptoms
    # Extract, don't complete or paraphrase vendor advice (especially commands).
    headline = re.split(r"(?<=[.!?])\s+|\s+\|\s+", statement, maxsplit=1)[0]
    if len(headline) > 180:
        headline = headline[:177].rsplit(" ", 1)[0] + "..."
    return {"terms": sorted({value for word, value in ALIASES.items()
                             if re.search(rf"\b{re.escape(word)}\b", hay, re.I)}),
            "headline": headline,
            "symptoms": symptoms,
            **({"remedy": {"label": marker["label"], "text": text[marker.end():]}}
               if marker and text[marker.end():] else {}),
            "identifiers": sorted(set(re.findall(r"\b(?:CVE-\d{4}-\d{4,}|0x[\da-fA-F]+)\b", text))),
            "hasWorkaround": bool(marker and "workaround" in marker["label"].lower())}


def assemble(releases, fetched, old, *, observed=None):
    today = observed or datetime.now(timezone.utc).date().isoformat()
    cached = {r["id"]: r for r in old["issues"]} if old.get("enrichmentVersion") == ENRICHMENT else {}
    sources, records, observations = {}, {}, {}
    for release, docs in zip(releases, fetched):
        rid, product = release["id"], release["product"]
        for url, entries in docs:
            for kind, area, text in entries:
                text = " ".join(text.split())
                if kind == "known" and product == "os" and PACKAGE_UPDATE.fullmatch(text):
                    # A package update alone doesn't document a known product problem.
                    continue
                security = kind == "security" or (kind == "fixed" and SECURITY_EVIDENCE.search(text))
                if kind == "security":
                    kind = "fixed"
                identity = json.dumps([product, kind, area, text], ensure_ascii=False)
                key = hashlib.sha256(identity.encode()).hexdigest()[:24]
                if key not in records:
                    records[key] = dict(id=key, product=product, kind=kind, area=area, text=text,
                                        releases=[])
                    if kind in ("known", "limitation"):
                        extra = cached[key].get("enrichment") if key in cached else enrich(area, text)
                        if extra:
                            records[key]["enrichment"] = extra
                if security:
                    records[key]["securityFix"] = True
                if rid not in records[key]["releases"]:
                    records[key]["releases"].append(rid)
                sources.setdefault(rid, {})[kind] = url
                observations.setdefault((rid, kind), set()).add(key)
    if not records:
        raise ValueError("no current issue observations; keeping the previous snapshot")
    if not old and not {"known", "fixed"}.issubset(r["kind"] for r in records.values()):
        raise ValueError("incomplete known/fixed issue snapshot")
    # Retain observations, not just releases: an edited article may drop a single
    # paragraph while continuing to document other issues at the same URL.
    for prior in old.get("issues", []):
        key, kind = prior["id"], prior["kind"]
        row = records.get(key)
        for rid in prior["releases"]:
            if row and rid in row["releases"]:
                continue
            if row is None:
                row = records[key] = {k: v for k, v in prior.items() if k not in ("releases", "archivedSources")}
                row["releases"] = []
                if kind == "known" and key not in cached:
                    row.pop("enrichment", None)
                    if extra := enrich(row["area"], row["text"]):
                        row["enrichment"] = extra
            url = prior.get("archivedSources", {}).get(rid) or old["sources"][rid][kind]
            row["releases"].append(rid)
            row.setdefault("archivedSources", {})[rid] = url
            sources.setdefault(rid, {}).setdefault(kind, url)
    prior_rows = {i["id"]: i for i in old.get("issues", [])}
    for key, row in records.items():
        row["firstSeen"] = prior_rows.get(key, {}).get("firstSeen", today)
        if row["kind"] == "known" and LIMITATION.search(row["area"] + " " + row["text"]):
            row["limitation"] = True
    history = {rid: dict(kinds) for rid, kinds in old.get("noteHistory", {}).items()}
    for (rid, kind), keys in observations.items():
        digest = hashlib.sha256("\n".join(sorted(keys)).encode()).hexdigest()
        previous = history.setdefault(rid, {}).get(kind, {})
        stamp = {**previous, "hash": digest}
        if previous and previous["hash"] != digest:
            stamp["updated"] = today
        history[rid][kind] = stamp
    return dict(enrichmentVersion=ENRICHMENT, sources=sources, noteHistory=history, issues=list(records.values()))


def fetch_or_retain(fetch, identifier, fallback):
    try:
        return fetch(identifier)
    except HTTPError as error:
        if error.code not in (404, 410):
            raise
        print(f"warning: {error.url} returned {error.code}; retaining prior observations")
        return fallback


def main():
    releases = load_json(RELEASES)["releases"]
    os_ids = {r["v"]: os_release(r)["id"] for r in load_json(ROOT / "json" / "os-dates.json")}
    all_apps = json.loads(get(APPS))
    apps = {os_ids[a["version"]]: a["package"]["app"] for a in all_apps
            if a.get("name") == "base_system" and a["version"] in os_ids}
    if not apps:
        raise ValueError("App Portal returned no catalogued OS builds")
    extra_app_versions = {}
    for a in all_apps:
        if a.get("name") in APP_PRODUCTS:
            extra_app_versions[(a["name"], a["version"].split("+")[0])] = a["package"]["app"]
    old = load_json(INDEX) if INDEX.exists() else {}
    # A withdrawn OS build stays in the release catalog. Keep its last documented observations.
    def fetch(r):
        if r["product"] == "os" and r["id"] not in apps:
            print(f"{r['id']}: no longer in App Portal; retaining indexed observations")
            return []
        return fetch_or_retain(lambda release: documents(release, apps), r, [])
    def fetch_app(name_version):
        name, version = name_version
        return app_product_document(name, version, extra_app_versions[name_version])
    with ThreadPoolExecutor(max_workers=5) as pool:
        slugs = list(dict.fromkeys(re.findall(r'href="/en/igel-cloud-gateway/current/(notes-for-release-(?:icg-)?\d+-\d+-\d+)"',
                                              get(ICG_BASE + "icg-release-notes"))))
        if not slugs:
            raise ValueError("no release links in ICG release-notes index")
        icg_docs = [pair for pair in pool.map(lambda slug: fetch_or_retain(icg_document, slug, None), slugs) if pair]
        app_docs = [pair for pair in pool.map(lambda nv: fetch_or_retain(fetch_app, nv, None), extra_app_versions) if pair]
        dualboot_docs = [pair for pair in pool.map(lambda u: fetch_or_retain(dualboot_document, u, None), dualboot_releases()) if pair]
        cloud_docs = icg_docs + app_docs + dualboot_docs
        cloud = {r["id"]: r for r, _ in cloud_docs}
        for prior in old.get("cloudReleases", []):
            cloud.setdefault(prior["id"], prior)
        combined = list(zip(releases, pool.map(fetch, releases))) + cloud_docs
        combined.sort(key=lambda pair: (pair[0].get("date", ""), pair[0]["id"]), reverse=True)
        catalog, batches = zip(*combined)
        snapshot = assemble(catalog, batches, old)
        snapshot["cloudReleases"] = list(cloud.values())
    output = json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n"
    if not INDEX.exists() or INDEX.read_text(encoding="utf-8") != output:
        temp = INDEX.with_suffix(".tmp")
        temp.write_text(output, encoding="utf-8", newline="\n")
        temp.replace(INDEX)
    print(f"{len(snapshot['issues'])} distinct documented issues across {len(snapshot['sources'])} releases")


if __name__ == "__main__":
    main()
