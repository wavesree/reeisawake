# Reeisawake threat model

Author: Reema A A Awad

A **threat model** lists what we protect, who could attack it, how, and what stops them. This one uses **STRIDE**, a common checklist from Microsoft. It has six kinds of threat: **S**poofing (pretending to be someone), **T**ampering (changing data), **R**epudiation (denying you did something), **I**nformation disclosure (leaking data), **D**enial of service (stopping it from working) and **E**levation of privilege (getting more power than allowed).

## 1. What we protect (assets)

| Asset | Why it matters |
|---|---|
| Your source code and files | An agent running unattended could delete or leak them |
| Secrets (API keys, SSH keys, `.env`, Keychain) | Stolen secrets give attackers access to your accounts |
| Approval decisions | A fake "Allow" lets a dangerous command run |
| The audit log | It's the record of what happened while you were away |
| The Mac itself (battery, heat) | A laptop kept awake in a bag could overheat or run flat |
| Admin rights | The tool needs a small piece of them to stop lid-close sleep |

## 2. Trust boundaries (where data crosses from one "zone" to another)

```
 [AI agent] --hook JSON--> [reeisawake hook] --files--> [daemon] --HTTPS--> [ntfy.sh / Telegram] --> [your phone]
                                   |                        |
                              audit.log               sudo pmset (root)
```

1. **Agent → Reeisawake.** The agent's commands can't be trusted: the AI might be wrong, or manipulated by a malicious README (this trick is called *prompt injection*).
2. **Mac → Internet → Phone.** Messages pass through third-party servers.
3. **User → Root.** Stopping lid-close sleep needs admin rights.

## 3. Threats and mitigations (STRIDE)

| # | Threat | STRIDE | Mitigation in Reeisawake | Leftover risk |
|---|---|---|---|---|
| T1 | Someone sends a fake "allow" to the ntfy reply topic | Spoofing | Topic name is ~24 random characters (as hard to guess as a password). Each request has a random ID that works once and expires. "Allow latest" only works when exactly **one** request is waiting. Optional ntfy access token. | Anyone who learns the topic can answer. Self-host ntfy or use a token for more security. |
| T2 | A stranger messages your Telegram bot to approve | Spoofing | Only callbacks and commands from your own `chat_id` are accepted. | If your Telegram account is taken over, so are approvals. |
| T3 | A prompt-injected agent runs a destructive or data-stealing command while you're away | Elevation / Info disclosure | A risky-command guard with 19 rules mapped to MITRE ATT&CK, checked again after undoing common hiding tricks. A self-protection rule stops the agent from switching Reeisawake off or approving its own request, and a crash in the check stops the command instead of allowing it. When you're away, a risky command needs a phone approval, and if nobody approves it, it's **blocked**. At your desk, it forces an "ask" prompt. | Pattern matching can be bypassed (e.g. hiding a command in a script file). It's a safety net, not a sandbox. |
| T4 | Secrets leak into phone notifications (stored by ntfy/Telegram) | Info disclosure | Secret redaction (keys, tokens, passwords, JWTs, private keys, URL passwords) runs before anything is sent or logged. Only short summaries are sent, never code. | New secret formats may slip through. Custom patterns can be added. |
| T5 | Someone edits the audit log to hide what happened | Tampering / Repudiation | SHA-256 hash chain: each line includes the previous line's hash. `audit verify` finds any changed or deleted line. The weekly PDF carries the latest fingerprint off the Mac. | Someone with full access to your account could rewrite the *whole* chain. The fingerprint copy in your phone's PDF helps detect this. |
| T6 | The admin permission is abused to run other root commands | Elevation | The sudoers rule allows exactly `pmset -a disablesleep 0` and `1`, nothing else. It is checked with `visudo` before it's installed. | Malware on your account could keep the Mac awake (annoying, not dangerous). |
| T7 | Reeisawake crashes while holding the Mac awake → battery drain / heat | Denial of service | Watchdog (every 60 s) restores normal sleep. launchd restarts the service, and on start it releases any old hold. | If both the service and the watchdog are removed by hand, the setting stays. Fix with `reeisawake release`. |
| T8 | Overheating or a dead battery (Claude app mode / Stay awake can keep the Mac up for hours) | Denial of service | Heat guard (macOS thermal warnings), 10% battery floor, stuck-run release after 60 min. | macOS heat warnings are coarse. Never run it inside a closed bag. |
| T9 | A notification service is down, so no approvals arrive | Denial of service | Requests time out after 9 min and fall back to the normal terminal prompt. Risky commands are blocked when away. Since 16 Dec 2026 free ntfy.sh also blocks web-page publishing, so Remote is status only there and Telegram or a self-hosted ntfy server carries controls. | The task pauses until you're back. The planned federated relay is not live in 1.0.13. |
| T10 | Other local users read your config or log | Info disclosure | `~/.reeisawake` is mode 700, and files are 600 (only you can read them). Bot tokens are hidden in `config` output. | An admin on the same Mac can still read them. |
| T11 | Hook files are changed to remove Reeisawake | Tampering | `reeisawake doctor` shows whether hooks are installed. | Not prevented: the user owns these files. |

| T12 | Someone opens your Mac while you're away | Spoofing / Info disclosure | A lid-open alert goes to your phone with a "while you were away" report. It can optionally lock the screen at once (`lid_open_lock`), or you can send `/lock` from your phone. | The screen lock relies on macOS asking for your password after the display sleeps (System Settings → Lock Screen). |
| T13 | A fake "trusted" network (same router address) keeps the Mac awake in a public place | Spoofing | Trusted networks are matched by the router's hardware (MAC) address, which is better than the Wi-Fi name. | A MAC address can be copied, so this is a convenience guard, not strong authentication. |
| T14 | Someone gets the phone-remote link | Spoofing / Elevation | The link contains the secret topic, so it only goes to your private Telegram chat. The page keeps it only in that phone's browser storage and removes it from the address bar. The remote can't run commands, only switch modes, lock, sleep or answer requests. | Anyone holding the topic can use the remote. Use an ntfy access token or self-host ntfy for stronger protection. |
| T15 | A bad update is pushed and installed by the Update button | Tampering | Updates only come from your own GitHub repository (or your Homebrew tap of it) over HTTPS, with fast-forward-only pulls. The installer is tested in CI on a real Mac before release. | Whoever controls the GitHub account controls the code. Turn on two-factor login for GitHub. |
| T16 | Someone on the same Wi-Fi poisons the ARP table to read or change traffic (man-in-the-middle) | Spoofing / Tampering / Info disclosure | Network watch: alerts when another device uses the router's hardware address or it changes suddenly (T1557.002). All Reeisawake traffic uses HTTPS. | Detection only; the attacker may act before you react. A VPN removes most of the risk. |
| T17 | A malicious USB device (fake keyboard) is plugged in while you're away | Elevation / Tampering | New USB device alert to the phone (T1200), lid-open lock, `/panic`. | Detection only; it can't block the device. |
| T18 | A web page or file contains a prompt injection that steers the AI agent | Elevation / Tampering | Prompt-injection tripwire marks the session and makes commands, edits and web requests need approval for 30 min (ATLAS AML.T0051). Risky-command guard and honeytokens add more layers. | Pattern matching can miss new tricks and can flag harmless text. |
| T19 | Someone with access to your phone channel approves a risky command | Spoofing / Elevation | MFA: risky approvals need a one-time 6-digit TOTP code; codes can't be reused. Panic mode blocks all approvals until reset at the Mac. | If the authenticator app is on the same stolen, unlocked phone, MFA adds less. |
| T20 | Malware edits Reeisawake (program, LaunchAgents, hooks) or widens its sudo rule | Tampering / Elevation | Self-integrity check every 10 min with SHA-256 fingerprints and a sudo rule check (T1554); the fingerprint is written to the hash-chained audit log. | Malware with your user rights could also change the saved fingerprint; the audit log and the weekly report copy on your phone make that visible. |
| T21 | An "intruder photo" feature would capture people's images without consent | Legal / Privacy | Not built. UAE Federal Decree-Law 34/2021 Art. 44 forbids taking or keeping photos of people without consent; PDPL data minimisation. Alerts and lock instead. | — |
| T22 | An agent switches off or skips its own hooks (Codex `hooks = false`, `--dangerously-bypass-hook-trust`, `CODEX_HOME`; editing `~/.cursor/hooks.json` or `~/.grok/config.toml`) | Tampering / Elevation | Self-protection rule covers every agent's hook files and switches; Grok hooks fail closed (`failClosed`); Codex `apply_patch` is checked by the files it touches and any script it writes; the integrity check watches all four hook files (T1562.001). | Codex runs new hooks only after you trust them in `/hooks`, and some Codex tool paths skip hooks (OpenAI calls hooks a guardrail, not a boundary). At the desk Codex can't be made to ask, so it shows a warning. |

## 4. Design choices

- **Fail open for keep-awake, fail closed for risky commands.** If Reeisawake breaks, your agent still works normally (the hooks never crash it). But when you're away, a risky command needs an explicit yes.
- **Least privilege.** It runs as your normal user. Only one exact root command is allowed.
- **Data minimisation.** Code and prompts never leave the Mac. Notifications are short and redacted.
- **No extra dependencies.** It uses only the Python standard library, so there are fewer third-party packages that could be attacked (this is called a *smaller supply-chain attack surface*).

## 5. Remote today and the relay (code ready, not live)

Since 16 Dec 2026 free ntfy.sh blocks publishing from web pages. In version 1.0.13 the Remote web page therefore shows live status only on free ntfy.sh, because the host sends status out every minute and Remote reads it. Controls and approvals today go through Telegram, or through a self-hosted ntfy server where the Remote buttons can send. Example: tapping Sleep in Remote on free ntfy.sh cannot reach the Mac, and waiting will not fix it. Tapping Sleep in Telegram can.

A federated, signed and encrypted relay is implemented in this repo (daemon WebSocket client, Remote client, Cloudflare and self-host relay code in `relay/`, protocol in `docs/relay-protocol.md`). It is off by default, ships with no default relay address, is not in 1.0.13, and no public relay is deployed yet. Plain picture: a post office with many branches carries sealed, signed letters. A branch can pass a letter on, but it cannot read it or fake the signature. If one branch is busy or closed, another can carry the letter. A relay still sees room ID, timing, padded sizes, IP addresses, queue class, expiry and that a pair is active, even though it cannot read or forge commands. Envelopes are ChaCha20 plus HMAC-SHA256 encrypt-then-MAC with per-direction keys, persisted counters and seen IDs, exact body shapes, sensitive commands live-only for 60 seconds, and panic blocks approvals and reopen. Reopen-agent only launches four fixed known apps after a bundle identity check on Mac; extra fields, paths and arguments from the phone reject the whole command. The scoped relay-auth key shown to a relay can join or spam one room but cannot read or forge. Sovereign mode blocks relay unless the user marks the server as their own. Free public relays have limits, so service may degrade honestly at busy times instead of becoming a bill. Mac is the tested host, Windows is experimental until a real Windows machine test, and a Linux host is part of the planned design, not a 1.0.13 promise.

## 6. Ideas for later

- Sign the audit fingerprint with a key stored in the Secure Enclave
- Deploy a public free relay only after device tests, and keep this threat model current
- Host-direct Web Push wake (phase 2); Telegram is the fallback until then
- Use Claude Code's sandbox mode as a second layer
