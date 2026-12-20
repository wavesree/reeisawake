# Reeisawake relay

Author: Reema A A Awad

Status: **live and free for all users in Reeisawake 1.0.14**. The
public relay is `https://reeisawake-relay.rreemaaawad.workers.dev`.
Pair phone QR pairing uses it by default, so Remote controls,
approvals and reopen work in Remote. A custom relay you set wins over
the default. Sovereign mode blocks the default relay. Telegram stays
the fallback, and free ntfy.sh is status only.

The relay is a dumb pipe with a small mailbox. Your phone and computer
send sealed, signed letters. A relay branch passes each letter on, but it
cannot read it or fake your signature. If one branch is busy or closed,
another configured branch can carry it. Protocol details:
[docs/relay-protocol.md](../docs/relay-protocol.md).

What is here:

- `cloudflare/` Workers + Durable Objects relay, deploy-ready on the free
  plan. One room per pairing, WebSocket hibernation, abuse caps.
- `selfhost/relay_server.py` the same protocol as a plain Python
  standard-library server, for community or bring-your-own hosting behind
  TLS, and for local testing.
- `test-vectors.json` shared Python/JavaScript envelope vectors.

## Deploy your own on Cloudflare Free (exact steps, no card, never paid)

Workers Free is $0 and needs no credit card to start. Workers Paid is a
separate $5/month plan: never click upgrade, never add a payment method.
On the free plan, going over a limit makes operations fail until 00:00
UTC. It does not become a bill.

1. Open `dash.cloudflare.com/sign-up` in your own browser. Sign up with
   your email and a strong password. Verify the email. Skip every offer
   to add a website, domain, or paid plan. **If a card screen appears,
   stop and close it.** Free signup must not need a card.
2. Turn on two-factor authentication in your profile settings.
3. Open Workers and Pages in the dashboard. Confirm the plan shows
   Workers Free. Do not click Change plan or Upgrade anywhere.
4. On your Mac, in Terminal, go to this repo's relay folder and log in:

       cd ~/reeisawake/relay/cloudflare
       npx wrangler login

   The browser opens; log in, scroll, click Allow.
5. Deploy:

       npx wrangler deploy

   The first deploy may ask you to pick a `workers.dev` subdomain. Pick a
   plain name you are happy to show users. The relay address becomes
   `https://reeisawake-relay.<subdomain>.workers.dev`.
6. Check the health address in a browser: the relay address plus
   `/healthz` should show `{"ok":true,"service":"reeisawake-relay","version":1}`.
7. Only share the relay address. Never share your password, API token, or
   account ID.

If any screen asks for a card or a paid plan, that is the wrong path.
Stop, screenshot it, and ask before clicking anything.

## Use a relay

Most users need no setup: update to 1.0.14, open **Pair phone**, scan
the QR code, and Remote is paired through the free default relay.

To use your own relay instead, it wins over the default. On the
computer:

    reeisawake relay enable https://reeisawake-relay.<subdomain>.workers.dev
    reeisawake relay pair phone

Open the pairing link on your phone, then Add to Home Screen. The secret
leaves the address bar at once. Treat the link like a password.

More commands: `reeisawake relay status`, `reeisawake relay revoke <id>`,
`reeisawake relay reset`, `reeisawake relay disable`. Up to 3 controllers
can pair, each with its own secret, so revoking one phone does not revoke
the others. You can pass several relay addresses to `relay enable`; host
and phone try them in the same failover order.

Sovereign mode blocks the default relay. Your own relay can run only
when you mark it as your own:
`reeisawake relay enable https://your-relay.example --own`.

## Self-host the plain relay

Local test (loopback only):

    python3 relay/selfhost/relay_server.py --port 8788
    curl http://127.0.0.1:8788/healthz

For real use, put TLS in front (for example Caddy or nginx reverse
proxying to `127.0.0.1:8788`, WebSocket upgrade included), then point
Reeisawake at the public `https://` address. The server refuses to bind
beyond loopback without `--i-know-this-is-plain-http`, because pairing
auth must only travel over TLS.

## Limits, honestly

- Free relays have caps and fail closed at the cap. At busy times
  service may slow down or pause, and Remote says clearly if a command
  did not reach your computer. Use Telegram or your own server then.
  It will not quietly become a bill.
- A relay sees room ID, IP addresses, connection times, message timing,
  queue class, expiry and padded size. It cannot read commands or fake
  them. Encryption hides content, not that a pair is active.
- A sleeping, off or offline computer is offline. Sensitive commands
  (allow, deny, panic, lock, sleep, reopen agent) are live-only and are
  never queued.
- Closed-phone wake (host-direct Web Push) is phase 2, not in 1.0.14.
  Telegram stays the wake and approval fallback. On iPhone, a Home Screen web app
  notification has no Allow or Deny buttons: tap it, open Remote, answer
  inside. On Android, notification buttons can work.
- Mac is the tested host. Windows is experimental until a real Windows
  machine test; reopen there only verifies Claude today and returns
  not installed for Codex, Grok and Muse. Linux host support is planned;
  reopen returns not installed there for now.
