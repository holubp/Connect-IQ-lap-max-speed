"""Exercise the actual release step without GitHub credentials or a network call."""
from hashlib import sha256
from pathlib import Path
import subprocess
import tempfile
import textwrap
import unittest


class PublishTests(unittest.TestCase):
    def test_release_requires_checksum_and_exact_tag_commit(self):
        workflow = Path(".github/workflows/connect-iq.yml").read_text()
        step = workflow.split("- name: Verify tag and attach package and checksum\n", 1)[1]
        script = textwrap.dedent(step.split("run: |\n", 1)[1].split("\n      - ", 1)[0])
        # The short tags/TAG lookup can return 422 for an annotated tag.
        mock = """
            gh() {
                if [[ $1 == api ]]; then
                    [[ $2 == repos/test/repo/commits/refs%2Ftags%2Fv1.5.0 ]] || return 1
                    echo "$RESOLVED"
                    return "$API_STATUS"
                fi
                [[ $1 == release && $2 == create && $3 == v1.5.0 ]] || return 1
                [[ " $* " == *" --verify-tag "* ]] || return 1
                touch published
            }
        """
        commit = "a" * 40
        for case in ("valid", "moved", "missing", "bad checksum"):
            with self.subTest(case=case), tempfile.TemporaryDirectory() as tmp:
                package = Path(tmp, "LapMaxSpeed-1.5.0.iq")
                package.write_bytes(b"test package")
                digest = sha256(package.read_bytes()).hexdigest()
                Path(tmp, package.name + ".sha256").write_text(f"{digest}  {package.name}\n")
                if case == "bad checksum":
                    package.write_bytes(b"changed")
                env = dict(GITHUB_REPOSITORY="test/repo", GITHUB_SHA=commit,
                           RELEASE_TAG="v1.5.0", RESOLVED="b" * 40 if case == "moved" else commit,
                           API_STATUS="1" if case == "missing" else "0")
                result = subprocess.run(["bash", "-ec", mock + script], cwd=tmp, env=env,
                                        capture_output=True, text=True, timeout=10)
                self.assertEqual(result.returncode == 0, case == "valid", result.stderr)
                self.assertEqual(Path(tmp, "published").exists(), case == "valid")
