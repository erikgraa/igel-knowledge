"""Index IGEL Security Notices from 2026 onward. Keep vendor targets separate from catalog availability."""
import json
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

from issues import Article, ROOT, get

BASE = "https://kb.igel.com/en/security-safety/current"
OUTPUT = ROOT / "site" / "api" / "advisories.json"
VERSION = re.compile(r"\b(12\.\d+\.\d+)(?!\d|\.\d)(?:\s+(LTS))?(?:\s+PR\s*(\d+))?", re.I)
SUBJECT = r"(?:(?:IGEL )?(?:OS (?:11|12)|UMS|(?:Cloud Gateway|ICG))\b|CVE-\d{4}-\d+\b)"
CVE = re.compile(r"\bCVE-\d{4}-\d{4,}\b", re.I)
# Products with no fix-version train of their own: tag the notice, don't synthesize a target.
EXTRA_PRODUCTS = {
    "imh": re.compile(r"\bIMH\b|Managed Hypervisor", re.I),
    "imc": re.compile(r"\bIMC\b|Managed Containers", re.I),
    "dualboot": re.compile(r"\bDual[ -]?Boot\b", re.I),
    "bcdr": re.compile(r"\bBC&DR\b|Business Continuity(?: (?:and|&) Disaster Recovery)?", re.I),
}


def rce_cves(block, notice_ids):
    for sentence in re.split(r"(?<=[.!?])\s+", block):
        if (not re.search(r"\b(?:remote code execution|RCE)\b", sentence, re.I)
                or not re.search(r"\b(?:can|could|may|allows?|enables?|leads? to)\b", sentence, re.I)
                or re.search(r"\b(?:not|no|cannot|unlikely|unconfirmed|prevent\w*|unrelated)\b", sentence, re.I)):
            continue
        ids = set(CVE.findall(sentence.upper()))
        if len(ids) == 1:
            yield from ids
        elif not ids and len(notice_ids) == 1:
            yield from notice_ids


def fix_statements(text):
    for sentence in re.split(r"(?<=[.!?])\s+", text):
        if not re.match(SUBJECT, sentence, re.I):
            continue
        if re.search(r"\b(?:is|are) not (?:affected|vulnerable)(?:[.,;]|$)", sentence, re.I):
            yield {"status": "notApplicable", "statement": sentence}
        else:
            match = re.fullmatch(SUBJECT + r"\s*:\s*no (fix|patch|update|action) (?:is )?"
                                 r"(?:(?:currently|yet) )?(available|required|needed|necessary)[.!]?", sentence, re.I)
            if match:
                kind, condition = (s.lower() for s in match.groups())
                if condition != "available" or kind in ("fix", "patch"):
                    yield {"status": "noFix" if condition == "available" else "notApplicable", "statement": sentence}


def parse(url, raw):
    article = Article()
    article.feed(raw)
    title = next(text for tag, text in article.blocks if tag == "h1")
    isn = re.match(r"(ISN \d{4}-\d+):\s*(.+)", title, re.I)
    modified = re.search(r'<meta name="page-last-modified" content="(\d{4}-\d\d-\d\d)', raw)
    if not isn or not modified:
        raise ValueError(f"Missing notice identity or modification date: {url}")
    text = "\n".join(s for _, s in article.blocks)
    published = None
    if match := re.search(r"^First published\s+(\d{1,2} [a-z]+|[a-z]+ \d{1,2}),?\s*(\d{4})\b", text, re.I | re.M):
        fmt = "%d %B %Y" if match[1][0].isdigit() else "%B %d %Y"
        published = datetime.strptime(f"{match[1]} {match[2]}", fmt).date().isoformat()
    cves = sorted(set(CVE.findall(text.upper())))
    rce = set()
    severity = re.search(r"CVSS[^/\n]{0,30}?\b(\d{1,2}(?:\.\d+)?)\s*\((critical|high|medium|low)\)", text, re.I)
    section = ""
    ums_list = False
    list_announced = False
    tracks, targets, components = set(), [], set()
    products = set()
    statements = []
    summary = []
    affected_groups = []
    affected_group = None
    for tag, s in article.blocks:
        if tag != "li":
            affected_group = None
        if tag in ("h2", "h3"):
            section = s.lower()
            ums_list = False
            continue
        if section in ("summary", "details") or section.startswith("update instruction"):
            for statement in fix_statements(s):
                if statement not in statements:
                    statements.append(statement)
        if section in ("summary", "details"):
            rce.update(rce_cves(s, cves))
        if section == "summary":
            if tag == "p":
                summary.extend(s.split())
            scope = re.search(r"\baffects the following (UMS(?: and ICG)?|(?:IGEL )?OS) versions\b(.*):$", s, re.I)
            if scope:
                affected_group = {"scope": scope[1] + scope[2], "versions": []}
                if re.search(r"\bICG\b", scope[1], re.I):
                    products.add("icg")
            elif affected_group is not None and tag == "li":
                if re.fullmatch(r"\d+(?:\.\d+){2}(?:\s+and (?:below|lower|older|earlier))?", s, re.I):
                    if not affected_group["versions"]:
                        affected_groups.append(affected_group)
                    affected_group["versions"].append(s)
                else:
                    affected_group = None
        if not section.startswith("update instruction"):
            continue
        if re.match(r"(?:IGEL )?OS 11:", s, re.I):
            products.add("os")
        if re.match(r"(?:IGEL )?OS 12:", s, re.I):
            tracks.add("os")
            base = re.search(r"\b(?:base system|to IGEL OS 12\.)", s, re.I)
            if ("app" in s.lower() and not base) or re.search(r"\b(?:Firefox|Chromium|Evince)\b", s, re.I):
                components.update(re.findall(r"\b(?:Chromium|Firefox(?: ESR)?|Evince|Microsoft Edge)\b", s, re.I))
            target_text = s[base.start():] if base else ""
            track = "os"
        elif re.search(r"\b(?:update|upgrade)\b.*?\bUMS\b", s, re.I):
            tracks.add("ums")
            ums_list = bool(re.search(r"following UMS versions", s, re.I))
            list_announced = ums_list and "when available" in s.lower()
            target_text, track = s, "ums"
        elif re.search(r"\b(?:update|upgrade)\b.*?\b(?:ICG|Cloud Gateway)\b", s, re.I):
            tracks.add("icg"); products.add("icg")
            target_text, track = s, "icg"
        elif ums_list and VERSION.fullmatch(s):
            target_text, track = s, "ums"
        else:
            ums_list = False
            continue
        for m in VERSION.finditer(target_text):
            label = m[1] + (" LTS" if m[2] else "") + (f" PR {m[3]}" if m[3] else "")
            version = ".".join(str(int(p)) for p in m[1].split(".")) if track == "os" else m[1]
            target = {"track": "lts" if m[2] else track, "label": label,
                      "build": f"{track}-{version}" + (f"-pr{m[3]}" if m[3] else ""),
                      "announced": bool(ums_list and list_announced or re.search(r"\bwhen available\b|\bas soon as\b", s, re.I))}
            if target not in targets:
                targets.append(target)
    # ICG ships on the same version train as UMS; mirror named UMS fixes when IGEL calls out ICG too.
    if "icg" in products and not any(t["track"] == "icg" for t in targets):
        tracks.add("icg")
        for t in [t for t in targets if t["track"] == "ums"]:
            icg_target = {**t, "track": "icg", "build": "icg-" + t["build"].split("-", 1)[1]}
            if icg_target not in targets:
                targets.append(icg_target)
    for key, pattern in EXTRA_PRODUCTS.items():
        if pattern.search(text):
            products.add(key)
    excerpt = " ".join(summary[:24]) + ("…" if len(summary) > 24 else "")
    return {"id": isn[1], "title": isn[2], "url": url, "published": published, "updated": modified[1],
            "summaryExcerpt": excerpt,
            "severity": severity[2].title() if severity else None, "score": float(severity[1]) if severity else None,
            "cves": cves, "rceCves": sorted(rce), "tracks": sorted(tracks),
            "products": sorted(products | tracks), "affectedGroups": affected_groups,
            "targets": targets, "components": sorted(components), "fixStatements": statements,
            "mitigation": bool(re.search(r'<h[23]\s+id="Mitigation"', raw, re.I))}


def main():
    links = re.findall(r'href="(/en/security-safety/current/isn-(\d{4})-\d+-[^"#?]+)"', get(BASE))
    urls = {"https://kb.igel.com" + path for path, year in links if int(year) >= 2026}
    if not urls:
        raise ValueError("IGEL notice index contained no matching notices")
    if OUTPUT.exists():
        urls.update(row["url"] for row in json.loads(OUTPUT.read_text(encoding="utf-8")))
    with ThreadPoolExecutor(max_workers=4) as pool:
        rows = sorted(pool.map(lambda u: parse(u, get(u)), sorted(urls)),
                      key=lambda r: (r["updated"], r["id"]), reverse=True)
    if len({r["id"] for r in rows}) != len(rows):
        raise ValueError("Duplicate IGEL notice IDs; check source URLs")
    tmp = OUTPUT.with_suffix(".tmp")
    tmp.write_text(json.dumps(rows, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    tmp.replace(OUTPUT)
    print(f"{len(rows)} IGEL security notices")


if __name__ == "__main__":
    main()
