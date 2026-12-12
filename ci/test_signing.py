"""Release mode must fail before invoking the compiler without a usable key."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


class SigningTests(unittest.TestCase):
    def test_bad_release_inputs_never_reach_compiler(self):
        for tag, key in [("v1.4.3", ""), ("v1.4.3", "!!!"), ("v1.4.3", "ZmFrZQ=="), ("", "")]:
            with self.subTest(tag=tag, key=key), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                shutil.copyfile("manifest.xml", root / "manifest.xml")
                shutil.copytree("source", root / "source")
                shutil.copytree("ci", root / "ci")
                compiler = root / "monkeyc"
                compiler.write_text("#!/bin/sh\ntouch compiled\nexit 0\n")
                compiler.chmod(0o700)
                env = dict(os.environ, CIQ_DEVELOPER_KEY_BASE64=key, TMPDIR=tmp,
                           PATH=tmp + os.pathsep + os.environ["PATH"])
                result = subprocess.run(["bash", "ci/export.sh", "release", tag],
                                        cwd=tmp, capture_output=True, env=env, timeout=10)
                self.assertNotEqual(result.returncode, 0)
                self.assertFalse((root / "compiled").exists())
                self.assertFalse((root / "dist").exists())
                self.assertFalse(list(root.rglob("*.der")))
                self.assertEqual((root / "manifest.xml").read_bytes(), Path("manifest.xml").read_bytes())
