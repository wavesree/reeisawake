// Reeisawake relay, Cloudflare Workers + Durable Objects version.
// Deploy-ready, NOT deployed: no public relay is live yet. Deploy only on
// a free Cloudflare account, never enable a paid plan. Steps: relay/README.md
// Design: one Durable Object per room, WebSocket Hibernation API so idle
// host sockets cost no duration, protocol pings only, no storage write per
// heartbeat. SQLite-backed class (required on Workers Free). On the free
// plan, going over a limit fails closed until 00:00 UTC; it never bills.
import { RoomCore, RelayError, AUTH_TIMEOUT_MS, MAX_MSG } from "./relay-core.js";

export class RelayRoom {
  constructor(state, env) {
    this.state = state;
    this.core = new RoomCore();
    this.conns = new Map(); // WebSocket -> conn
    this.state.blockConcurrencyWhile(async () => {
      const saved = await this.state.storage.get("room");
      if (saved) {
        this.core.verifier = saved.verifier;
        this.core.queue = saved.queue || [];
        this.core.seen = new Map(saved.seen || []);
      }
      // Rebuild the conn map after a hibernation wake.
      for (const ws of this.state.getWebSockets()) {
        const meta = ws.deserializeAttachment() || {};
        const conn = this.wrap(ws);
        if (meta.authed) {
          conn.room = meta.room; conn.role = meta.role; conn.authed = true;
          if (meta.role === "host") this.core.host = conn;
          else this.core.controllers.add(conn);
        }
      }
    });
  }
  wrap(ws) {
    if (!this.conns.has(ws)) {
      this.conns.set(ws, {
        room: null, role: null, authed: false,
        send: (msg) => { try { ws.send(JSON.stringify(msg)); } catch {} },
      });
    }
    return this.conns.get(ws);
  }
  async persist() {
    // Only the verifier, the short queue and dedupe hashes. Never
    // heartbeats, never state, never envelope content beyond the queue.
    const now = Date.now() / 1000;
    const seen = [...this.core.seen].filter(([, exp]) => exp > now).slice(-200);
    await this.state.storage.put("room", {
      verifier: this.core.verifier, queue: this.core.queue, seen,
    });
    const next = this.core.queue.reduce((m, q) => Math.min(m, q.exp), Infinity);
    if (next !== Infinity) await this.state.storage.setAlarm(next * 1000);
  }
  async alarm() {
    const now = Date.now() / 1000;
    this.core.queue = this.core.queue.filter((q) => q.exp > now);
    await this.persist();
  }
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/register" && request.method === "POST") {
      let body;
      try { body = await request.json(); } catch { body = {}; }
      try {
        const res = this.core.register(body.verifier);
        await this.persist();
        return Response.json(res);
      } catch (e) {
        return Response.json({ error: e.code || "error" }, { status: 400 });
      }
    }
    if (request.headers.get("Upgrade") !== "websocket")
      return new Response("expected websocket", { status: 426 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.state.acceptWebSocket(server); // hibernation API
    server.serializeAttachment({ authed: false, joined: Date.now() });
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws, raw) {
    const conn = this.wrap(ws);
    const send = (msg) => conn.send(msg);
    try {
      if (typeof raw !== "string" || raw.length > MAX_MSG + 1024)
        throw new RelayError("too_large");
      const msg = JSON.parse(raw);
      if (!msg || typeof msg !== "object") throw new RelayError("malformed");
      if (!conn.authed && msg.kind !== "auth" && msg.kind !== "register") {
        const meta = ws.deserializeAttachment() || {};
        if (Date.now() - (meta.joined || 0) > AUTH_TIMEOUT_MS) {
          ws.close(1008, "auth timeout");
          return;
        }
        throw new RelayError("not_authed");
      }
      if (msg.kind === "register") {
        send({ kind: "register_ok", ...this.core.register(msg.verifier) });
        await this.persist();
      } else if (msg.kind === "auth") {
        const meta = ws.deserializeAttachment() || {};
        if (!meta.authed && Date.now() - (meta.joined || 0) > AUTH_TIMEOUT_MS) {
          ws.close(1008, "auth timeout");
          return;
        }
        await this.core.auth(conn, msg.room, msg.role, msg.key);
        ws.serializeAttachment({ authed: true, room: conn.room, role: conn.role });
        await this.persist(); // queue may have flushed
      } else if (msg.kind === "envelope") {
        send({ kind: "ack", ...(await this.core.handleEnvelope(conn, msg.wire)) });
        // Persist only when the queue changed: storage writes are the
        // free-tier budget. Endpoint counters stop replay regardless.
        if (this.core.queue.length) await this.persist();
      } else if (msg.kind === "delete_room") {
        await this.core.checkKey(msg.key);
        for (const c of [...this.core.controllers, ...(this.core.host ? [this.core.host] : [])])
          c.send({ kind: "room_deleted" });
        await this.state.storage.deleteAll();
        this.core = new RoomCore();
        send({ kind: "delete_ok", ok: true });
      } else {
        send({ kind: "error", code: "bad_kind" });
      }
    } catch (e) {
      send({ kind: "error", code: e.code || "malformed" });
    }
  }
  async webSocketClose(ws) {
    const conn = this.conns.get(ws);
    if (conn) { this.core.disconnect(conn); this.conns.delete(ws); }
  }
  async webSocketError(ws) { await this.webSocketClose(ws); }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/healthz")
      return Response.json({ ok: true, service: "reeisawake-relay", version: 1 });
    const m = url.pathname.match(/^\/v1\/rooms\/([A-Za-z0-9_-]{20,64})\/(ws|register)$/);
    if (!m) return new Response("not found", { status: 404 });
    if (m[2] === "register" && env.REGISTER_LIMITER) {
      // Abuse cap on new rooms, per IP. Optional binding; see wrangler.toml.
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const { success } = await env.REGISTER_LIMITER.limit({ key: ip });
      if (!success) return Response.json({ error: "rate_limited" }, { status: 429 });
    }
    const id = env.RELAY_ROOM.idFromName(m[1]);
    const stub = env.RELAY_ROOM.get(id);
    const inner = new URL(request.url);
    inner.pathname = m[2] === "register" ? "/register" : "/ws";
    return stub.fetch(new Request(inner, request));
  },
};
