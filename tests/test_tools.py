import os
from pathlib import Path
import sys
import tempfile
import time
import unittest
from unittest.mock import Mock, patch

from studio_tools import Job, Tools


class ToolTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        env = patch.dict(os.environ, XDG_DATA_HOME=tmp.name)
        env.start()
        self.addCleanup(env.stop)
        self.tools = Tools()
        self.addCleanup(self.tools.close)

    def test_network_and_license_gate(self):
        with self.assertRaises(ValueError):
            self.tools.terms({})
        with self.assertRaises(ValueError):
            self.tools.install(dict(component="kotlin"))
        with self.assertRaises(ValueError):
            self.tools.install(dict(component="shell", network=True))
        mock = Mock()
        mock.license_text.return_value = "a" * 40000
        with patch.dict(sys.modules, tool_setup=mock):
            terms = self.tools.terms(dict(network=True))
        self.assertEqual(len(terms["text"]), 40000)
        request = dict(component="gradle", network=True, review=terms["review"])
        with patch.object(self.tools.download, "start") as run:
            for key in ("acceptSDK", "acceptDownload"):
                with self.assertRaises(ValueError):
                    self.tools.install(request)
                request[key] = True
            run.assert_not_called()
            self.tools.install(request)
            run.assert_called_once()
            with self.assertRaises(ValueError):
                self.tools.install(request)

    def wait(self, job):
        deadline = time.monotonic() + 4
        while job.snapshot()["active"] and time.monotonic() < deadline:
            time.sleep(0.01)
        self.assertFalse(job.snapshot()["active"])
        return job.snapshot()

    def test_cancel_retry_and_failure(self):
        job = self.tools.download
        job.start("test", [sys.executable, "-c", "import time; time.sleep(30)"], Path.cwd())
        with self.assertRaises(ValueError):
            job.start("second", [], Path.cwd())
        job.cancel()
        self.assertIn("Cancelled", self.wait(job)["log"])
        job.start("test", [sys.executable, "-c", "print('failed'); exit(1)"], Path.cwd())
        self.assertFalse(self.wait(job)["ok"])
        job.start("test", [sys.executable, "-c", "print('a' * 40000)"], Path.cwd())
        self.assertTrue(self.wait(job)["ok"])
        self.assertEqual(len(job.snapshot()["log"]), 32768)
