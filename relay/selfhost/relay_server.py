#!/usr/bin/env python3
"""Reeisawake relay, plain self-host version. Python standard library only.

Same protocol as the Cloudflare version (docs/relay-protocol.md), for a
community relay, a bring-your-own server, or local testing. The relay is a
dumb pipe: it routes sealed envelopes by room ID and cannot read or forge
commands. Run it behind TLS (for example Caddy or nginx) before exposing
it to the internet; this file speaks plain HTTP/WebSocket on loopback by
default and refuses to bind elsewhere without --i-know-this-is-plain-http.

  python3 relay_server.py                 # 127.0.0.1:8788, local testing
  python3 relay_server.py --port 8788     # behind your TLS reverse proxy

Health: GET /healthz
Register: POST /v1/rooms/<room>/register {"verifier": "<sha256 hex>"}
Socket: GET /v1/rooms/<room>/ws, then JSON messages:
  {"kind":"auth","room":...,"role":"host|controller","key":...}
  {"kind":"envelope","wire":{...}}
  {"kind":"delete_room","room":...,"key":...}
Unauthenticated sockets are closed after 5 seconds.
"""
import argparse
import base64
import hashlib
import hmac
import json
import re
import socket
import struct
import threading
import time

MAX_MSG = 16384
MAX_CONTROLLERS = 3
MAX_QUEUE = 20
QUEUE_TTL = 300
RATE_PER_MIN = 60
AUTH_TIMEOUT = 5
ROOM_RE = re.compile(r"^[A-Za-z0-9_-]{20,64}$")
ENVELOPE_KEYS = {"v", "room", "dir", "nonce", "exp", "q", "ct", "tag"}
WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


class RelayError(Exception):
    def __init__(self, code):
        super().__init__(code)
        self.code = code


class Conn:
    _next = 0
    _lock = threading.Lock()

    def __init__(self, send):
        with Conn._lock:
            Conn._next += 1
            self.id = Conn._next
        self.send = send
        self.room = None
        self.role = None
        self.authed = False


class Room:
    def __init__(self, verifier):
        self.verifier = verifier
        self.host = None
        self.controllers = set()
        self.queue = []          # (exp, hash, wire, target_role)
        self.seen = {}           # dedupe hash -> exp
        self.rate = []


class RelayCore:
    """Transport-free relay core. One lock guards all rooms; messages are
    tiny and rooms are independent, so this stays simple and safe."""

    def __init__(self, now_fn=time.time):
        self.rooms = {}
        self.now = now_fn
        self.room_creates = {}   # ip -> [timestamps]
        self.lock = threading.Lock()

    def register_room(self, room_id, verifier, ip="local"):
        if not ROOM_RE.match(room_id or ""):
            raise RelayError("bad_room_id")
        if not re.fullmatch(r"[0-9a-f]{64}", verifier or ""):
            raise RelayError("bad_verifier")
        with self.lock:
            now = self.now()
            creates = [t for t in self.room_creates.get(ip, []) if now - t < 86400]
            if room_id in self.rooms:
                if not hmac.compare_digest(self.rooms[room_id].verifier, verifier):
                    raise RelayError("room_exists_other_verifier")
                return {"ok": True, "existing": True}
            if len(creates) >= 20:
                raise RelayError("room_create_rate")
            creates.append(now)
            self.room_creates[ip] = creates
            self.rooms[room_id] = Room(verifier)
            return {"ok": True, "existing": False}

    def _check_key(self, room, key_hex):
        if not re.fullmatch(r"[0-9a-f]{64}", key_hex or ""):
            raise RelayError("bad_auth")
        digest = hashlib.sha256(bytes.fromhex(key_hex)).hexdigest()
        if not hmac.compare_digest(digest, room.verifier):
            raise RelayError("bad_auth")

    def delete_room(self, room_id, key_hex):
        with self.lock:
            room = self.rooms.get(room_id)
            if not room:
                raise RelayError("no_room")
            self._check_key(room, key_hex)
            targets = list(room.controllers) + ([room.host] if room.host else [])
            del self.rooms[room_id]
        for c in targets:
            c.send({"kind": "room_deleted"})
            c.authed = False
        return {"ok": True}

    def auth(self, conn, room_id, role, key_hex):
        with self.lock:
            room = self.rooms.get(room_id)
            if not room:
                raise RelayError("no_room")
            if role not in ("host", "controller"):
                raise RelayError("bad_role")
            self._check_key(room, key_hex)
            if role == "host":
                if room.host and room.host is not conn:
                    raise RelayError("host_present")
                room.host = conn
            else:
                if conn not in room.controllers and len(room.controllers) >= MAX_CONTROLLERS:
                    raise RelayError("too_many_controllers")
                room.controllers.add(conn)
            conn.room, conn.role, conn.authed = room_id, role, True
            conn.send({"kind": "auth_ok", "role": role,
                       "host_online": room.host is not None,
                       "controllers": len(room.controllers)})
            self._presence(room)
            self._flush_queue(room, role, conn)
            return True

    def disconnect(self, conn):
        with self.lock:
            room = self.rooms.get(conn.room) if conn.room else None
            if room:
                if room.host is conn:
                    room.host = None
                room.controllers.discard(conn)
                self._presence(room)
            conn.authed = False

    def _presence(self, room):
        msg = {"kind": "presence", "host_online": room.host is not None,
               "controllers": len(room.controllers)}
        for c in list(room.controllers) + ([room.host] if room.host else []):
            c.send(msg)

    def _flush_queue(self, room, role, conn):
        now = self.now()
        keep = []
        for exp, h, wire, target in room.queue:
            if exp <= now:
                continue
            if target == role:
                conn.send({"kind": "envelope", "wire": wire, "queued": True})
            else:
                keep.append((exp, h, wire, target))
        room.queue = keep

    def handle_envelope(self, conn, wire):
        if not conn.authed:
            raise RelayError("not_authed")
        if not isinstance(wire, dict) or set(wire) != ENVELOPE_KEYS:
            raise RelayError("malformed")
        raw = json.dumps(wire, separators=(",", ":"), sort_keys=True).encode()
        if len(raw) > MAX_MSG:
            raise RelayError("too_large")
        with self.lock:
            room = self.rooms.get(conn.room)
            if not room:
                raise RelayError("no_room")
            now = self.now()
            room.rate = [t for t in room.rate if now - t < 60]
            if len(room.rate) >= RATE_PER_MIN:
                raise RelayError("rate_limited")
            room.rate.append(now)
            if wire.get("v") != 1:
                raise RelayError("bad_version")
            if wire.get("room") != conn.room:
                raise RelayError("room_mismatch")
            if wire.get("dir") != ("h2c" if conn.role == "host" else "c2h"):
                raise RelayError("dir_mismatch")
            if wire.get("q") not in ("live", "queue"):
                raise RelayError("bad_queue_class")
            exp = wire.get("exp")
            if not isinstance(exp, int) or isinstance(exp, bool) or exp <= now:
                raise RelayError("expired")
            if exp - now > QUEUE_TTL + 60:
                raise RelayError("exp_too_far")
            dedupe = hashlib.sha256(raw).hexdigest()
            room.seen = {k: v for k, v in room.seen.items() if v > now}
            if dedupe in room.seen:
                return {"ok": True, "deduped": True}
            room.seen[dedupe] = exp
            if conn.role == "controller":
                targets = [room.host] if room.host else []
                target_role = "host"
            else:
                targets = list(room.controllers)
                target_role = "controller"
            if targets:
                for t in targets:
                    t.send({"kind": "envelope", "wire": wire, "queued": False})
                return {"ok": True, "delivered": len(targets)}
            if wire["q"] == "live":
                raise RelayError("recipient_offline_live_only")
            if len(room.queue) >= MAX_QUEUE:
                raise RelayError("queue_full")
            room.queue.append((min(exp, now + QUEUE_TTL), dedupe, wire, target_role))
            return {"ok": True, "queued": True}


# --- minimal RFC 6455 server ---------------------------------------------------
def _send_frame(sock, payload, opcode=1):
    if isinstance(payload, str):
        payload = payload.encode()
    header = bytearray([0x80 | opcode])
    n = len(payload)
    if n < 126:
        header.append(n)
    elif n < 65536:
        header.append(126); header += struct.pack(">H", n)
    else:
        header.append(127); header += struct.pack(">Q", n)
    sock.sendall(bytes(header) + payload)


class _Reader:
    def __init__(self, sock, buf=b""):
        self.sock = sock
        self.buf = buf

    def exact(self, n):
        while len(self.buf) < n:
            chunk = self.sock.recv(max(4096, n - len(self.buf)))
            if not chunk:
                raise ConnectionError("closed")
            self.buf += chunk
        out, self.buf = self.buf[:n], self.buf[n:]
        return out

    def frame(self):
        """(opcode, payload) for one complete message; ping handled by caller."""
        frag = None
        while True:
            b1, b2 = self.exact(2)
            fin, opcode = bool(b1 & 0x80), b1 & 0x0F
            if b1 & 0x70:
                raise ConnectionError("reserved bits")
            masked, n = bool(b2 & 0x80), b2 & 0x7F
            if n == 126:
                n = struct.unpack(">H", self.exact(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", self.exact(8))[0]
            if n > 65536:
                raise ConnectionError("frame too large")
            mask = self.exact(4) if masked else b"\0" * 4
            payload = self.exact(n) if n else b""
            if masked:
                payload = bytes(c ^ mask[i % 4] for i, c in enumerate(payload))
            if opcode in (8, 9, 10):
                return opcode, payload
            if opcode == 1:
                if frag is not None:
                    raise ConnectionError("nested fragment")
                if fin:
                    return 1, payload
                frag = bytearray(payload)
            elif opcode == 0:
                if frag is None:
                    raise ConnectionError("continuation without start")
                frag += payload
                if len(frag) > 65536:
                    raise ConnectionError("message too large")
                if fin:
                    return 1, bytes(frag)
            else:
                raise ConnectionError("bad opcode")


def _http_reply(sock, status, obj):
    body = json.dumps(obj).encode()
    sock.sendall(("HTTP/1.1 %s\r\nContent-Type: application/json\r\n"
                  "Content-Length: %d\r\nConnection: close\r\n\r\n"
                  % (status, len(body))).encode() + body)


def handle_client(sock, addr, core):
    conn = None
    try:
        sock.settimeout(10)
        req = b""
        while b"\r\n\r\n" not in req:
            chunk = sock.recv(4096)
            if not chunk:
                return
            req += chunk
            if len(req) > 16384:
                return
        head, rest = req.split(b"\r\n\r\n", 1)
        lines = head.decode("latin1").split("\r\n")
        method, path = (lines[0].split(" ") + ["", ""])[:2]
        headers = {}
        for line in lines[1:]:
            if ":" in line:
                k, v = line.split(":", 1)
                headers[k.strip().lower()] = v.strip()
        if method == "GET" and path == "/healthz":
            _http_reply(sock, "200 OK",
                        {"ok": True, "service": "reeisawake-relay", "version": 1})
            return
        m = re.match(r"^/v1/rooms/([A-Za-z0-9_-]{20,64})/(ws|register)$", path)
        if not m:
            _http_reply(sock, "404 Not Found", {"error": "not_found"})
            return
        room_id, action = m.group(1), m.group(2)
        if action == "register":
            if method != "POST":
                _http_reply(sock, "405 Method Not Allowed", {"error": "method"})
                return
            length = int(headers.get("content-length") or 0)
            if length > 4096:
                _http_reply(sock, "413 Payload Too Large", {"error": "too_large"})
                return
            body = rest
            while len(body) < length:
                chunk = sock.recv(4096)
                if not chunk:
                    break
                body += chunk
            try:
                verifier = json.loads(body[:length]).get("verifier")
                _http_reply(sock, "200 OK", core.register_room(room_id, verifier, ip=addr[0]))
            except RelayError as e:
                _http_reply(sock, "400 Bad Request", {"error": e.code})
            except Exception:
                _http_reply(sock, "400 Bad Request", {"error": "malformed"})
            return
        key = headers.get("sec-websocket-key")
        if not key or headers.get("upgrade", "").lower() != "websocket":
            _http_reply(sock, "426 Upgrade Required", {"error": "expected_websocket"})
            return
        accept = base64.b64encode(hashlib.sha1((key + WS_GUID).encode()).digest()).decode()
        sock.sendall(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\n"
                      "Connection: Upgrade\r\nSec-WebSocket-Accept: %s\r\n\r\n"
                      % accept).encode())
        send_lock = threading.Lock()

        def send(msg):
            with send_lock:
                _send_frame(sock, json.dumps(msg))

        conn = Conn(send)
        reader = _Reader(sock, rest)
        deadline = time.time() + AUTH_TIMEOUT
        sock.settimeout(1)
        while True:
            if not conn.authed and time.time() > deadline:
                send({"kind": "error", "code": "auth_timeout"})
                return
            try:
                opcode, payload = reader.frame()
            except socket.timeout:
                continue
            if opcode == 8:
                return
            if opcode == 9:
                with send_lock:
                    _send_frame(sock, payload, opcode=10)
                continue
            if opcode != 1:
                continue
            if len(payload) > MAX_MSG + 1024:
                send({"kind": "error", "code": "too_large"})
                continue
            try:
                msg = json.loads(payload)
                if not isinstance(msg, dict):
                    raise RelayError("malformed")
                kind = msg.get("kind")
                if kind == "auth":
                    if msg.get("room") != room_id:
                        raise RelayError("room_mismatch")
                    core.auth(conn, room_id, msg.get("role"), msg.get("key"))
                elif kind == "envelope":
                    send({"kind": "ack", **core.handle_envelope(conn, msg.get("wire"))})
                elif kind == "delete_room":
                    if msg.get("room") != room_id:
                        raise RelayError("room_mismatch")
                    send({"kind": "delete_ok", **core.delete_room(room_id, msg.get("key"))})
                    return
                else:
                    send({"kind": "error", "code": "bad_kind"})
            except RelayError as e:
                send({"kind": "error", "code": e.code})
            except Exception:
                send({"kind": "error", "code": "malformed"})
    except Exception:
        pass
    finally:
        if conn:
            core.disconnect(conn)
        try:
            sock.close()
        except Exception:
            pass


def serve(host="127.0.0.1", port=8788, core=None):
    core = core or RelayCore()
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind((host, port))
    srv.listen(128)
    return srv, core


def main():
    ap = argparse.ArgumentParser(description="Reeisawake relay (self-host)")
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8788)
    ap.add_argument("--i-know-this-is-plain-http", action="store_true",
                    help="allow binding beyond loopback (put TLS in front first)")
    args = ap.parse_args()
    if args.host not in ("127.0.0.1", "localhost", "::1") \
            and not args.i_know_this_is_plain_http:
        ap.error("refusing to bind beyond loopback without TLS in front; "
                 "see relay/README.md")
    srv, core = serve(args.host, args.port)
    print("reeisawake relay on http://%s:%d (health: /healthz)" % (args.host, args.port))
    while True:
        sock, addr = srv.accept()
        threading.Thread(target=handle_client, args=(sock, addr, core),
                         daemon=True).start()


if __name__ == "__main__":
    main()
