# Keep your alerts in the UAE: host your own ntfy server

In 1.0.14, Pair phone pairs Remote through the free public relay by default, so controls, approvals and reopen work in Remote. Free ntfy.sh is status only since 16 Dec 2026, because it blocks web pages from sending. Telegram stays the fallback. If you want the data to stay in a place you control (data sovereignty), switch on sovereign mode: it blocks the default relay, Telegram and public ntfy.sh. Then use your own ntfy server below, or your own relay marked as your own.

## What you need

- A small Linux server in the UAE: a VM in a UAE cloud region, or a machine at home or at work.
- A domain name, for example `ntfy.example.ae`, pointing to that server.
- Docker.

## Steps

1. **Start ntfy** with Docker:

   ```bash
   docker run -d --name ntfy --restart unless-stopped \
     -p 80:80 -p 443:443 \
     -v /var/cache/ntfy:/var/cache/ntfy -v /etc/ntfy:/etc/ntfy \
     binwiederhier/ntfy serve
   ```

   Use ntfy **v2.38.4 or newer**, and update it regularly (`docker pull binwiederhier/ntfy`, then recreate the container). Older versions have published flaws: CVE-2026-39087 (server-side request forgery, fixed in 2.22.0), a web push allow-list bypass (fixed in 2.38.3) and a missing authorization check on web push subscriptions (fixed in 2.38.4). Check the [ntfy releases](https://github.com/binwiederhier/ntfy/releases) for newer advisories.

2. **Turn on HTTPS.** Put it behind a reverse proxy such as Caddy, which gets a free certificate for you, or follow the TLS section of the ntfy docs. Reeisawake only accepts `https://` addresses.

3. **Lock it down.** In `/etc/ntfy/server.yml`, set `auth-default-access: deny-all` and create a user and an access token. Only someone with the token can then read or send messages.

4. **Point Reeisawake at it:**

   ```bash
   reeisawake config ntfy_server https://ntfy.example.ae
   reeisawake setup ntfy            # paste the access token when asked
   reeisawake sovereign on AE
   reeisawake datamap               # check: no third-party cloud for alerts
   ```

5. **Phone:** in the ntfy app, add your server under Settings → Default server. Then scan the Pair phone QR code again from the Reeisawake menu. In Remote settings, set the same server and paste the access token if you created one, because the pairing QR does not carry the token.

## What sovereign mode changes

| Channel | Normal | Sovereign mode |
|---|---|---|
| Your own ntfy server | used | used |
| Public ntfy.sh | status only | **blocked** |
| Default free relay | used on Pair phone pairing | **blocked** |
| Your own relay, marked `--own` | used, and wins over the default | used |
| Telegram | fallback | **blocked** |
| Updates from GitHub | when you press Update | when you press Update (code only, no personal data) |

Everything else (audit log, config, reports) never leaves the Mac.
