// Reeisawake relay core, Cloudflare side. Transport-free so node --test can
// run it with no Cloudflare account. The relay is a dumb pipe: it routes
// sealed envelopes by room ID, enforces caps, and holds a short queue for
// non-sensitive messages. It never sees pairing secrets or envelope keys,
// so it cannot read or forge a command. Protocol: docs/relay-protocol.md.
export const MAX_MSG = 16384;
export const MAX_CONTROLLERS = 3;
export const MAX_QUEUE = 20;
export const QUEUE_TTL = 300;
export const RATE_PER_MIN = 60;
export const AUTH_TIMEOUT_MS = 5000;

export class RelayError extends Error {
  constructor(code) { super(code); this.code = code; }
}

const ENVELOPE_KEYS = ["ct", "dir", "exp", "nonce", "q", "room", "tag", "v"];

export class RoomCore {
  constructor(nowFn = () => Date.now() / 1000) {
    this.now = nowFn;
    this.verifier = null;      // sha256(relay_auth_key) hex, set on register
    this.host = null;          // conn object with send(msg)
    this.controllers = new Set();
    this.queue = [];           // {exp, hash, wire, target}
    this.seen = new Map();     // dedupe hash -> exp
    this.rate = [];
  }
  register(verifier) {
    if (!/^[0-9a-f]{64}$/.test(verifier || "")) throw new RelayError("bad_verifier");
    if (this.verifier && this.verifier !== verifier)
      throw new RelayError("room_exists_other_verifier");
    const existing = !!this.verifier;
    this.verifier = verifier;
    return { ok: true, existing };
  }
  async checkKey(keyHex) {
    // The relay stores only the hash. A client sends the scoped relay-auth
    // key once over WSS; with it a bad relay could join or spam one room,
    // but it still cannot read or forge envelopes (different HKDF labels).
    if (!/^[0-9a-f]{64}$/.test(keyHex || "")) throw new RelayError("bad_auth");
    const bytes = Uint8Array.from(keyHex.match(/../g), (h) => parseInt(h, 16));
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
    if (!this.verifier || hex !== this.verifier) throw new RelayError("bad_auth");
  }
  async auth(conn, roomId, role, keyHex) {
    if (role !== "host" && role !== "controller") throw new RelayError("bad_role");
    await this.checkKey(keyHex);
    if (role === "host") {
      if (this.host && this.host !== conn) throw new RelayError("host_present");
      this.host = conn;
    } else {
      if (!this.controllers.has(conn) && this.controllers.size >= MAX_CONTROLLERS)
        throw new RelayError("too_many_controllers");
      this.controllers.add(conn);
    }
    conn.room = roomId; conn.role = role; conn.authed = true;
    conn.send({ kind: "auth_ok", role, host_online: !!this.host, controllers: this.controllers.size });
    this.presence();
    this.flushQueue(role, conn);
  }
  disconnect(conn) {
    if (this.host === conn) this.host = null;
    this.controllers.delete(conn);
    conn.authed = false;
    this.presence();
  }
  presence() {
    const msg = { kind: "presence", host_online: !!this.host, controllers: this.controllers.size };
    for (const c of [...this.controllers, ...(this.host ? [this.host] : [])]) c.send(msg);
  }
  flushQueue(role, conn) {
    const now = this.now(); const keep = [];
    for (const item of this.queue) {
      if (item.exp <= now) continue;
      if (item.target === role) conn.send({ kind: "envelope", wire: item.wire, queued: true });
      else keep.push(item);
    }
    this.queue = keep;
  }
  async handleEnvelope(conn, wire) {
    if (!conn.authed) throw new RelayError("not_authed");
    if (!wire || typeof wire !== "object" || Array.isArray(wire) ||
        JSON.stringify(Object.keys(wire).sort()) !== JSON.stringify(ENVELOPE_KEYS))
      throw new RelayError("malformed");
    const raw = JSON.stringify(wire);
    if (raw.length > MAX_MSG) throw new RelayError("too_large");
    const now = this.now();
    this.rate = this.rate.filter((t) => now - t < 60);
    if (this.rate.length >= RATE_PER_MIN) throw new RelayError("rate_limited");
    this.rate.push(now);
    if (wire.v !== 1) throw new RelayError("bad_version");
    if (wire.room !== conn.room) throw new RelayError("room_mismatch");
    if (wire.dir !== (conn.role === "host" ? "h2c" : "c2h")) throw new RelayError("dir_mismatch");
    if (wire.q !== "live" && wire.q !== "queue") throw new RelayError("bad_queue_class");
    if (!Number.isInteger(wire.exp) || wire.exp <= now) throw new RelayError("expired");
    if (wire.exp - now > QUEUE_TTL + 60) throw new RelayError("exp_too_far");
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
    const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
    for (const [k, v] of this.seen) if (v <= now) this.seen.delete(k);
    if (this.seen.has(hash)) return { ok: true, deduped: true };
    this.seen.set(hash, wire.exp);
    const targets = conn.role === "controller" ? (this.host ? [this.host] : []) : [...this.controllers];
    const target = conn.role === "controller" ? "host" : "controller";
    if (targets.length) {
      for (const t of targets) t.send({ kind: "envelope", wire, queued: false });
      return { ok: true, delivered: targets.length };
    }
    // Recipient offline. Live-only (sensitive) is refused and stored
    // nowhere; queue class waits at most 5 minutes.
    if (wire.q === "live") throw new RelayError("recipient_offline_live_only");
    if (this.queue.length >= MAX_QUEUE) throw new RelayError("queue_full");
    this.queue.push({ exp: Math.min(wire.exp, now + QUEUE_TTL), hash, wire, target });
    return { ok: true, queued: true };
  }
}
