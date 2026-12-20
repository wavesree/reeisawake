# Reeisawake relay protocol, version 1

Author: Reema A A Awad

Status: **live in Reeisawake 1.0.14**. The free public relay at
`https://reeisawake-relay.rreemaaawad.workers.dev` is the default when
you pair with Pair phone, so Remote controls, approvals and reopen
work in Remote. A custom relay you set wins over the default.
Sovereign mode blocks the default relay; only a relay marked as your
own can run. Telegram stays the fallback. Free ntfy.sh is status only.

Words: host is the computer being controlled (Mac, Windows, Linux
planned). Controller is the phone or browser. Relay is a dumb pipe with a
small mailbox; it routes by room ID and cannot read or fake commands.
Each controller pairing has its own secret, so revoking one phone does
not revoke the others (max 3 controllers).

## Pairing

1. Normal pairing: use **Pair phone** on the host and scan the QR
   code. It pairs Remote through the default free relay, or through
   your custom relay if you set one. Manual pairing still works:
   `reeisawake relay enable https://<relay>` then
   `reeisawake relay pair [label]`.
2. The host makes a fresh 32-byte secret, registers the room with the
   relay first (only `sha256(relay-auth key)` is sent), then shows a
   pairing link carrying the secret and relay addresses in the URL
   fragment. The fragment is never sent to a web server. Remote stores it
   in that browser and removes it from the address bar. Treat the link
   like a password.
3. Revoke with `reeisawake relay revoke <id>` or `relay reset`: the host
   deletes the secret and tells relays to delete the room. Old links die.

## Keys (HKDF-SHA256, RFC 5869)

Salt is the fixed text `reeisawake-relay-v1`; input is the pairing
secret. Labels: `reeisawake/v1/room-id` (16 bytes, base64url room ID,
128 bits), `reeisawake/v1/relay-auth`, `reeisawake/v1/c2h/enc`,
`reeisawake/v1/c2h/mac`, `reeisawake/v1/h2c/enc`, `reeisawake/v1/h2c/mac`,
`reeisawake/v1/fallback-topic` (reserved for later public fallback
transports). One label never gives another label's key.

## Envelope

Wire JSON, exactly these fields:
`{v, room, dir, nonce, exp, q, ct, tag}`. `dir` is `c2h` or `h2c`,
`nonce` is a fresh random 12 bytes, `exp` is Unix expiry, `q` is `live`
(never store) or `queue` (relay may store up to 5 minutes).

Inside the encryption, sorted-key JSON:
`{type, id, ctr, iat, exp, body, pad}`. `id` is a random 128-bit hex
message ID, `ctr` is a per-direction counter persisted across restarts
on both sides, `pad` zeros the plaintext to a size bucket (256 to 12288
bytes; wire limit 16 KB).

Crypto: ChaCha20 (RFC 8439, 12-byte nonce, counter from 1) plus
HMAC-SHA256, encrypt-then-MAC. The tag covers
`reeisawake-relay/v1|room|dir|nonce|exp|q`, a dot, then the ciphertext.
Receivers verify the tag in constant time before decrypting. Why this
pair: browser WebCrypto has no ChaCha20-Poly1305 and the Python standard
library has no AES or ChaCha, and the daemon keeps its no-dependencies
promise, so both sides carry a small tested ChaCha20 and use built-in
HMAC/HKDF. Shared vectors: `relay/test-vectors.json`. Honest limit: pure
Python/JS crypto is not constant-time in every step; the tag check is.

## Receiver rules

Exact outer and inner field sets (extra fields reject), version, room
and direction match, tag valid, inner expiry equals outer, not expired,
issued at most 60 seconds in the future, sensitive types (`allow`,
`deny`, `panic`, `unpanic`, `lock`, `sleep`, `open_agent`, any body with
a TOTP `code`) must be `live` with expiry at most 60 seconds and are
never queued or replayed, non-sensitive expiry at most 5 minutes,
counter greater than last accepted, message ID unseen. Seen IDs and
counters persist across restarts. Approval rules stay on top unchanged:
one-time request ID, allow-latest only when exactly one request waits,
TOTP and lockout for risky approvals, panic blocks phone approvals and
reopen until turned off at the host.

Command bodies are exact shapes. `command` takes a fixed name
(`status`, `ready`, `score`, `story`, `stay`, `stopstay`, `sleep`,
`lock`, `screen`, `pause`, `resume`, `away`, `back`, `report`,
`audit`, `schedule`, `panic`) plus only the argument that command needs.
`allow`/`deny` take `request_id` (`latest` or 8 hex) and optional
6-digit `code`. There is no free-form command, path, URL or shell text
anywhere in the protocol. The host answers every command with a signed
`ack` envelope; Remote shows success only after that ack. A relay ack
only means delivered or queued.

## Reopen agent (`open_agent`)

Body is exactly `{"agent": "claude" | "codex" | "grok" | "muse"}`. Any
extra field rejects the whole command. Telegram form is `/open claude`
(and codex, grok, muse), same allowlist, same host handler, same audit
log. Sensitive class: live-only, 60-second expiry, never queued, panic
blocks it, rate limit 3 launches per agent per hour and 6 total per
hour, every attempt audited without secrets or paths.

App-first meaning: Claude desktop app, ChatGPT app for Codex, Grok Build
app, Muse Mac app. It never opens a terminal, a random app, a file, a
link or a command, and never restarts or unlocks anything. Result states
are `opened`, `already_open`, `not_installed`, `host_offline` (reported
by presence or ack timeout) and `failed` with a fixed reason code.

Mac: fixed app bundles in `/Applications` or `~/Applications`, bundle
identity checked against the expected app before launch, launched in the
background with an argument array, then verified running. Windows:
experimental; only Claude has a verified fixed install path today, the
others return `not_installed` until a real Windows machine verifies
them. Linux: planned; returns `not_installed` for now. A sleeping, off
or offline host returns host offline and nothing is queued.

## Relay API and abuse caps

- `GET /healthz`
- `POST /v1/rooms/<room>/register` with the verifier hash. One room, one
  verifier; a different verifier is refused.
- `GET /v1/rooms/<room>/ws` WebSocket. First message must be `auth`
  within 5 seconds. Then `envelope` and `delete_room` from clients;
  `auth_ok`, `presence`, `envelope`, `ack`, `error`, `room_deleted`
  from the relay.
- Caps: 16 KB messages, 1 host and up to 3 controllers per room, 60
  envelopes per minute per room, queue max 20 for 5 minutes, expiry more
  than 5 minutes plus skew refused, room creation rate limited per IP.
- Heartbeat is WebSocket protocol ping only (host about every 4
  minutes). No app heartbeat, no storage write per heartbeat. State
  sends on controller join, on change after commands, and every minute
  while a controller is connected.

Relay auth honesty: the relay stores only `sha256(relay-auth key)`. A
client sends that scoped key once inside TLS. A bad relay could join or
spam one room and see metadata; it still cannot read envelopes or fake a
command, because encryption and tag keys come from other HKDF labels.

## Failover and degradation

The relay list ships with the app or is set by the user on the host; a
relay can never inject new relay addresses, and there are no remote list
updates in phase 1. Host and controller rotate the list by room hash, so
they try relays in the same order, reconnect with backoff and jitter, and
fail over to the next relay. In 1.0.14 the default list holds the free
public relay above, used when you pair. A custom relay set by the user
wins over the default. Free relays fail closed at their caps instead of
billing; Remote says plainly when a command did not reach the host.
Telegram stays the fallback, free ntfy.sh is status only, and a
self-hosted ntfy server can still carry Remote buttons. Sovereign mode
blocks the default relay and any relay not marked as your own (`--own`).

Metadata honesty: a relay sees room ID, IP addresses, connection times,
message timing, queue class, expiry and padded size bucket. Encryption
hides content and command type, not that a pair is active.

## Web Push (phase 2)

Push is a doorbell, not a control channel, and it is not in 1.0.14. Phase 1 ships the Remote
service worker (generic notification, tap opens Remote; Android action
buttons, no buttons on iPhone) and stores a controller push subscription
sent inside the encrypted channel. Host-direct sending with per-pair
VAPID keys is phase 2: it needs reviewed pure-Python P-256 signing and
payload encryption, and must not be faked. Until then Telegram is the
wake fallback, and a closed iPhone Safari tab gets no alert.
