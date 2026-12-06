"""Small HTTP service behind nginx for email and SMS alerts set up on the site.

  GET  /api/alerts/status       which channels the site can send through: {"email": bool, "sms": bool}
  POST /api/alerts/test         {"channel": "email"|"sms", "to": "..."}: send one test message
  POST /api/alerts/subscribe    {"email", "sms", "what": "all"|"security", "products": [...]}
  POST /api/alerts/unsubscribe  {"email", "sms"}: remove any sign-up with these addresses

Email and SMS go out through the channels in the notifier config (see notify.py and
docs/notifications.md): the message text is fixed, only the address comes from the request.
Sign-ups are kept in ALERTS_SUBSCRIBERS (a JSON file), which notify.py merges into its config.
With ALERTS_INTERVAL set (seconds), the service also runs the notifier on that schedule.

Abuse limits: JSON bodies only, at most 2 KB, same-origin requests only, and test messages
are limited per client, per address and per day.

Usage: python3 scripts/alerts_api.py [--host 127.0.0.1] [--port 8081]
"""
import argparse, json, os, re, sys, threading, time
from collections import defaultdict, deque
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import notify  # noqa: E402

CONFIG = os.environ.get("NOTIFY_CONFIG") or str(notify.ROOT / "notify.json")
EMAIL = re.compile(r"^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$")
PHONE = re.compile(r"^\+[1-9]\d{6,14}$")
PRODUCTS = {"os", "lts", "ums", "icg", "imh", "imc", "dualboot", "bcdr"}
MAX_BODY = 2048
LIMITS = {  # (max requests, window in seconds)
    "test-client": (3, 600), "test-address": (2, 3600), "test-day": (50, 86400),
    "subscribe-client": (10, 3600),
}
_hits = defaultdict(deque)
_lock = threading.Lock()


def allowed(key, limit):
    count, window = LIMITS[limit]
    now = time.monotonic()
    with _lock:
        q = _hits[(limit, key)]
        while q and now - q[0] > window:
            q.popleft()
        if len(q) >= count:
            return False
        q.append(now)
        return True


def config():
    return notify.load_config(CONFIG, subscribers=Path("/nonexistent")) or {}


def available(cfg):
    out = {}
    for kind in ("email", "sms"):
        t = notify.template(cfg, kind)
        out[kind] = bool(t) and not notify.check_channel(kind, {**t, "to": ["x"]})
    return out


def clean_phone(s):
    return re.sub(r"[\s().-]", "", s or "")


def subscribers_path():
    return Path(os.environ.get("ALERTS_SUBSCRIBERS") or notify.SUBSCRIBERS)


def read_subscribers():
    p = subscribers_path()
    return notify.read_json(p).get("subscribers", []) if p.exists() else []


def write_subscribers(subs):
    p = subscribers_path()
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps({"subscribers": subs}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(p)


def test_message(channel, to, base):
    cfg = config()
    t = notify.template(cfg, channel)
    if not t or not available(cfg)[channel]:
        return 503, {"error": f"{'Email' if channel == 'email' else 'SMS'} alerts are not set up on this site yet."}
    sample = [{"type": "isn", "id": "TEST", "date": "", "url": base,
               "title": "Test alert from IGEL Knowledge",
               "summary": "This is a test. Alerts for the IGEL builds you track will arrive like this."}]
    err = notify.deliver(f"test-{channel}", {**t, "to": [to]}, sample, retries=0)
    if err:
        print(f"test {channel} failed: {err}", file=sys.stderr, flush=True)
        return 502, {"error": "The message could not be sent. Check the address, or try again later."}
    return 200, {"ok": True, "message": f"Test {'email' if channel == 'email' else 'text message'} sent to {to}."}


def validate(body):
    email = (body.get("email") or "").strip()
    sms = clean_phone(body.get("sms"))
    if email and not EMAIL.match(email):
        return None, "Enter a valid email address."
    if sms and not PHONE.match(sms):
        return None, "Enter a mobile number with its country code, e.g. +44 7700 900123."
    return (email, sms), None


class Handler(BaseHTTPRequestHandler):
    server_version = "igel-alerts"
    sys_version = ""

    def log_message(self, fmt, *args):  # no addresses in the log
        print(f"{self.command} {self.path.split('?')[0]} {args[1] if len(args) > 1 else ''}", file=sys.stderr, flush=True)

    def client(self):
        return (self.headers.get("X-Real-IP") or self.client_address[0]).strip()

    def reply(self, status, obj):
        data = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path.split("?")[0] == "/api/alerts/status":
            return self.reply(200, available(config()))
        self.reply(404, {"error": "not found"})

    def body(self):
        if (self.headers.get("Content-Type") or "").split(";")[0].strip() != "application/json":
            return None, (415, {"error": "JSON only"})
        origin, host = self.headers.get("Origin"), self.headers.get("X-Forwarded-Host") or self.headers.get("Host")
        if origin and host and re.sub(r"^https?://", "", origin) != host:
            return None, (403, {"error": "cross-origin request refused"})
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > MAX_BODY:
            return None, (413, {"error": "request too large"})
        try:
            data = json.loads(self.rfile.read(n))
            if not isinstance(data, dict):
                raise ValueError
            return data, None
        except ValueError:
            return None, (400, {"error": "invalid JSON"})

    def do_POST(self):
        route = self.path.split("?")[0]
        if route not in ("/api/alerts/test", "/api/alerts/subscribe", "/api/alerts/unsubscribe"):
            return self.reply(404, {"error": "not found"})
        data, problem = self.body()
        if problem:
            return self.reply(*problem)

        if route == "/api/alerts/test":
            channel = data.get("channel")
            if channel not in ("email", "sms"):
                return self.reply(400, {"error": "channel must be email or sms"})
            addr, err = validate({channel: data.get("to")})
            to = addr and addr[0 if channel == "email" else 1]
            if err or not to:
                return self.reply(400, {"error": err or "Enter an address."})
            if not allowed(self.client(), "test-client") or not allowed(to.lower(), "test-address") or not allowed("all", "test-day"):
                return self.reply(429, {"error": "Too many test messages. Try again later."})
            proto = self.headers.get("X-Forwarded-Proto") or "http"
            host = self.headers.get("X-Forwarded-Host") or self.headers.get("Host") or "localhost"
            return self.reply(*test_message(channel, to, f"{proto}://{host}/"))

        addr, err = validate(data)
        if err:
            return self.reply(400, {"error": err})
        email, sms = addr
        if not (email or sms):
            return self.reply(400, {"error": "Enter an email address or a mobile number."})
        if not allowed(self.client(), "subscribe-client"):
            return self.reply(429, {"error": "Too many requests. Try again later."})
        with _lock:
            subs = [s for s in read_subscribers()
                    if not ((email and s.get("email", "").lower() == email.lower()) or (sms and s.get("sms") == sms))]
            if route == "/api/alerts/subscribe":
                products = sorted({p for p in data.get("products") or [] if p in PRODUCTS})
                now = datetime.now(timezone.utc).isoformat(timespec="seconds")
                subs.append({"email": email, "sms": sms, "what": "security" if data.get("what") == "security" else "all",
                             "products": products, "updated": now})
            write_subscribers(subs)
        return self.reply(200, {"ok": True})


def scheduler(interval):
    """Run the notifier on a schedule, so sign-ups get alerts when the catalog in this image changes."""
    while True:
        try:
            notify.main(["--config", CONFIG, "--send", "--outbox", os.environ.get("NOTIFY_OUTBOX") or str(notify.ROOT / "notify-outbox.json")])
        except SystemExit as e:
            print(f"notifier stopped: {e}", file=sys.stderr, flush=True)
        except Exception as e:  # keep the API up whatever the notifier does
            print(f"notifier failed: {type(e).__name__}: {e}", file=sys.stderr, flush=True)
        time.sleep(interval)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--host", default=os.environ.get("ALERTS_HOST", "127.0.0.1"))
    ap.add_argument("--port", type=int, default=int(os.environ.get("ALERTS_PORT", "8081")))
    args = ap.parse_args(argv)
    interval = int(os.environ.get("ALERTS_INTERVAL") or 0)
    if interval:
        threading.Thread(target=scheduler, args=(max(interval, 300),), daemon=True).start()
    print(f"alerts api on {args.host}:{args.port}", file=sys.stderr, flush=True)
    ThreadingHTTPServer((args.host, args.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
