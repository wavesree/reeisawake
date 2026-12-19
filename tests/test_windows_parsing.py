"""Windows adapter: parsing tests run everywhere; the live tests run only on Windows (CI windows-latest)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(__file__))
from test_reeisawake import Base  # noqa: E402

POWERCFG = """Subgroup GUID: 4f971e89-eebd-4455-a8de-9e59040e7347  (Power buttons and lid)
    Power Setting GUID: 5ca83367-6e45-459f-a27b-476b1d01c936  (Lid close action)
      Possible Setting Index: 000
      Possible Setting Friendly Name: Do nothing
    Current AC Power Setting Index: 0x00000001
    Current DC Power Setting Index: 0x00000002
"""
ARP = """
Interface: 192.168.1.23 --- 0x7
  Internet Address      Physical Address      Type
  192.168.1.1           a0-b1-c2-d3-e4-f5     dynamic
  192.168.1.255         ff-ff-ff-ff-ff-ff     static
  224.0.0.22            01-00-5e-00-00-16     static
"""


class TestWindowsParsing(Base):
    def test_powercfg(self):
        self.assertEqual(self.r.parse_powercfg_lid(POWERCFG), (1, 2))
        self.assertEqual(self.r.parse_powercfg_lid("nothing"), (None, None))

    def test_arp(self):
        self.assertEqual(self.r.parse_windows_arp(ARP), {"192.168.1.1": "a0:b1:c2:d3:e4:f5"})


@unittest.skipUnless(sys.platform == "win32", "Windows only")
class TestWindowsLive(Base):
    def setUp(self):
        super().setUp()
        self.r.use_windows_adapter(vars(self.r))   # undo the fake battery from Base

    def test_sensors(self):
        b = self.r.battery()
        self.assertIn("on_ac", b)
        self.assertGreaterEqual(self.r.idle_seconds(), 0)
        self.assertIsInstance(self.r.claude_app_open(), bool)

    def test_hold_release_restores_lid_action(self):
        before = self.r.win_lid_action()
        if before == (None, None):
            self.skipTest("this machine has no lid setting (a server)")
        self.r.hold(self.r.load_config(), "test")
        self.assertEqual(self.r.win_lid_action(), (0, 0))
        self.assertTrue(self.r.holding())
        self.r.release("test")
        self.assertEqual(self.r.win_lid_action(), before)
        self.assertFalse(self.r.holding())

    def test_audit_lock_works(self):
        self.r.audit("windows_test")
        ok, n, _ = self.r.verify_audit()
        self.assertTrue(ok)


class TestWindowsHoldLogic(Base):
    """Runs everywhere: a pretend powercfg proves the user's own lid setting is always put back."""

    def test_restores_original_lid_action(self):
        r = self.r
        state = {"ac": 1, "dc": 3, "calls": []}

        def fake_run(cmd, timeout=10):
            state["calls"].append(cmd)
            if cmd[:2] == ["powercfg", "/query"]:
                return 0, "Current AC Power Setting Index: 0x%08x\nCurrent DC Power Setting Index: 0x%08x\n" % (
                    state["ac"], state["dc"])
            if cmd[1] == "/setacvalueindex":
                state["ac"] = int(cmd[-1])
            if cmd[1] == "/setdcvalueindex":
                state["dc"] = int(cmd[-1])
            return 0, ""
        r.run = fake_run
        r.win_execution_state = lambda system, display=False: True
        r.win_hold(r.load_config(), "test")
        self.assertEqual((state["ac"], state["dc"]), (0, 0))
        r.win_hold(r.load_config(), "test")          # holding twice must not forget the original
        r.win_release("test")
        self.assertEqual((state["ac"], state["dc"]), (1, 3))
        self.assertFalse(r.holding())


class TestWindowsScripts(Base):
    def test_installer_hooks_agent_apps_stub_and_daemon_stop(self):
        import pathlib
        root = pathlib.Path(__file__).resolve().parent.parent
        inst = (root / "windows/install.ps1").read_text()
        un = (root / "windows/uninstall.ps1").read_text()
        tray = (root / "windows/tray.ps1").read_text()
        for needle in ("setup-hooks", "agent-apps on", "Microsoft Store stub", "Stop-Process"):
            self.assertIn(needle, inst)
        self.assertIn("remove-hooks", un)
        self.assertIn("Ready for agents?", tray)
        self.assertNotIn("Ready for Claude?", tray)

    def test_ready_all_agents_and_telegram_pairing(self):
        r = self.r
        r.is_online = lambda: True
        r.claude_app_open = lambda: False
        r.agent_apps_open = lambda: ["Muse"]
        r.holding = lambda: True
        self.assertTrue(r.ready_check(r.load_config())["ready"])
        good = {"message": {"chat": {"id": 5, "type": "private"}, "from": {"id": 9}, "text": "123456"}}
        self.assertEqual(r.telegram_pair_accept(good, "123456"), ("5", "9"))
        group = {"message": {"chat": {"id": 5, "type": "group"}, "from": {"id": 9}, "text": "123456"}}
        self.assertIsNone(r.telegram_pair_accept(group, "123456"))
        self.assertIsNone(r.telegram_pair_accept(good, "000000"))
