"""Send notifications when the catalog gains a release, an app build or a security notice.

Compares the built catalog (site/api/releases.json, site/api/issues.json cloudReleases,
site/api/advisories.json) with the last snapshot in json/notify-state.json, turns the
differences into events, matches them against subscriptions and hands each match to a
channel (email, SMS, WhatsApp, Slack, Teams, Discord, Telegram, ntfy, Pushover, Gotify,
or a generic signed webhook).

Configuration: a JSON file (--config, or NOTIFY_CONFIG, default notify.json in the repo
root, which is git-ignored). See notify.example.json and docs/notifications.md.
Any string value of the form "${NAME}" is read from the environment, so secrets never
sit in the file. NOTIFY_CONFIG_JSON may hold the whole config instead of a file.

Safe by default:
  - without --send nothing leaves the machine; messages are printed and written to
    --outbox (default notify-outbox.json) for review
  - the first run, with no state file, only records a baseline and sends nothing
  - the state is only advanced after a run that was not a dry run (or with --baseline)

Usage:
  python3 scripts/notify.py                 # dry run: show what would be sent
  python3 scripts/notify.py --send          # deliver and advance the state
  python3 scripts/notify.py --baseline      # record the current catalog, send nothing
  python3 scripts/notify.py --test CHANNEL  # send one sample message through a channel
"""
import argparse, base64, hashlib, hmac, json, os, re, smtplib, ssl, sys, time, urllib.parse, urllib.request
from datetime import datetime, timezone
from email.message import EmailMessage
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = Path(os.environ.get("NOTIFY_SITE") or ROOT / "site")
STATE = Path(os.environ.get("NOTIFY_STATE") or ROOT / "json" / "notify-state.json")
# People who signed up on the site (written by alerts_api.py); merged into the config when present.
SUBSCRIBERS = Path(os.environ.get("ALERTS_SUBSCRIBERS") or ROOT / "json" / "subscribers.json")
DEFAULT_BASE = "https://igel.graa.dev/"
UA = "igel-knowledge-notifier"

PRODUCT = {"os": "IGEL OS", "ums": "IGEL UMS", "icg": "IGEL Cloud Gateway", "imh": "IGEL Managed Hypervisor",
           "imc": "IGEL Managed Containers", "dualboot": "IGEL OS Dual Boot"}
APPS = {"imh", "imc", "dualboot"}  # shipped as apps rather than OS/UMS/ICG builds
SEVERITY = {"low": 1, "medium": 2, "high": 3, "critical": 4}
KIND = {"major": "feature release", "patch": "maintenance release", "hotfix": "hotfix build"}
EVENTS = ("release", "app", "isn", "isn-update")


# ---------------------------------------------------------------- catalog and events

def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8-sig"))


def catalog(site=SITE):
    """The current catalog as {"releases": {id: release}, "advisories": {id: notice}}."""
    rel = read_json(site / "api" / "releases.json")["releases"]
    cloud = read_json(site / "api" / "issues.json").get("cloudReleases", [])
    adv = read_json(site / "api" / "advisories.json")
    return {"releases": {r["id"]: r for r in [*rel, *cloud]}, "advisories": {a["id"]: a for a in adv}}


def snapshot(cat):
    """What the state file keeps: release ids and each notice's last-updated date."""
    return {"releases": sorted(cat["releases"]),
            "advisories": {k: a.get("updated") or a.get("published") or "" for k, a in sorted(cat["advisories"].items())}}


def diff(cat, state, base):
    """Events for everything in cat that state has not seen, oldest first."""
    seen_rel = set(state.get("releases", []))
    seen_adv = state.get("advisories", {})
    events = []
    for r in cat["releases"].values():
        if r["id"] in seen_rel:
            continue
        p = r["product"]
        kind = "app" if p in APPS else "release"
        label = r.get("label") or r.get("version") or r["id"]
        what = "LTS build" if r.get("lts") else KIND.get(r.get("kind"), "release")
        events.append({
            "type": kind, "id": r["id"], "product": "lts" if r.get("lts") else p, "date": r.get("date") or "",
            "title": f"{PRODUCT.get(p, p)} {label}",
            "summary": f"New {what}" + (f", released {r['date']}" if r.get("date") else ""),
            "url": f"{base}release.html?id={urllib.parse.quote(r['id'])}", "source": r.get("url"),
            "kind": r.get("kind"), "lts": bool(r.get("lts")),
        })
    for a in cat["advisories"].values():
        stamp = a.get("updated") or a.get("published") or ""
        if a["id"] in seen_adv and seen_adv[a["id"]] >= stamp:
            continue
        update = a["id"] in seen_adv
        sev = (a.get("severity") or "").lower()
        fixes = ", ".join(f"{t['label']}{' (announced)' if t.get('announced') else ''}" for t in a.get("targets", []))
        events.append({
            "type": "isn-update" if update else "isn", "id": a["id"],
            "products": a.get("products") or a.get("tracks") or [], "date": stamp,
            "title": f"{a['id']}: {a['title']}",
            "summary": " · ".join(x for x in [
                f"{a.get('severity') or 'Unrated'}" + (f" {a['score']}" if a.get("score") is not None else ""),
                "updated" if update else "new notice",
                f"fix: {fixes}" if fixes else "no fix build named",
                f"{len(a.get('cves', []))} CVE" + ("s" if len(a.get("cves", [])) != 1 else "") if a.get("cves") else "",
            ] if x),
            "url": a.get("url") or f"{base}advisories.html", "severity": sev, "score": a.get("score"),
            "cves": a.get("cves", []),
        })
    return sorted(events, key=lambda e: (e["date"], e["id"]))


# ---------------------------------------------------------------- subscriptions

def matches(event, f):
    """Does an event pass a subscription filter? Missing keys mean "any"."""
    if f.get("events") and event["type"] not in f["events"]:
        return False
    products = event.get("products") or [event.get("product")]
    if f.get("products") and not set(products) & set(f["products"]):
        return False
    if event["type"] in ("release", "app") and f.get("kinds") and event.get("kind") not in f["kinds"]:
        return False
    if event["type"].startswith("isn"):
        if f.get("minSeverity") and SEVERITY.get(event.get("severity"), 0) < SEVERITY[f["minSeverity"].lower()]:
            return False
        if f.get("minScore") is not None and (event.get("score") or 0) < f["minScore"]:
            return False
    return True


def expand_env(value):
    if isinstance(value, str):
        return re.sub(r"\$\{(\w+)\}", lambda m: os.environ.get(m.group(1), ""), value)
    if isinstance(value, list):
        return [expand_env(v) for v in value]
    if isinstance(value, dict):
        return {k: expand_env(v) for k, v in value.items()}
    return value


def load_config(path, subscribers=None):
    raw = os.environ.get("NOTIFY_CONFIG_JSON")
    if raw:
        config = expand_env(json.loads(raw))
    else:
        p = Path(path)
        if not p.exists():
            return None
        config = expand_env(read_json(p))
    return with_subscribers(config, subscribers or SUBSCRIBERS)


def template(config, kind):
    """The channel whose settings (SMTP server, Twilio account) site sign-ups are sent through:
    config["alerts"][kind] names it, otherwise the first channel of that type."""
    channels = config.get("channels", {})
    name = (config.get("alerts") or {}).get(kind)
    if name:
        return channels.get(name)
    return next((c for c in channels.values() if c.get("type") == kind), None)


SECURITY_EVENTS = ["isn", "isn-update"]


def with_subscribers(config, path):
    """Add a channel and a subscription for every site sign-up, reusing the email/SMS template settings."""
    p = Path(path)
    if not p.exists():
        return config
    subs = read_json(p).get("subscribers", [])
    config = {**config, "channels": dict(config.get("channels", {})), "subscriptions": list(config.get("subscriptions", []))}
    for s in subs:
        key = hashlib.sha256(f"{s.get('email', '')}|{s.get('sms', '')}".encode()).hexdigest()[:10]
        names = []
        for kind in ("email", "sms"):
            t = template(config, kind)
            if s.get(kind) and t:
                name = f"signup-{key}-{kind}"
                config["channels"][name] = {**t, "to": [s[kind]]}
                names.append(name)
        if names:
            f = {"events": SECURITY_EVENTS if s.get("what") == "security" else list(EVENTS)}
            if s.get("products"):
                f["products"] = s["products"]
            config["subscriptions"].append({"name": f"signup {key}", "filter": f, "channels": names})
    return config


# ---------------------------------------------------------------- message text

def short_text(events, limit=1500):
    """SMS / WhatsApp / push: one line per event, then links."""
    head = f"IGEL Knowledge: {len(events)} update{'s' if len(events) != 1 else ''}"
    lines = [head] + [f"- {e['title']} ({e['summary']}) {e['url']}" for e in events]
    text = "\n".join(lines)
    return text if len(text) <= limit else text[: limit - 2] + " …"


def long_text(events):
    return "\n\n".join(f"{e['title']}\n{e['summary']}\n{e['url']}" + (f"\nSource: {e['source']}" if e.get("source") else "")
                       for e in events)


def subject(events):
    if len(events) == 1:
        return f"[IGEL] {events[0]['title']}"
    kinds = {e["type"] for e in events}
    parts = [f"{sum(e['type'] == k for e in events)} {n}" for k, n in
             (("release", "release(s)"), ("app", "app build(s)"), ("isn", "new ISN(s)"), ("isn-update", "updated ISN(s)")) if k in kinds]
    return "[IGEL] " + ", ".join(parts)


def esc(s):
    return str(s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def html_body(events):
    rows = "".join(f'<tr><td style="padding:8px 0;border-bottom:1px solid #ddd"><a href="{esc(e["url"])}"><b>{esc(e["title"])}</b></a>'
                   f'<br><span style="color:#555">{esc(e["summary"])}</span></td></tr>' for e in events)
    return f'<div style="font-family:Manrope,Arial,sans-serif;font-size:14px"><table style="border-collapse:collapse;width:100%">{rows}</table></div>'


# ---------------------------------------------------------------- channels

def http(url, data=None, headers=None, method=None, form=False):
    headers = {"User-Agent": UA, **(headers or {})}
    body = None
    if data is not None:
        if form:
            body = urllib.parse.urlencode(data).encode()
            headers.setdefault("Content-Type", "application/x-www-form-urlencoded")
        elif isinstance(data, (bytes, str)):
            body = data.encode() if isinstance(data, str) else data
        else:
            body = json.dumps(data).encode()
            headers.setdefault("Content-Type", "application/json")
    req = urllib.request.Request(url, data=body, headers=headers, method=method or ("POST" if body is not None else "GET"))
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.status, r.read().decode("utf-8", "replace")


def basic(user, password):
    return "Basic " + base64.b64encode(f"{user}:{password}".encode()).decode()


def send_email(c, events):
    msg = EmailMessage()
    msg["Subject"], msg["From"], msg["To"] = subject(events), c["from"], ", ".join(c["to"])
    msg.set_content(long_text(events))
    msg.add_alternative(html_body(events), subtype="html")
    port = int(c.get("port", 587))
    ctx = ssl.create_default_context()
    if port == 465:
        s = smtplib.SMTP_SSL(c["host"], port, context=ctx, timeout=30)
    else:
        s = smtplib.SMTP(c["host"], port, timeout=30)
        if c.get("starttls", True):
            s.starttls(context=ctx)
    with s:
        if c.get("username"):
            s.login(c["username"], c["password"])
        s.send_message(msg)


def twilio(c, to, body):
    url = f"https://api.twilio.com/2010-04-01/Accounts/{c['accountSid']}/Messages.json"
    data = {"To": to, "Body": body}
    if c.get("messagingServiceSid"):
        data["MessagingServiceSid"] = c["messagingServiceSid"]
    else:
        data["From"] = c["from"]
    http(url, data, {"Authorization": basic(c["accountSid"], c["authToken"])}, form=True)


def send_sms(c, events):
    for to in c["to"]:
        twilio(c, to, short_text(events, int(c.get("maxLength", 600))))


def send_whatsapp(c, events):
    text = short_text(events, 1500)
    if c.get("provider", "twilio") == "twilio":
        wa = lambda n: n if n.startswith("whatsapp:") else f"whatsapp:{n}"
        for to in c["to"]:
            twilio({**c, "from": wa(c["from"])}, wa(to), text)
        return
    # Meta WhatsApp Cloud API. Outside a 24-hour customer window Meta only delivers
    # pre-approved templates, so set "template" (name, language) for broadcast use.
    url = f"https://graph.facebook.com/{c.get('apiVersion', 'v21.0')}/{c['phoneNumberId']}/messages"
    for to in c["to"]:
        if c.get("template"):
            payload = {"messaging_product": "whatsapp", "to": to, "type": "template",
                       "template": {"name": c["template"], "language": {"code": c.get("language", "en")},
                                    "components": [{"type": "body", "parameters": [{"type": "text", "text": text[:1000]}]}]}}
        else:
            payload = {"messaging_product": "whatsapp", "to": to, "type": "text", "text": {"body": text, "preview_url": True}}
        http(url, payload, {"Authorization": f"Bearer {c['token']}"})


def send_slack(c, events):
    blocks = [{"type": "section", "text": {"type": "mrkdwn", "text": f"*<{e['url']}|{e['title']}>*\n{e['summary']}"}} for e in events[:45]]
    http(c["webhook"], {"text": subject(events), "blocks": blocks})


def send_teams(c, events):
    # Teams Workflows ("Post to a channel when a webhook request is received") accept Adaptive Cards
    body = [{"type": "TextBlock", "text": subject(events), "weight": "Bolder", "size": "Medium", "wrap": True}]
    for e in events:
        body += [{"type": "TextBlock", "text": f"[{e['title']}]({e['url']})", "wrap": True, "spacing": "Medium"},
                 {"type": "TextBlock", "text": e["summary"], "isSubtle": True, "wrap": True, "spacing": "None"}]
    card = {"type": "AdaptiveCard", "$schema": "http://adaptivecards.io/schemas/adaptive-card.json", "version": "1.4", "body": body}
    http(c["webhook"], {"type": "message", "attachments": [{"contentType": "application/vnd.microsoft.card.adaptive", "content": card}]})


def send_discord(c, events):
    for i in range(0, len(events), 10):  # Discord allows 10 embeds per message
        embeds = [{"title": e["title"][:256], "url": e["url"], "description": e["summary"][:4000]} for e in events[i:i + 10]]
        http(c["webhook"], {"username": c.get("username", "IGEL Knowledge"), "embeds": embeds})


def send_telegram(c, events):
    text = "\n\n".join(f"<b><a href=\"{esc(e['url'])}\">{esc(e['title'])}</a></b>\n{esc(e['summary'])}" for e in events)
    for chat in c["chatIds"]:
        http(f"https://api.telegram.org/bot{c['botToken']}/sendMessage",
             {"chat_id": chat, "text": text[:4000], "parse_mode": "HTML", "disable_web_page_preview": True})


def send_ntfy(c, events):
    headers = {"Title": subject(events), "Tags": "igel", "Priority": str(c.get("priority", 3))}
    if len(events) == 1:
        headers["Click"] = events[0]["url"]
    if c.get("token"):
        headers["Authorization"] = f"Bearer {c['token']}"
    http(f"{c.get('server', 'https://ntfy.sh').rstrip('/')}/{c['topic']}", short_text(events, 3500), headers)


def send_pushover(c, events):
    data = {"token": c["appToken"], "user": c["userKey"], "title": subject(events), "message": short_text(events, 1000)}
    if len(events) == 1:
        data["url"] = events[0]["url"]
    http("https://api.pushover.net/1/messages.json", data, form=True)


def send_gotify(c, events):
    http(f"{c['server'].rstrip('/')}/message", {"title": subject(events), "message": long_text(events), "priority": int(c.get("priority", 5))},
         {"X-Gotify-Key": c["token"]})


def send_webhook(c, events):
    body = json.dumps({"source": "igel-knowledge", "sent": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                       "events": events}, ensure_ascii=False).encode()
    headers = {"Content-Type": "application/json", **c.get("headers", {})}
    if c.get("secret"):
        headers["X-IGEL-Signature"] = "sha256=" + hmac.new(c["secret"].encode(), body, hashlib.sha256).hexdigest()
    http(c["url"], body, headers)


CHANNELS = {"email": send_email, "sms": send_sms, "whatsapp": send_whatsapp, "slack": send_slack, "teams": send_teams,
            "discord": send_discord, "telegram": send_telegram, "ntfy": send_ntfy, "pushover": send_pushover,
            "gotify": send_gotify, "webhook": send_webhook}
REQUIRED = {"email": ["host", "from", "to"], "sms": ["accountSid", "authToken", "to"], "whatsapp": ["to"],
            "slack": ["webhook"], "teams": ["webhook"], "discord": ["webhook"], "telegram": ["botToken", "chatIds"],
            "ntfy": ["topic"], "pushover": ["appToken", "userKey"], "gotify": ["server", "token"], "webhook": ["url"]}


def check_channel(name, c):
    """Problems with a channel's settings (empty strings count as missing, e.g. an unset ${SECRET})."""
    t = c.get("type")
    if t not in CHANNELS:
        return [f"{name}: unknown type {t!r} (one of {', '.join(CHANNELS)})"]
    missing = [k for k in REQUIRED[t] if not c.get(k)]
    if t == "sms" and not (c.get("from") or c.get("messagingServiceSid")):
        missing.append("from or messagingServiceSid")
    if t == "whatsapp":
        need = ["phoneNumberId", "token"] if c.get("provider") == "meta" else ["accountSid", "authToken", "from"]
        missing += [k for k in need if not c.get(k)]
    return [f"{name}: missing {', '.join(missing)}"] if missing else []


def deliver(name, c, events, retries=2):
    for attempt in range(retries + 1):
        try:
            CHANNELS[c["type"]](c, events)
            return None
        except Exception as e:  # report and carry on with the other channels
            err = f"{type(e).__name__}: {e}"
            if attempt < retries:
                time.sleep(2 * (attempt + 1))
    return err


# ---------------------------------------------------------------- main

def plan(events, config):
    """[(channel name, channel settings, events)] after applying every subscription."""
    channels = config.get("channels", {})
    out = {}
    for sub in config.get("subscriptions", []):
        hits = [e for e in events if matches(e, sub.get("filter", {}))]
        if not hits:
            continue
        for ch in sub.get("channels", []):
            if ch not in channels:
                raise SystemExit(f"subscription {sub.get('name', '?')!r} uses unknown channel {ch!r}")
            bucket = out.setdefault(ch, [])
            bucket += [e for e in hits if e not in bucket]
    return [(ch, channels[ch], sorted(ev, key=lambda e: (e["date"], e["id"]))) for ch, ev in out.items()]


def save_state(cat):
    """Write the snapshot, but only when it changed, so scheduled runs don't create data commits."""
    if STATE.exists():
        old = read_json(STATE)
        old.pop("updated", None)
        if old == snapshot(cat):
            return
    STATE.write_text(json.dumps({"updated": datetime.now(timezone.utc).isoformat(timespec="seconds"), **snapshot(cat)},
                                ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--config", default=os.environ.get("NOTIFY_CONFIG") or str(ROOT / "notify.json"))
    ap.add_argument("--send", action="store_true", help="deliver messages and advance the state")
    ap.add_argument("--baseline", action="store_true", help="record the current catalog as seen, send nothing")
    ap.add_argument("--test", metavar="CHANNEL", help="send one sample message through a configured channel")
    ap.add_argument("--outbox", default=str(ROOT / "notify-outbox.json"))
    ap.add_argument("--base-url", default=os.environ.get("SITE_URL") or DEFAULT_BASE)
    ap.add_argument("--max-events", type=int, default=25, help="refuse to send more than this many events at once")
    args = ap.parse_args(argv)
    base = args.base_url.rstrip("/") + "/"

    cat = catalog()
    if args.baseline or not STATE.exists():
        save_state(cat)
        print(f"baseline recorded: {len(cat['releases'])} releases, {len(cat['advisories'])} notices; nothing sent")
        return 0

    config = load_config(args.config)
    if config is None:
        print(f"no notification config ({args.config} or NOTIFY_CONFIG_JSON); nothing to do")
        return 0
    problems = [p for n, c in config.get("channels", {}).items() for p in check_channel(n, c)]

    if args.test:
        c = config.get("channels", {}).get(args.test)
        if not c:
            raise SystemExit(f"no channel named {args.test!r}")
        if bad := check_channel(args.test, c):
            raise SystemExit("; ".join(bad))
        sample = [{"type": "isn", "id": "TEST", "title": "Test message from IGEL Knowledge", "summary": "Channel works", "url": base, "date": ""}]
        err = deliver(args.test, c, sample, retries=0)
        print(f"{args.test}: {'sent' if not err else 'FAILED ' + err}")
        return 1 if err else 0

    events = diff(cat, read_json(STATE), base)
    print(f"{len(events)} new event(s) since the last run")
    for e in events:
        print(f"  [{e['type']}] {e['title']} · {e['summary']}")
    if len(events) > args.max_events and args.send:
        raise SystemExit(f"{len(events)} events exceeds --max-events {args.max_events}: refusing to send "
                         "(likely a data reset; check, then run --baseline or raise the limit)")

    deliveries = plan(events, config)
    outbox = {"generated": datetime.now(timezone.utc).isoformat(timespec="seconds"), "dryRun": not args.send,
              "problems": problems, "deliveries": []}
    failed = 0
    for name, c, ev in deliveries:
        entry = {"channel": name, "type": c.get("type"), "events": [e["id"] for e in ev], "subject": subject(ev), "text": short_text(ev)}
        bad = check_channel(name, c)
        if bad:
            entry["skipped"] = "; ".join(bad)
        elif args.send:
            err = deliver(name, c, ev)
            entry["result"] = err or "sent"
            failed += bool(err)
        print(f"-> {name} ({c.get('type')}): {len(ev)} event(s) · {entry.get('skipped') or entry.get('result') or 'dry run'}")
        outbox["deliveries"].append(entry)
    for p in problems:
        print(f"warning: {p}")
    Path(args.outbox).write_text(json.dumps(outbox, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Advance the state after a real send even if one channel failed: re-sending everything
    # to the working channels next run would be worse than one channel missing an update.
    if args.send:
        save_state(cat)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
