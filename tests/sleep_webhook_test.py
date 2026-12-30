import importlib.util
import unittest
from pathlib import Path
from unittest.mock import patch
from zoneinfo import ZoneInfo


path = Path(__file__).resolve().parents[1] / "sleep-webhook" / "server.py"
spec = importlib.util.spec_from_file_location("sleep_webhook", path)
sleep_webhook = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sleep_webhook)


class SleepWebhookTest(unittest.TestCase):
    def test_short_nap_creates_an_independent_entry(self):
        calls = []

        def api(method, resource, body=None):
            calls.append((method, resource, body))
            return {}

        with patch.object(sleep_webhook, "api", side_effect=api), \
                patch.object(sleep_webhook, "TIMEZONE", ZoneInfo("UTC")), \
                patch.object(sleep_webhook, "MIN_SLEEP_MINUTES", 1), \
                patch("builtins.print"):
            sleep_webhook.log_sleep(1761926400, 1761928200, 0)

        self.assertEqual(len(calls), 1)
        method, resource, entry = calls[0]
        self.assertEqual((method, resource), ("POST", "sleep"))
        self.assertEqual(entry["sleep_duration_minutes"], 30)
        self.assertNotIn("notes", entry)
        self.assertNotIn("restedness", entry)

if __name__ == "__main__":
    unittest.main()
