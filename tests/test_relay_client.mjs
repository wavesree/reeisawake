// Relay client + Cloudflare core tests. Run: node --test tests/test_relay_client.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { derive, Sender, Receiver, relayOrder, b64u } from "../docs/remote/relay-client.js";
import { RoomCore } from "../relay/cloudflare/relay-core.js";

const vectors = JSON.parse(readFileSync(new URL("../relay/test-vectors.json", import.meta.url)));
const secret = Uint8Array.from(vectors.secret_hex.match(/../g), (h) => parseInt(h, 16));
const hexToBytes = (h) => Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16));

test("JS envelopes match shared Python vectors byte for byte", async () => {
  const keys = await derive(secret);
  assert.equal(keys.room_id, vectors.hkdf.room_id);
  for (const env of vectors.envelopes) {
    const sender = new Sender(keys, env.dir);
    const wire = await sender.seal(env.type, env.body, {
      now: env.now, nonce: hexToBytes(env.nonce_hex), msgId: hexToBytes(env.id_hex),
    });
    assert.deepEqual(wire, env.wire, env.type);
  }
});

test("receiver rejects forgery, replay and expiry", async () => {
  const keys = await derive(secret);
  const sender = new Sender(keys, "c2h");
  const receiver = new Receiver(keys, "c2h");
  const now = Math.floor(Date.now() / 1000);
  const wire = await sender.seal("open_agent", { agent: "claude" }, { now });
  assert.equal(wire.q, "live");
  const inner = await receiver.open(wire, { now: now + 1 });
  assert.equal(inner.body.agent, "claude");
  await assert.rejects(receiver.open(wire, { now: now + 2 }), /counter_replay|id_replay/);
  const wire2 = await sender.seal("allow", { request_id: "latest" }, { now });
  const bad = { ...wire2, ct: (wire2.ct[0] === "A" ? "B" : "A") + wire2.ct.slice(1) };
  await assert.rejects(receiver.open(bad, { now: now + 1 }), /bad_tag/);
  await assert.rejects(receiver.open(wire2, { now: now + 3600 }), /expired/);
});

test("relay order is stable and contains every relay", async () => {
  const urls = ["https://a.example", "https://b.example", "https://c.example"];
  const one = await relayOrder(urls, "room123");
  const two = await relayOrder(urls, "room123");
  assert.deepEqual(one, two);
  assert.deepEqual([...one].sort(), [...urls].sort());
});

test("cloudflare core: queue rules, caps, dedupe, revocation shape", async () => {
  const core = new RoomCore(() => 1000);
  const keys = await derive(secret);
  const verifier = [...new Uint8Array(await crypto.subtle.digest("SHA-256", keys.relay_auth))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  core.register(verifier);
  assert.throws(() => core.register("0".repeat(64)), /room_exists_other_verifier/);
  const mk = () => ({ room: null, role: null, authed: false, msgs: [], send(m) { this.msgs.push(m); } });
  const controller = mk();
  await core.auth(controller, keys.room_id, "controller",
    [...keys.relay_auth].map((b) => b.toString(16).padStart(2, "0")).join(""));
  const sender = new Sender(keys, "c2h");
  // Sensitive while host offline: refused, stored nowhere.
  const live = await sender.seal("open_agent", { agent: "claude" }, { now: 1000 });
  await assert.rejects(core.handleEnvelope(controller, live), /recipient_offline_live_only/);
  assert.equal(core.queue.length, 0);
  // Non-sensitive queues, dedupes, and flushes to the host on join.
  const queued = await sender.seal("command", { name: "status" }, { now: 1000 });
  assert.deepEqual(await core.handleEnvelope(controller, queued), { ok: true, queued: true });
  assert.deepEqual(await core.handleEnvelope(controller, queued), { ok: true, deduped: true });
  const host = mk();
  await core.auth(host, keys.room_id, "host",
    [...keys.relay_auth].map((b) => b.toString(16).padStart(2, "0")).join(""));
  assert.ok(host.msgs.some((m) => m.kind === "envelope" && m.queued));
  // Second host refused; bad key refused.
  await assert.rejects(core.auth(mk(), keys.room_id, "host",
    [...keys.relay_auth].map((b) => b.toString(16).padStart(2, "0")).join("")), /host_present/);
  await assert.rejects(core.checkKey("0".repeat(64)), /bad_auth/);
  // Extra envelope fields refused.
  await assert.rejects(core.handleEnvelope(controller, { ...queued, path: "/etc/passwd" }), /malformed/);
});

test("cloudflare core rate limit", async () => {
  const core = new RoomCore(() => 1000);
  const keys = await derive(secret);
  const verifier = [...new Uint8Array(await crypto.subtle.digest("SHA-256", keys.relay_auth))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  core.register(verifier);
  const conn = { room: null, role: null, authed: false, send() {} };
  await core.auth(conn, keys.room_id, "controller",
    [...keys.relay_auth].map((b) => b.toString(16).padStart(2, "0")).join(""));
  const sender = new Sender(keys, "c2h");
  let limited = false;
  for (let i = 0; i < 70; i++) {
    const wire = await sender.seal("command", { name: "status" }, { now: 1000 });
    try { await core.handleEnvelope(conn, wire); }
    catch (e) { if (e.code === "rate_limited") { limited = true; break; } }
  }
  assert.ok(limited);
});
