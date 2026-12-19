"""install.sh must survive "curl ... | bash" from $HOME.

Regression: piped into bash, $0 is "bash", so the script treated $HOME as its
source folder and tried to install ~/reeisawake (a folder) as the program,
failing with "Inappropriate file type or format". It must instead download a
clean copy, leave ~/reeisawake untouched, and move wrong-type paths that block
~/.reeisawake aside as dated backups rather than deleting them.
"""
import os
import pathlib
import subprocess
import tarfile
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
INSTALL = (ROOT / "install.sh").read_text()


def run(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, text=True, timeout=60, **kw)


class PipedInstall(unittest.TestCase):
    def simulate(self, home_setup):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        base = pathlib.Path(tmp.name)
        home, fakebin, pkg = base / "home", base / "bin", base / "pkg"
        (pkg / "reeisawake-main").mkdir(parents=True)
        home.mkdir(); fakebin.mkdir()
        (pkg / "reeisawake-main" / "install.sh").write_text(
            '#!/bin/bash\necho ran > "$HOME/installed-marker.txt"\n')
        tarball = base / "reeisawake.tar.gz"
        with tarfile.open(tarball, "w:gz") as tar:
            tar.add(pkg / "reeisawake-main", arcname="reeisawake-main")
        (fakebin / "uname").write_text("#!/bin/bash\necho Darwin\n")
        (fakebin / "curl").write_text(
            '#!/bin/bash\nwhile [[ $# -gt 0 ]]; do\n'
            '  if [[ "$1" == "-o" ]]; then cp "%s" "$2"; exit 0; fi; shift\ndone\nexit 1\n'
            % tarball)
        for f in ("uname", "curl"):
            os.chmod(fakebin / f, 0o755)
        home_setup(home)
        env = dict(os.environ, HOME=str(home),
                   PATH=str(fakebin) + os.pathsep + os.environ["PATH"])
        env.pop("REEISAWAKE_BOOTSTRAPPED", None)
        with open(ROOT / "install.sh", "rb") as script:
            result = subprocess.run(["bash"], stdin=script, cwd=home, env=env,
                                    capture_output=True, text=True, timeout=60)
        return home, result

    def test_reeisawake_folder_in_home_is_left_alone(self):
        def setup(home):
            (home / "reeisawake").mkdir()
            (home / "reeisawake" / "important.txt").write_text("keep me")
        home, result = self.simulate(setup)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual((home / "installed-marker.txt").read_text().strip(), "ran")
        self.assertEqual((home / "reeisawake" / "important.txt").read_text(), "keep me")

    def test_reeisawake_file_in_home_is_left_alone(self):
        def setup(home):
            (home / "reeisawake").write_text("keep me")
        home, result = self.simulate(setup)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual((home / "reeisawake").read_text(), "keep me")

    def test_dot_reeisawake_file_is_moved_aside_not_deleted(self):
        def setup(home):
            (home / ".reeisawake").write_text("old stuff")
        home, result = self.simulate(setup)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        backups = list(home.glob(".reeisawake.backup-*"))
        self.assertEqual(len(backups), 1)
        self.assertEqual(backups[0].read_text(), "old stuff")


class MoveAside(unittest.TestCase):
    def test_moves_file_and_folder_keeping_contents(self):
        start = INSTALL.index("# move-aside-begin")
        end = INSTALL.index("# move-aside-end")
        helper = INSTALL[start:end]
        with tempfile.TemporaryDirectory() as tmp:
            target_file = pathlib.Path(tmp) / "bin"
            target_file.write_text("data")
            target_dir = pathlib.Path(tmp) / "reeisawake"
            target_dir.mkdir()
            (target_dir / "x.txt").write_text("data")
            script = ("warn() { echo \"$*\"; }\n" + helper +
                      '\nmove_aside "$1"\nmove_aside "$2"\nmove_aside "$3"\n')
            result = run(["bash", "-c", script, "bash",
                          str(target_file), str(target_dir),
                          str(pathlib.Path(tmp) / "missing")])
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            self.assertFalse(target_file.exists())
            self.assertFalse(target_dir.exists())
            self.assertEqual(len(list(pathlib.Path(tmp).glob("bin.backup-*"))), 1)
            moved = list(pathlib.Path(tmp).glob("reeisawake.backup-*"))
            self.assertEqual((moved[0] / "x.txt").read_text(), "data")


if __name__ == "__main__":
    unittest.main()
