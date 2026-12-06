import json, os, socketserver, tempfile, threading, unittest, urllib.error, urllib.request
from pathlib import Path
from unittest.mock import patch

import alerts_api, notify


class SMTPSink(socketserver.StreamRequestHandler):
    """Just enough SMTP to accept one message per connection."""
    received = []

    def reply(self, line):
        self.wfile.write((line + "\r\n").encode())

    def handle(self):
        self.reply("220 sink")
        rcpt, data = [], []
        while line := self.rfile.readline():
            cmd = line.decode().strip()
            verb = cmd.split(" ")[0].upper()
            if verb in ("EHLO", "HELO"):
                self.reply("250 sink")
            elif verb == "MAIL":
                self.reply("250 ok")
            elif verb == "RCPT":
                rcpt.append(cmd.split(":", 1)[1].strip(" <>"))
                self.reply("250 ok")
            elif verb == "DATA":
                self.reply("354 go")
                while (l := self.rfile.readline()) not in (b".\r\n", b""):
                    data.append(l.decode())
                SMTPSink.received.append({"to": rcpt, "data": "".join(data)})
                self.reply("250 queued")
            elif verb == "QUIT":
                self.reply("221 bye")
                return
            else:
                self.reply("250 ok")


class AlertsApiTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.smtp = socketserver.ThreadingTCPServer(("127.0.0.1", 0), SMTPSink)
        threading.Thread(target=cls.smtp.serve_forever, daemon=True).start()
        cls.tmp = tempfile.TemporaryDirectory()
        cls.subs = Path(cls.tmp.name) / "subscribers.json"
        cls.env = patch.dict(os.environ, {
            "ALERTS_SUBSCRIBERS": str(cls.subs),
            "NOTIFY_CONFIG_JSON": json.dumps({"channels": {
                "mail": {"type": "email", "host": "127.0.0.1", "port": cls.smtp.server_address[1], "starttls": False,
                         "from": "IGEL Knowledge <alerts@example.test>", "to": ["unused@example.test"]},
                "text": {"type": "sms", "accountSid": "AC1", "authToken": "t", "from": "+15005550006", "to": ["+15005550001"]},
            }}),
        })
        cls.env.start()
        cls.api = alerts_api.ThreadingHTTPServer(("127.0.0.1", 0), alerts_api.Handler)
        threading.Thread(target=cls.api.serve_forever, daemon=True).start()
        cls.base = f"http://127.0.0.1:{cls.api.server_address[1]}/api/alerts/"

    @classmethod
    def tearDownClass(cls):
        cls.api.shutdown(); cls.smtp.shutdown(); cls.env.stop(); cls.tmp.cleanup()

    def setUp(self):
        alerts_api._hits.clear()
        SMTPSink.received.clear()
        if self.subs.exists():
            self.subs.unlink()

    def call(self, path, body=None, headers=None, ctype="application/json"):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.base + path, data=data, headers={**({"Content-Type": ctype} if data else {}), **(headers or {})})
        try:
            with urllib.request.urlopen(req, timeout=10) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def test_status_reports_configured_channels(self):
        self.assertEqual(self.call("status"), (200, {"email": True, "sms": True}))

    def test_test_email_goes_to_the_given_address_only(self):
        status, body = self.call("test", {"channel": "email", "to": "me@example.test"})
        self.assertEqual(status, 200, body)
        [msg] = SMTPSink.received
        self.assertEqual(msg["to"], ["me@example.test"])
        self.assertIn("Test alert from IGEL Knowledge", msg["data"])

    def test_test_sms_uses_the_sms_gateway(self):
        sent = []
        with patch.object(notify, "twilio", lambda c, to, text: sent.append((to, text))):
            status, _ = self.call("test", {"channel": "sms", "to": "+44 (7700) 900-123"})
        self.assertEqual(status, 200)
        self.assertEqual(sent[0][0], "+447700900123")
        self.assertIn("Test alert", sent[0][1])

    def test_bad_input_is_refused(self):
        self.assertEqual(self.call("test", {"channel": "email", "to": "nope"})[0], 400)
        self.assertEqual(self.call("test", {"channel": "fax", "to": "x"})[0], 400)
        self.assertEqual(self.call("test", {"channel": "sms", "to": "07700900123"})[0], 400)  # no country code
        self.assertEqual(self.call("test", {"channel": "email", "to": "a@b.cd"}, ctype="text/plain")[0], 415)
        self.assertEqual(self.call("test", {"channel": "email", "to": "a@b.cd"}, headers={"Origin": "https://evil.example"})[0], 403)
        self.assertEqual(self.call("subscribe", {"x": "y" * 3000})[0], 413)
        self.assertEqual(SMTPSink.received, [])

    def test_test_messages_are_rate_limited(self):
        codes = [self.call("test", {"channel": "email", "to": f"u{i}@example.test"})[0] for i in range(4)]
        self.assertEqual(codes, [200, 200, 200, 429])

    def test_subscribe_replace_and_unsubscribe(self):
        self.assertEqual(self.call("subscribe", {"email": "me@example.test", "what": "security", "products": ["os", "bogus"]})[0], 200)
        self.assertEqual(self.call("subscribe", {"email": "ME@example.test", "sms": "+447700900123", "products": ["ums"]})[0], 200)
        subs = json.loads(self.subs.read_text())["subscribers"]
        self.assertEqual(len(subs), 1)
        self.assertEqual((subs[0]["sms"], subs[0]["what"], subs[0]["products"]), ("+447700900123", "all", ["ums"]))
        self.assertEqual(self.call("unsubscribe", {"sms": "+447700900123"})[0], 200)
        self.assertEqual(json.loads(self.subs.read_text())["subscribers"], [])

    def test_notifier_turns_sign_ups_into_channels(self):
        self.call("subscribe", {"email": "me@example.test", "sms": "+447700900123", "what": "security", "products": ["os"]})
        config = notify.load_config("/nonexistent", subscribers=self.subs)
        [sub] = [s for s in config["subscriptions"] if s["name"].startswith("signup")]
        self.assertEqual(sub["filter"], {"events": ["isn", "isn-update"], "products": ["os"]})
        chans = [config["channels"][n] for n in sub["channels"]]
        self.assertEqual(sorted((c["type"], c["to"][0]) for c in chans), [("email", "me@example.test"), ("sms", "+447700900123")])
        self.assertEqual(chans[0]["host"], "127.0.0.1")  # settings come from the configured channel


if __name__ == "__main__":
    unittest.main()
