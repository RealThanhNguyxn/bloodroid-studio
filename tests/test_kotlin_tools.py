import hashlib
from io import BytesIO
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import kotlin_tools as tools


class KotlinToolsTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        env = patch.dict(os.environ, HOME=tmp.name, XDG_DATA_HOME=str(self.home / "user data"))
        env.start()
        self.addCleanup(env.stop)
        pin = hashlib.sha256(b"data").hexdigest()
        artifacts = patch.object(tools, "_ARTIFACTS", (("com.example", "compiler", "1", 4, pin),))
        artifacts.start()
        self.addCleanup(artifacts.stop)
        self.jar = tools.jars()["compiler"]

    @patch("kotlin_tools.urlopen")
    def test_setup_cache_and_repair(self, fetch):
        fetch.side_effect = lambda *a, **kw: BytesIO(b"data")
        self.assertFalse(tools.ready())
        fetch.assert_not_called()
        self.assertTrue(tools.install()["ok"])
        self.assertTrue(tools.ready())
        self.assertTrue(self.jar.is_relative_to(self.home / "user data/bloodroid-studio"))
        self.assertTrue(tools.install()["ok"])
        fetch.assert_called_once_with(
            "https://repo.maven.apache.org/maven2/com/example/compiler/1/compiler-1.jar", timeout=45)
        self.jar.write_bytes(b"fake")
        self.assertFalse(tools.ready())
        self.assertTrue(tools.install()["ok"])
        self.assertEqual(fetch.call_count, 2)
        self.assertEqual(self.jar.read_bytes(), b"data")

    @patch("kotlin_tools.urlopen")
    def test_download_failure_leaves_no_partial_jar(self, fetch):
        for body in (b"", b"fake", b"longer"):
            with self.subTest(body=body):
                fetch.return_value = BytesIO(body)
                self.assertFalse(tools.install()["ok"])
                self.assertFalse(tools.ready())
                self.assertEqual(list(self.jar.parent.iterdir()), [])
        fetch.side_effect = TimeoutError("network timeout")
        self.assertIn("network timeout", tools.install()["log"])
        self.assertFalse(self.jar.exists())

    def test_home_fallback(self):
        os.environ["XDG_DATA_HOME"] = "relative"
        self.assertTrue(tools.jars()["compiler"].is_relative_to(self.home / ".local/share/bloodroid-studio"))
