import hashlib, hmac, json, os, unittest
from unittest.mock import patch

import notify

BASE = "https://example.test/"


def cat():
    return {
        "releases": {
            "os-12.11.0": {"id": "os-12.11.0", "product": "os", "label": "12.11.0", "date": "2026-12-03", "kind": "major", "lts": False, "url": "u"},
            "os-12.8.4-lts-pr3": {"id": "os-12.8.4-lts-pr3", "product": "os", "label": "12.8.4 LTS PR 3", "date": "2026-11-13", "kind": "hotfix", "lts": True},
            "imc-1.1.0": {"id": "imc-1.1.0", "product": "imc", "version": "1.1.0", "date": "2026-11-27"},
        },
        "advisories": {
            "ISN 2026-52": {"id": "ISN 2026-52", "title": "WebKit", "severity": "Critical", "score": 10.0, "products": ["os"],
                            "published": "2026-12-01", "updated": "2026-12-01", "cves": ["CVE-1"],
                            "targets": [{"label": "12.11.0 PR 1", "announced": True}]},
            "ISN 2026-49": {"id": "ISN 2026-49", "title": "NoisyTCP", "severity": "Medium", "score": 5.9, "products": ["os"],
                            "published": "2026-11-18", "updated": "2026-12-03", "cves": [], "targets": []},
        },
    }


class NotifyTest(unittest.TestCase):
    def test_nothing_new_when_state_matches(self):
        c = cat()
        self.assertEqual(notify.diff(c, notify.snapshot(c), BASE), [])

    def test_new_release_app_and_notice_events(self):
        c = cat()
        state = notify.snapshot(c)
        state["releases"] = ["os-12.8.4-lts-pr3"]
        del state["advisories"]["ISN 2026-52"]
        ev = {e["id"]: e for e in notify.diff(c, state, BASE)}
        self.assertEqual(ev["os-12.11.0"]["type"], "release")
        self.assertEqual(ev["imc-1.1.0"]["type"], "app")
        self.assertEqual(ev["ISN 2026-52"]["type"], "isn")
        self.assertIn("12.11.0 PR 1 (announced)", ev["ISN 2026-52"]["summary"])
        self.assertEqual(ev["os-12.11.0"]["url"], BASE + "release.html?id=os-12.11.0")

    def test_updated_notice_is_an_update_event(self):
        c = cat()
        state = notify.snapshot(c)
        state["advisories"]["ISN 2026-49"] = "2026-11-18"
        [e] = notify.diff(c, state, BASE)
        self.assertEqual((e["id"], e["type"]), ("ISN 2026-49", "isn-update"))

    def test_lts_builds_count_as_the_lts_product(self):
        c = cat()
        state = notify.snapshot(c)
        state["releases"] = []
        ev = {e["id"]: e for e in notify.diff(c, state, BASE)}
        self.assertTrue(notify.matches(ev["os-12.8.4-lts-pr3"], {"products": ["lts"]}))
        self.assertFalse(notify.matches(ev["os-12.11.0"], {"products": ["lts"]}))

    def test_filters(self):
        crit = {"type": "isn", "products": ["os"], "severity": "critical", "score": 10.0}
        med = {"type": "isn", "products": ["os"], "severity": "medium", "score": 5.9}
        self.assertTrue(notify.matches(crit, {"minSeverity": "high"}))
        self.assertFalse(notify.matches(med, {"minSeverity": "High"}))
        self.assertFalse(notify.matches(med, {"minScore": 7}))
        self.assertFalse(notify.matches(crit, {"products": ["ums"]}))
        rel = {"type": "release", "product": "ums", "kind": "patch"}
        self.assertFalse(notify.matches(rel, {"kinds": ["major"]}))
        self.assertTrue(notify.matches(rel, {}))

    def test_plan_merges_subscriptions_per_channel_without_duplicates(self):
        events = [{"type": "isn", "id": "A", "products": ["os"], "severity": "critical", "date": "1"},
                  {"type": "release", "id": "B", "product": "os", "kind": "major", "date": "2"}]
        config = {"channels": {"x": {"type": "slack"}, "y": {"type": "ntfy"}},
                  "subscriptions": [{"channels": ["x"]}, {"filter": {"events": ["isn"]}, "channels": ["x", "y"]}]}
        out = {name: [e["id"] for e in ev] for name, _, ev in notify.plan(events, config)}
        self.assertEqual(out, {"x": ["A", "B"], "y": ["A"]})

    def test_env_expansion_and_missing_secret_is_reported(self):
        with patch.dict(os.environ, {"HOOK": "https://hooks.test/1"}, clear=False):
            c = notify.expand_env({"type": "slack", "webhook": "${HOOK}"})
        self.assertEqual(c["webhook"], "https://hooks.test/1")
        self.assertEqual(notify.check_channel("s", {"type": "slack", "webhook": ""}), ["s: missing webhook"])
        self.assertTrue(notify.check_channel("w", {"type": "whatsapp", "provider": "meta", "to": ["1"]}))
        self.assertTrue(notify.check_channel("q", {"type": "pager"}))

    def test_short_text_is_capped(self):
        ev = [{"title": "T" * 100, "summary": "s", "url": "u"}] * 50
        self.assertLessEqual(len(notify.short_text(ev, 300)), 300)

    def test_webhook_signature(self):
        sent = {}
        def fake(url, body, headers):
            sent.update(url=url, body=body, headers=headers)
        with patch.object(notify, "http", fake):
            notify.send_webhook({"url": "https://h.test", "secret": "k"}, [{"id": "A"}])
        expected = "sha256=" + hmac.new(b"k", sent["body"], hashlib.sha256).hexdigest()
        self.assertEqual(sent["headers"]["X-IGEL-Signature"], expected)
        self.assertEqual(json.loads(sent["body"])["events"], [{"id": "A"}])

    def test_twilio_whatsapp_prefixes_numbers(self):
        calls = []
        with patch.object(notify, "http", lambda url, data, headers, form: calls.append(data)):
            notify.send_whatsapp({"accountSid": "AC1", "authToken": "t", "from": "+1", "to": ["+2"]}, [{"title": "x", "summary": "y", "url": "z"}])
        self.assertEqual((calls[0]["From"], calls[0]["To"]), ("whatsapp:+1", "whatsapp:+2"))


if __name__ == "__main__":
    unittest.main()
