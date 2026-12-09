# Security policy

Thank you for helping keep Reeisawake safe.

## Reporting a problem

Please **don't open a public issue** for security problems. Instead, use GitHub's private reporting: go to the **Security** tab of this repository and choose **Report a vulnerability**.

Please include what you found, how to reproduce it, and what an attacker could do with it. You'll get a reply as soon as possible.

## Scope

In scope: the `reeisawake` program, `install.sh` and `uninstall.sh`, the sudoers rule, the approval flow (ntfy, Telegram, Shortcuts), secret redaction, the risky-command guard and the audit log.

See [THREAT_MODEL.md](THREAT_MODEL.md) for known limits. For example, the risky-command guard is a safety net, not a sandbox.
