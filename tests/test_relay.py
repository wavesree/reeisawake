"""Relay Remote + reopen-agent tests. Run: python3 -m unittest tests.test_relay"""
import importlib.machinery
import importlib.util
import json
import os
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "..", "reeisawake")
VECTORS = os.path.join(HERE, "..", "relay", "test-vectors.json")
sys.path.insert(0, os.path.join(HERE, "..", "relay", "selfhost"))


def load(home):
    os.environ["REEISAWAKE_HOME"] = os.path.join(home, ".reeisawake")
    os.environ["HOME"] = home
    loader = importlib.machinery.SourceFileLoader("reeisawake_relay_mod", SCRIPT)
    spec = importlib.util.spec_from_loader("reeisawake_relay_mod", loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.r = load(self.tmp.name)
        self.r.ensure_dirs()
        self.r.battery = lambda: {"pct": 80, "on_ac": False}
        self.r.play_sound = lambda cfg, kind: None
        self.secret = bytes(range(32))

    def tearDown(self):
        self.tmp.cleanup()


class TestVectors(Base):
    def test_shared_vectors(self):
        v = json.load(open(VECTORS))
        keys = self.r.relay_derive(bytes.fromhex(v["secret_hex"]))
        self.assertEqual(keys["room_id"], v["hkdf"]["room_id"])
        for name in ("relay_auth", "c2h_enc", "c2h_mac", "h2c_enc", "h2c_mac"):
            self.assertEqual(keys[name].hex(), v["hkdf"][name + "_hex"], name)
        for env in v["envelopes"]:
            sender = self.r.RelaySender(bytes.fromhex(v["secret_hex"]), env["dir"])
            wire = sender.seal(env["type"], env["body"], at=env["now"],
                               nonce=bytes.fromhex(env["nonce_hex"]),
                               msg_id=bytes.fromhex(env["id_hex"]))
            self.assertEqual(wire, env["wire"], env["type"])


class TestEnvelope(Base):
    def pair(self):
        return (self.r.RelaySender(self.secret, "c2h"),
                self.r.RelayReceiver(self.secret, "c2h"))

    def test_roundtrip_and_sensitive_live(self):
        s, recv = self.pair()
        wire = s.seal("open_agent", {"agent": "claude"}, at=1000)
        self.assertEqual(wire["q"], "live")
        self.assertEqual(wire["exp"], 1060)
        inner = recv.open(wire, at=1001)
        self.assertEqual(inner["body"], {"agent": "claude"})

    def test_forgery_rejected(self):
        s, recv = self.pair()
        wire = s.seal("allow", {"request_id": "latest"}, at=1000)
        for field in ("ct", "tag", "nonce"):
            bad = dict(wire)
            bad[field] = ("A" if bad[field][0] != "A" else "B") + bad[field][1:]
            with self.assertRaises(self.r.RelayReject):
                recv.open(bad, at=1001)
        # A relay with only the room ID and relay-auth key cannot forge.
        keys = self.r.relay_derive(self.secret)
        stranger = self.r.RelaySender(bytes([9]) * 32, "c2h")
        forged = stranger.seal("allow", {"request_id": "latest"}, at=1000)
        forged["room"] = keys["room_id"]
        with self.assertRaises(self.r.RelayReject):
            recv.open(forged, at=1001)

    def test_replay_expiry_dedupe(self):
        s, recv = self.pair()
        wire = s.seal("command", {"name": "status"}, at=1000)
        recv.open(wire, at=1001)
        with self.assertRaises(self.r.RelayReject):   # same envelope again
            recv.open(wire, at=1002)
        wire2 = s.seal("command", {"name": "status"}, at=1000)
        with self.assertRaises(self.r.RelayReject):   # expired
            recv.open(wire2, at=2000)
        wire3 = s.seal("allow", {"request_id": "latest"}, at=1000)
        wire3["q"] = "queue"                          # sensitive must be live
        with self.assertRaises(self.r.RelayReject):
            recv.open(wire3, at=1001)

    def test_extra_outer_field_rejected(self):
        s, recv = self.pair()
        wire = s.seal("command", {"name": "status"}, at=1000)
        wire["path"] = "/etc/passwd"
        with self.assertRaises(self.r.RelayReject):
            recv.open(wire, at=1001)

    def test_persistent_counters(self):
        state = {"send_ctr": 0, "recv_ctr": 0, "seen": {}}
        sender = self.r.RelaySender(self.secret, "c2h", 0,
                                    on_counter=lambda c: state.update(send_ctr=c))
        wire = sender.seal("command", {"name": "status"}, at=1000)
        self.assertEqual(state["send_ctr"], 1)
        recv = self.r.RelayReceiver(
            self.secret, "c2h", 0, {},
            on_state=lambda ctr, seen: state.update(recv_ctr=ctr, seen=seen))
        recv.open(wire, at=1001)
        # A restarted receiver with the saved state still refuses replay.
        recv2 = self.r.RelayReceiver(self.secret, "c2h", state["recv_ctr"], state["seen"])
        with self.assertRaises(self.r.RelayReject):
            recv2.open(wire, at=1002)
        sender2 = self.r.RelaySender(self.secret, "c2h", state["send_ctr"])
        self.assertEqual(sender2.seal("command", {"name": "status"}, at=1003)["exp"], 1303)
        self.assertEqual(sender2.counter, 2)


class TestDispatch(Base):
    def dispatch(self, msg_type, body):
        return self.r.relay_dispatch(self.r.load_config(),
                                     {"type": msg_type, "body": body, "id": "a" * 32})

    def test_open_agent_extra_fields_rejected(self):
        for body in ({"agent": "claude", "path": "/Applications/Calculator.app"},
                     {"agent": "claude", "args": ["--danger"]},
                     {"agent": "calculator"}, {"agent": "../Claude"}, {}):
            ack = self.dispatch("open_agent", body)
            self.assertFalse(ack["ok"], body)
            self.assertEqual(ack["reason"], "bad_body", body)

    def test_unknown_command_and_arg_rejected(self):
        self.assertEqual(self.dispatch("command", {"name": "shell", "arg": "id"})["reason"],
                         "unknown_command")
        self.assertEqual(self.dispatch("command", {"name": "status", "arg": "x"})["reason"],
                         "bad_body")
        self.assertEqual(self.dispatch("command", {"name": "unpanic"})["reason"],
                         "unknown_command")

    def test_panic_blocks_open_and_sensitive(self):
        self.r.write_json(self.r.LOCKDOWN_FLAG, {"since": time.time(), "via": "test"})
        ack = self.dispatch("open_agent", {"agent": "claude"})
        self.assertEqual((ack["ok"], ack["result"], ack["reason"]),
                         (False, "failed", "panic"))
        self.assertEqual(self.dispatch("command", {"name": "sleep"})["reason"], "panic")
        self.assertEqual(self.dispatch("allow", {"request_id": "latest"})["reason"], "panic")

    def test_telegram_open_allowlist(self):
        cfg = self.r.load_config()
        self.assertIn("/open claude", self.r.handle_command(cfg, "/open calculator", "telegram"))
        self.assertIn("/open claude", self.r.handle_command(cfg, "/open", "telegram"))
        self.assertIn("/open claude", self.r.handle_command(cfg, "/open claude extra", "telegram"))
        with mock.patch.object(self.r, "open_agent", return_value=("opened", None)) as m:
            reply = self.r.handle_command(cfg, "/open grok", "telegram")
        m.assert_called_once_with("grok", via="telegram")
        self.assertIn("Opened Grok Build", reply)


class TestOpenAgent(Base):
    def setUp(self):
        super().setUp()
        self.r.IS_MAC = True
        self.r.IS_WINDOWS = False

    def test_not_installed_and_already_open(self):
        with mock.patch.object(self.r, "_agent_already_open", return_value=False), \
             mock.patch.object(self.r, "_mac_agent_app_path", return_value=(None, None)):
            self.assertEqual(self.r.open_agent("muse"), ("not_installed", None))
        with mock.patch.object(self.r, "_agent_already_open", return_value=True):
            self.assertEqual(self.r.open_agent("claude"), ("already_open", None))

    def test_identity_mismatch_launches_nothing(self):
        with mock.patch.object(self.r, "_agent_already_open", return_value=False), \
             mock.patch.object(self.r, "_mac_agent_app_path",
                               return_value=(None, "identity_mismatch")), \
             mock.patch.object(self.r, "run") as run:
            self.assertEqual(self.r.open_agent("claude"), ("failed", "identity_mismatch"))
            run.assert_not_called()

    def test_signature_check_decides_identity(self):
        with tempfile.TemporaryDirectory() as d:
            os.makedirs(os.path.join(d, "Grok Build.app"))
            with mock.patch.object(self.r, "HOME", d), \
                 mock.patch.object(self.r.os.path, "isdir",
                                   side_effect=lambda p: p == os.path.join(d, "Applications", "Grok Build.app")), \
                 mock.patch.object(self.r, "run", return_value=(0, "")) as run:
                self.assertEqual(self.r._mac_agent_app_path("grok"),
                                 (os.path.join(d, "Applications", "Grok Build.app"), None))
            cmd = run.call_args[0][0]
            self.assertEqual(cmd[:4], ["/usr/bin/codesign", "--verify", "--strict", "-R"])
            self.assertIn('identifier "com.todesktop.230313mzl4w4u92"', cmd[4])
            self.assertIn('leaf[subject.OU] = "VDXQ22DGB9"', cmd[4])
            with mock.patch.object(self.r, "HOME", d), \
                 mock.patch.object(self.r.os.path, "isdir",
                                   side_effect=lambda p: p == os.path.join(d, "Applications", "Grok Build.app")), \
                 mock.patch.object(self.r, "run", return_value=(3, "failed requirement")):
                self.assertEqual(self.r._mac_agent_app_path("grok"), (None, "identity_mismatch"))

    def test_signature_ids_are_safe_literals(self):
        for agent, app in self.r.OPEN_AGENT_APPS.items():
            self.assertTrue(app["mac_ids"], agent)
            for bundle_id, team in app["mac_ids"]:
                self.assertRegex(bundle_id, r"^[A-Za-z0-9.-]+$")
                self.assertRegex(team, r"^[A-Z0-9]{10}$")
        with mock.patch.object(self.r, "run") as run:
            self.assertFalse(self.r._mac_signature_ok("/x.app", [('a" or 1', "Q6L2SF6YDW")]))
            run.assert_not_called()

    def test_launch_uses_fixed_path_no_shell(self):
        calls = []
        state = {"open": False}
        def fake_run(cmd, timeout=10):
            calls.append(cmd)
            state["open"] = True
            return 0, ""
        with mock.patch.object(self.r, "_agent_already_open",
                               side_effect=lambda a: state["open"]), \
             mock.patch.object(self.r, "_mac_agent_app_path",
                               return_value=("/Applications/Claude.app", None)), \
             mock.patch.object(self.r, "run", side_effect=fake_run):
            self.assertEqual(self.r.open_agent("claude"), ("opened", None))
        self.assertEqual(calls, [["/usr/bin/open", "-g", "/Applications/Claude.app"]])

    def test_rate_limit(self):
        for _ in range(3):
            self.assertTrue(self.r._open_agent_rate_ok("claude"))
        self.assertFalse(self.r._open_agent_rate_ok("claude"))
        self.assertTrue(self.r._open_agent_rate_ok("grok"))

    def test_windows_linux_honest(self):
        self.r.IS_MAC = False
        self.r.IS_WINDOWS = True
        with mock.patch.object(self.r, "_agent_already_open", return_value=False):
            self.assertEqual(self.r.open_agent("codex"),
                             ("not_installed", "unsupported_on_windows"))
            self.assertEqual(self.r.open_agent("muse"),
                             ("not_installed", "unsupported_on_windows"))
        self.r.IS_WINDOWS = False
        with mock.patch.object(self.r, "_agent_already_open", return_value=False):
            self.assertEqual(self.r.open_agent("claude"),
                             ("not_installed", "unsupported_platform"))


class TestDefaultRelay(Base):
    def test_free_default_relay_ships(self):
        cfg = self.r.load_config()
        self.assertFalse(cfg["relay"]["enabled"])   # until Pair phone
        self.assertEqual(cfg["relay"]["urls"], [])  # no custom relay stored
        self.assertEqual(self.r.RELAY_DEFAULT_URLS,
                         ["https://reeisawake-relay.rreemaaawad.workers.dev"])
        rc = self.r.relay_config(cfg)
        self.assertTrue(rc["using_default"])
        self.assertEqual(rc["urls"], self.r.RELAY_DEFAULT_URLS)
        self.assertFalse(self.r.relay_active(cfg))  # not paired yet

    def test_custom_relay_wins_over_default(self):
        cfg = self.r.load_config()
        cfg["relay"] = {"enabled": True, "urls": ["https://relay.example"],
                        "pairings": [], "own_server": True}
        rc = self.r.relay_config(cfg)
        self.assertFalse(rc["using_default"])
        self.assertEqual(rc["urls"], ["https://relay.example"])
        self.assertTrue(rc["own_server"])

    def test_sovereign_blocks_default_allows_own(self):
        cfg = self.r.load_config()
        cfg["sovereign_mode"] = True
        cfg["relay"] = {"enabled": True, "urls": [], "pairings": [],
                        "own_server": False}
        self.assertFalse(self.r.channel_allowed(cfg, "relay"))
        cfg["relay"] = {"enabled": True, "urls": ["https://relay.example"],
                        "pairings": [], "own_server": True}
        self.assertTrue(self.r.channel_allowed(cfg, "relay"))
        # Even marked own, the public default host stays blocked.
        cfg["relay"] = {"enabled": True,
                        "urls": ["https://reeisawake-relay.rreemaaawad.workers.dev"],
                        "pairings": [], "own_server": True}
        self.assertFalse(self.r.channel_allowed(cfg, "relay"))

    def test_enable_no_address_uses_default(self):
        import io
        from contextlib import redirect_stdout
        with redirect_stdout(io.StringIO()):
            self.assertEqual(self.r.cmd_relay(["enable"]), 0)
        cfg = self.r.load_config()
        self.assertTrue(cfg["relay"]["enabled"])
        self.assertEqual(cfg["relay"]["urls"], [])  # default not stored as custom
        self.assertTrue(self.r.relay_config(cfg)["using_default"])

    def test_pair_flow_pairs_through_default(self):
        with mock.patch.object(self.r, "relay_register_room", return_value="{}"):
            cfg = self.r.ensure_relay_pairing(self.r.load_config())
        rc = self.r.relay_config(cfg)
        self.assertTrue(rc["enabled"])
        self.assertEqual(len(rc["pairings"]), 1)
        self.assertTrue(self.r.relay_active(cfg))
        link = self.r.remote_link({**cfg, "ntfy": {**cfg["ntfy"], "topic": "topic12345"}})
        self.assertIn("#t=topic12345", link)
        self.assertIn("&r=", link)
        self.assertIn("relay=https%3A%2F%2Freeisawake-relay.rreemaaawad.workers.dev", link)
        # Pairing again reuses the same controller, no duplicates.
        with mock.patch.object(self.r, "relay_register_room", return_value="{}"):
            cfg2 = self.r.ensure_relay_pairing(self.r.load_config())
        self.assertEqual(len(self.r.relay_config(cfg2)["pairings"]), 1)

    def test_pair_flow_sovereign_skips_default(self):
        cfg = self.r.load_config()
        cfg["sovereign_mode"] = True
        self.r.save_config(cfg)
        with mock.patch.object(self.r, "relay_register_room", return_value="{}"):
            cfg = self.r.ensure_relay_pairing(self.r.load_config())
        self.assertEqual(self.r.relay_config(cfg)["pairings"], [])

    def test_revoke_removes_pairing(self):
        with mock.patch.object(self.r, "relay_register_room", return_value="{}"):
            cfg = self.r.ensure_relay_pairing(self.r.load_config())
        pid = self.r.relay_config(cfg)["pairings"][0]["id"]
        import io
        from contextlib import redirect_stdout
        with mock.patch.object(self.r, "_relay_delete_room"), \
             redirect_stdout(io.StringIO()):
            self.assertEqual(self.r.cmd_relay(["revoke", pid]), 0)
        self.assertEqual(self.r.relay_config(self.r.load_config())["pairings"], [])

    def test_config_hides_pairing_secret(self):
        cfg = self.r.load_config()
        cfg["relay"] = {"enabled": True, "urls": ["https://relay.example"],
                        "pairings": [{"id": "abcd1234", "label": "phone",
                                      "secret": "TOPSECRETVALUE"}],
                        "own_server": False}
        self.r.save_config(cfg)
        import io
        from contextlib import redirect_stdout
        out = io.StringIO()
        with redirect_stdout(out):
            self.r.cmd_config([])
        self.assertNotIn("TOPSECRETVALUE", out.getvalue())

    def test_relay_url_validation(self):
        self.assertTrue(self.r.relay_url_ok("https://relay.example"))
        self.assertFalse(self.r.relay_url_ok("http://relay.example"))
        self.assertFalse(self.r.relay_url_ok("https://user:pass@relay.example"))
        self.assertTrue(self.r.relay_url_ok("http://127.0.0.1:8788"))


class TestWSFrames(Base):
    def test_masked_frame_roundtrip_shape(self):
        frame = self.r.ws_encode_frame("hello", mask_key=b"\x01\x02\x03\x04")
        self.assertEqual(frame[0], 0x81)
        self.assertTrue(frame[1] & 0x80)
        payload = bytes(c ^ b"\x01\x02\x03\x04"[i % 4] for i, c in enumerate(frame[6:]))
        self.assertEqual(payload, b"hello")


class TestLocalRelayIntegration(Base):
    """Daemon WS client + envelope against the self-host relay on loopback."""

    def test_end_to_end_open_agent_and_state(self):
        import relay_server
        srv, core = relay_server.serve("127.0.0.1", 0)
        port = srv.getsockname()[1]
        base = "http://127.0.0.1:%d" % port
        def accept_loop():
            while True:
                try:
                    sock, addr = srv.accept()
                except OSError:
                    return
                threading.Thread(target=relay_server.handle_client,
                                 args=(sock, addr, core), daemon=True).start()
        threading.Thread(target=accept_loop, daemon=True).start()
        try:
            pairing = {"id": "test1234", "label": "phone",
                       "secret": self.r._b64u(self.secret)}
            cfg = self.r.load_config()
            cfg["relay"] = {"enabled": True, "urls": [base],
                            "pairings": [pairing], "own_server": True}
            self.r.save_config(cfg)
            stop = threading.Event()
            host = threading.Thread(target=self.r.relay_pairing_thread,
                                    args=(pairing, [base], stop), daemon=True)
            with mock.patch.object(self.r, "open_agent",
                                   return_value=("opened", None)):
                host.start()
                for _ in range(100):
                    if self.r._relay_sessions:
                        break
                    time.sleep(0.1)
                self.assertTrue(self.r._relay_sessions, "host did not connect to relay")
                keys = self.r.relay_derive(self.secret)
                ws = None
                for _ in range(50):
                    try:
                        ws = self.r.WSClient(
                            "ws://127.0.0.1:%d/v1/rooms/%s/ws" % (port, keys["room_id"]),
                            timeout=5).connect()
                        break
                    except Exception:
                        time.sleep(0.1)
                self.assertIsNotNone(ws)
                ws.send_text(json.dumps({"kind": "auth", "room": keys["room_id"],
                                         "role": "controller",
                                         "key": keys["relay_auth"].hex()}))
                sender = self.r.RelaySender(self.secret, "c2h")
                receiver = self.r.RelayReceiver(self.secret, "h2c")
                ws.sock.settimeout(10)
                # read until auth_ok/presence, then send open_agent
                sent = False
                ack = None
                deadline = time.time() + 15
                while time.time() < deadline and ack is None:
                    text = ws.recv_text()
                    msg = json.loads(text)
                    if msg.get("kind") in ("auth_ok", "presence") and msg.get("host_online") and not sent:
                        wire = sender.seal("open_agent", {"agent": "claude"})
                        ws.send_text(json.dumps({"kind": "envelope", "wire": wire}))
                        sent = True
                    elif msg.get("kind") == "envelope":
                        inner = receiver.open(msg["wire"])
                        if inner["type"] == "ack":
                            ack = inner["body"]
                self.assertTrue(sent)
                self.assertIsNotNone(ack)
                self.assertTrue(ack["ok"])
                self.assertEqual(ack["result"], "opened")
                ws.close()
                stop.set()
        finally:
            srv.close()


class TestJSClient(unittest.TestCase):
    """JS envelope vectors + relay core, run through node when present
    (GitHub runners have node; the workflow file needs no change)."""

    def test_node_relay_tests(self):
        import shutil
        import subprocess
        node = shutil.which("node")
        if not node:
            self.skipTest("node not available")
        repo = os.path.join(HERE, "..")
        proc = subprocess.run([node, "--test", "tests/test_relay_client.mjs"],
                              cwd=repo, capture_output=True, text=True, timeout=120)
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)


if __name__ == "__main__":
    unittest.main()
