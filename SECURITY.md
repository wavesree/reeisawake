# Security policy and vulnerability disclosure

Thank you for helping keep Reeisawake safe.

## How to report

Please **don't open a public issue** for security problems. Use GitHub's private reporting instead: open the **Security** tab of this repository and choose **Report a vulnerability**. If you can't use GitHub, email **reeisawake@gmail.com** with "SECURITY" in the subject, and don't include working exploit code in the first email.

Please include what you found, the steps to reproduce it, the version (`reeisawake --version`), and what an attacker could do with it.

## What happens next

| Step | Target time |
|---|---|
| We confirm we received your report | 2 working days |
| First assessment and severity (CVSS v4.0) | 7 working days |
| Fix for a critical issue | 14 days |
| Fix for a high issue | 30 days |
| Fix for a medium or low issue | 90 days, or the next release |

This is a one-person open-source project, so these are targets, not guarantees. You'll be told if a target will be missed, and you'll be credited in the changelog unless you'd rather not be.

## Scope

In scope: the `reeisawake` program, the installers and uninstallers (`install.sh`, `windows/*.ps1`), the macOS sudoers rule, the menu bar app and Windows tray, the phone remote, the approval flow (relay, ntfy, Telegram, Shortcuts, MFA), secret redaction, the risky-command guard, the audit log, the integrity check and the MCP server.

Relay code in this repo (`relay/`, daemon and Remote relay clients) is in scope for reports. In 1.0.14 the free public relay at `https://reeisawake-relay.rreemaaawad.workers.dev` is live and is the default when you pair with Pair phone. A custom relay you set wins over the default, and sovereign mode blocks the default relay. Test only with your own pairing and your own devices. Do not flood the public relay or test against other users' rooms. Out of scope: ntfy.sh, Telegram, GitHub, Cloudflare and Apple services themselves; social engineering; attacks that need someone already in full control of the user's account.

## Good-faith research

Test only on your own devices and accounts. Don't access other people's data, don't disrupt services, and give us reasonable time to fix an issue before you publish it.

> Note for legal review: UAE Federal Decree-Law No. 34 of 2021 on Combatting Rumours and Cybercrimes covers unauthorised access to systems. This policy can't give permission to test systems that aren't yours, and its wording should be checked by a lawyer before anyone relies on it as a safe harbour.

Reeisawake is also checked with Reeguard, a private security toolkit. Its safe overview is at [reeguard.vercel.app](https://reeguard.vercel.app/) (no payloads or secrets; the repo stays private).

See [THREAT_MODEL.md](THREAT_MODEL.md) for known limits. For example, the risky-command guard is a safety net, not a sandbox.
