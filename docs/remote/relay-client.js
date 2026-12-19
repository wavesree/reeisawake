// Reeisawake Remote relay client. Sealed, signed envelopes over WebSocket,
// byte-for-byte the same protocol as the host daemon (docs/relay-protocol.md,
// shared vectors in relay/test-vectors.json). WebCrypto has HKDF and HMAC
// but no ChaCha20, so ChaCha20 is small pure JS here. The relay can route
// these envelopes but cannot read or forge them.
const enc = new TextEncoder();
export const SENSITIVE = new Set(["allow", "deny", "panic", "unpanic", "lock", "sleep", "open_agent"]);
const BUCKETS = [256, 512, 1024, 2048, 4096, 8192, 12288];
const CLOCK_SKEW = 60;

export function b64u(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
export function b64uDec(str) {
  if (typeof str !== "string" || !/^[A-Za-z0-9_-]*$/.test(str)) throw new Error("bad_b64");
  const s = atob(str.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

async function hkdf(secret, label, length) {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: enc.encode("reeisawake-relay-v1"), info: enc.encode(label) },
    key, length * 8);
  return new Uint8Array(bits);
}
export async function derive(secret) {
  if (!(secret instanceof Uint8Array) || secret.length !== 32) throw new Error("bad_secret");
  const labels = {
    room: ["reeisawake/v1/room-id", 16], relay_auth: ["reeisawake/v1/relay-auth", 32],
    c2h_enc: ["reeisawake/v1/c2h/enc", 32], c2h_mac: ["reeisawake/v1/c2h/mac", 32],
    h2c_enc: ["reeisawake/v1/h2c/enc", 32], h2c_mac: ["reeisawake/v1/h2c/mac", 32],
    topic: ["reeisawake/v1/fallback-topic", 32],
  };
  const out = {};
  for (const [k, [label, len]] of Object.entries(labels)) out[k] = await hkdf(secret, label, len);
  out.room_id = b64u(out.room);
  return out;
}

// ChaCha20, RFC 8439, 12-byte nonce, counter starts at 1.
export function chacha20(key, nonce, data, counter = 1) {
  const consts = [0x61707865, 0x3320646e, 0x79622d32, 0x6b206574];
  const words = (bytes) => {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return Array.from({ length: bytes.length / 4 }, (_, i) => v.getUint32(i * 4, true));
  };
  const kw = words(key), nw = words(nonce);
  const rotl = (v, c) => ((v << c) | (v >>> (32 - c))) >>> 0;
  const out = new Uint8Array(data.length);
  for (let off = 0; off < data.length; off += 64) {
    const state = [...consts, ...kw, counter >>> 0, ...nw];
    const x = [...state];
    const qr = (a, b, c, d) => {
      x[a] = (x[a] + x[b]) >>> 0; x[d] = rotl(x[d] ^ x[a], 16);
      x[c] = (x[c] + x[d]) >>> 0; x[b] = rotl(x[b] ^ x[c], 12);
      x[a] = (x[a] + x[b]) >>> 0; x[d] = rotl(x[d] ^ x[a], 8);
      x[c] = (x[c] + x[d]) >>> 0; x[b] = rotl(x[b] ^ x[c], 7);
    };
    for (let r = 0; r < 10; r++) {
      qr(0, 4, 8, 12); qr(1, 5, 9, 13); qr(2, 6, 10, 14); qr(3, 7, 11, 15);
      qr(0, 5, 10, 15); qr(1, 6, 11, 12); qr(2, 7, 8, 13); qr(3, 4, 9, 14);
    }
    const block = new Uint8Array(64);
    const bv = new DataView(block.buffer);
    for (let i = 0; i < 16; i++) bv.setUint32(i * 4, (x[i] + state[i]) >>> 0, true);
    for (let i = 0; i < Math.min(64, data.length - off); i++) out[off + i] = data[off + i] ^ block[i];
    counter++;
  }
  return out;
}

async function hmac(keyBytes, data) {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, data));
}
// Sorted-key JSON, matching Python json.dumps(sort_keys=True).
export function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(",")}}`;
  return JSON.stringify(value);
}
const header = (room, dir, nonce, exp, q) =>
  enc.encode(`reeisawake-relay/v1|${room}|${dir}|${nonce}|${exp}|${q}`);
export const isSensitive = (type, body) => SENSITIVE.has(type) || !!(body && body.code);

export class Sender {
  constructor(keys, direction, counter = 0, onCounter = null) {
    this.keys = keys; this.direction = direction;
    this.counter = counter; this.onCounter = onCounter;
  }
  async seal(type, body, { now = Math.floor(Date.now() / 1000), nonce, msgId } = {}) {
    const sensitive = isSensitive(type, body);
    const q = sensitive ? "live" : "queue";
    const exp = now + (sensitive ? 60 : 300);
    this.counter += 1;
    if (this.onCounter) this.onCounter(this.counter); // persist before sending
    nonce = nonce || crypto.getRandomValues(new Uint8Array(12));
    msgId = msgId || crypto.getRandomValues(new Uint8Array(16));
    this.lastId = hex(msgId);
    const inner = { body, ctr: this.counter, exp, iat: now, id: hex(msgId), pad: "", type };
    const raw = enc.encode(stableStringify(inner));
    const bucket = BUCKETS.find((b) => b >= raw.length);
    if (!bucket) throw new Error("message too large");
    inner.pad = "0".repeat(bucket - raw.length);
    const plain = enc.encode(stableStringify(inner));
    const ct = chacha20(this.keys[`${this.direction}_enc`], nonce, plain);
    const nonceB64 = b64u(nonce);
    const tagData = new Uint8Array([...header(this.keys.room_id, this.direction, nonceB64, exp, q), 0x2e, ...ct]);
    const tag = await hmac(this.keys[`${this.direction}_mac`], tagData);
    return { v: 1, room: this.keys.room_id, dir: this.direction, nonce: nonceB64, exp, q, ct: b64u(ct), tag: b64u(tag) };
  }
}

export class Receiver {
  constructor(keys, direction, lastCtr = 0, seen = {}, onState = null) {
    this.keys = keys; this.direction = direction;
    this.lastCtr = lastCtr; this.seen = new Map(Object.entries(seen || {}));
    this.onState = onState;
  }
  async open(wire, { now = Math.floor(Date.now() / 1000) } = {}) {
    const reject = (code) => { throw new Error(code); };
    if (!wire || typeof wire !== "object" ||
        JSON.stringify(Object.keys(wire).sort()) !== JSON.stringify(["ct", "dir", "exp", "nonce", "q", "room", "tag", "v"]))
      reject("malformed");
    if (wire.v !== 1) reject("bad_version");
    if (wire.room !== this.keys.room_id) reject("bad_room");
    if (wire.dir !== this.direction) reject("bad_direction");
    if (wire.q !== "live" && wire.q !== "queue") reject("bad_queue_class");
    if (!Number.isInteger(wire.exp)) reject("malformed");
    const ct = b64uDec(wire.ct), tag = b64uDec(wire.tag), nonce = b64uDec(wire.nonce);
    if (nonce.length !== 12 || tag.length !== 32 || !BUCKETS.includes(ct.length)) reject("bad_field_len");
    const tagData = new Uint8Array([...header(wire.room, wire.dir, wire.nonce, wire.exp, wire.q), 0x2e, ...ct]);
    const expect = await hmac(this.keys[`${this.direction}_mac`], tagData);
    let diff = expect.length ^ tag.length;
    for (let i = 0; i < Math.min(expect.length, tag.length); i++) diff |= expect[i] ^ tag[i];
    if (diff) reject("bad_tag");
    let inner;
    try { inner = JSON.parse(new TextDecoder().decode(chacha20(this.keys[`${this.direction}_enc`], nonce, ct))); }
    catch { reject("bad_plaintext"); }
    if (!inner || JSON.stringify(Object.keys(inner).sort()) !==
        JSON.stringify(["body", "ctr", "exp", "iat", "id", "pad", "type"])) reject("malformed_inner");
    if (typeof inner.type !== "string" || !inner.body || typeof inner.body !== "object") reject("malformed_inner");
    if (!/^[0-9a-f]{32}$/.test(inner.id)) reject("malformed_inner");
    if (![inner.ctr, inner.iat, inner.exp].every(Number.isInteger) || inner.ctr < 1) reject("malformed_inner");
    if (typeof inner.pad !== "string" || /[^0]/.test(inner.pad)) reject("malformed_inner");
    if (inner.exp !== wire.exp) reject("exp_mismatch");
    if (inner.exp <= now) reject("expired");
    if (inner.iat > now + CLOCK_SKEW) reject("future_iat");
    if (inner.iat < now - 300 - CLOCK_SKEW) reject("stale_iat");
    const sensitive = isSensitive(inner.type, inner.body);
    if (sensitive && wire.q !== "live") reject("sensitive_must_be_live");
    if (sensitive && inner.exp - inner.iat > 60) reject("sensitive_ttl");
    if (!sensitive && inner.exp - inner.iat > 300) reject("ttl_too_long");
    if (inner.ctr <= this.lastCtr) reject("counter_replay");
    if (this.seen.has(inner.id)) reject("id_replay");
    for (const [k, v] of this.seen) if (v <= now) this.seen.delete(k);
    this.lastCtr = inner.ctr;
    this.seen.set(inner.id, inner.exp);
    if (this.onState) this.onState(this.lastCtr, Object.fromEntries(this.seen));
    delete inner.pad;
    return inner;
  }
}

export async function relayOrder(urls, roomId) {
  // Same rotation as the host: configured list rotated by room hash, so
  // host and controller try relays in the same order and meet.
  const clean = (urls || []).filter((u) => /^https:\/\/[A-Za-z0-9.-]+(:\d+)?(\/[A-Za-z0-9._~/-]*)?$/.test(u));
  if (!clean.length) return [];
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(roomId)));
  const start = ((digest[0] << 24) | (digest[1] << 16) | (digest[2] << 8) | digest[3]) >>> 0;
  const at = start % clean.length;
  return clean.slice(at).concat(clean.slice(0, at));
}

// Controller connection with failover, presence, host acks and honest
// timeouts. Success is only ever reported after the host's signed ack.
export class RelayConnection {
  constructor({ secret, urls, store, onState, onAlert, onPresence, onStatus }) {
    this.secret = secret; this.urls = urls; this.store = store;
    this.onState = onState || (() => {}); this.onAlert = onAlert || (() => {});
    this.onPresence = onPresence || (() => {}); this.onStatus = onStatus || (() => {});
    this.ws = null; this.hostOnline = false; this.authed = false;
    this.pending = new Map(); this.closed = false; this.attempt = 0;
  }
  async start() {
    this.keys = await derive(this.secret);
    const saved = JSON.parse(this.store.get("relay-state") || "{}");
    this.sender = new Sender(this.keys, "c2h", saved.sendCtr || 0, (ctr) => this._save({ sendCtr: ctr }));
    this.receiver = new Receiver(this.keys, "h2c", saved.recvCtr || 0, saved.seen || {},
      (ctr, seen) => this._save({ recvCtr: ctr, seen }));
    this.ordered = await relayOrder(this.urls, this.keys.room_id);
    if (!this.ordered.length) { this.onStatus("no-relay"); return; }
    this._connect();
  }
  _save(patch) {
    const saved = JSON.parse(this.store.get("relay-state") || "{}");
    this.store.set("relay-state", JSON.stringify({ ...saved, ...patch }));
  }
  _connect() {
    if (this.closed) return;
    const base = this.ordered[this.attempt % this.ordered.length];
    const wsUrl = base.replace(/^https:/, "wss:") + "/v1/rooms/" + this.keys.room_id + "/ws";
    this.onStatus("connecting");
    let ws;
    try { ws = new WebSocket(wsUrl); } catch { this._retry(); return; }
    this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({
      kind: "auth", room: this.keys.room_id, role: "controller",
      key: hex(this.keys.relay_auth),
    }));
    ws.onmessage = async (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.kind === "auth_ok" || msg.kind === "presence") {
        this.authed = true; this.attempt = 0;
        this.hostOnline = !!msg.host_online;
        this.onPresence(this.hostOnline);
        this.onStatus(this.hostOnline ? "host-online" : "host-offline");
        if (this.hostOnline) this.send("state_request", {}).catch(() => {});
      } else if (msg.kind === "envelope") {
        let inner;
        try { inner = await this.receiver.open(msg.wire); } catch { return; }
        if (inner.type === "ack") {
          const wait = this.pending.get(inner.body.ack_id);
          if (wait) { this.pending.delete(inner.body.ack_id); wait.resolve(inner.body); }
          if (inner.body.state) this.onState(inner.body.state);
        } else if (inner.type === "state") {
          this.onState(inner.body.state);
        } else if (inner.type === "alert") {
          this.onAlert(inner.body);
        }
      } else if (msg.kind === "error") {
        this.onStatus("relay-error:" + String(msg.code || "error"));
        if (["bad_auth", "no_room", "host_present", "auth_timeout"].includes(msg.code)) {
          try { this.ws.close(); } catch {}
        }
        for (const [id, wait] of this.pending) {
          if (msg.code === "recipient_offline_live_only") {
            this.pending.delete(id);
            wait.reject(new Error("host_offline"));
          }
        }
      } else if (msg.kind === "room_deleted") {
        this.onStatus("pairing-revoked");
        this.close();
      }
    };
    ws.onclose = () => { this.authed = false; this.hostOnline = false; this._retry(); };
    ws.onerror = () => { try { ws.close(); } catch {} };
  }
  _retry() {
    if (this.closed) return;
    this.attempt += 1;
    this.onStatus("reconnecting");
    const wait = Math.min(30000, 1000 * 2 ** Math.min(this.attempt, 5)) * (0.5 + Math.random());
    setTimeout(() => this._connect(), wait);
  }
  async send(type, body, timeoutMs = 20000) {
    if (!this.authed || !this.ws || this.ws.readyState !== 1)
      throw new Error("not_connected");
    if (isSensitive(type, body) && !this.hostOnline)
      throw new Error("host_offline"); // sensitive is never queued
    const wire = await this.sender.seal(type, body);
    const innerId = this.sender.lastId;
    const ack = new Promise((resolve, reject) => {
      this.pending.set(innerId, { resolve, reject });
      setTimeout(() => {
        if (this.pending.delete(innerId)) reject(new Error("ack_timeout"));
      }, timeoutMs);
    });
    this.ws.send(JSON.stringify({ kind: "envelope", wire }));
    return ack;
  }
  close() {
    this.closed = true;
    if (this.ws) try { this.ws.close(); } catch {}
  }
}
