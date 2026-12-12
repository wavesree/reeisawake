# Changelog

All notable changes to Reeisawake. Versions follow [semantic versioning](https://semver.org).





## 1.0.5

A security review of every way data gets into Reeisawake. Each fix has a regression test in `tests/test_security.py`. Known public bypasses of AI-agent command checks were replayed too: 1.0.4 caught 8 of 17, 1.0.5 catches all 17.

- **Self-protection (T1562.001).** A new rule, `reeisawake-tamper`, treats any attempt by an AI agent to change, read or stop Reeisawake as risky: answering its own approval, reading the settings (MFA secret, tokens), turning features off, stopping the background services, or editing the agent hook settings. Before this, a prompt-injected agent could have approved its own risky command.
- **Harder to hide a risky command (T1027).** Commands are also checked after undoing simple tricks (`c\url`, `cu''rl`, `"cu"rl`, `${IFS}`, `$'…'`). New patterns catch `bash <(curl …)`, `sh -c "$(curl …)"`, `eval "$(curl …)"` and downloads piped into Python, Perl, Ruby, Node or PHP. A shell script an agent writes is checked before it is saved.
- **Fail closed.** If the safety check itself crashes on a risky command, Claude Code now asks you, and other agents are stopped. Before, the command ran.
- **MFA brute-force lock (T1110).** 5 wrong codes in 15 minutes lock allowing from the phone for 30 minutes and alert you. Deny still works.
- **Cancel a leaked phone link (T1078).** `reeisawake remote reset`, or 🔁 New link in the pairing window, makes a new secret link. The old one stops working within a minute.
- **Indirect command execution (T1202).** A new rule, `indirect-exec`, catches programs hidden in another tool's options (`rg --pre`, `tar --checkpoint-action=exec`, `git -c core.sshCommand`, ssh `ProxyCommand`, `zip -TT`) and code that downloads and runs itself (`exec(urlopen(…))`). Planting a project `.mcp.json` is now covered by self-protection, after CVE-2025-59536.
- **Found by fuzzing.** Reeguard's mutation fuzzer turned the known bypasses into 482 new variants and found 63 that got through, using 6 tricks: hex-encoded names (`$'\x63url'`), reversed text piped into a shell (`| rev | sh`), `xargs`, `$(printf rm)`, commands split across variables (`a=cu;b=rl;$a$b`) and full paths (`/usr/bin/curl`). All 6 are now undone before matching, and a new rule, `pipe-into-shell`, flags any text piped into a shell. A rerun finds no real bypass.
- **Whole scripts are checked.** A risky line can no longer hide after the first 20 KB of a script an agent writes.
- **No slow patterns (ReDoS, CWE-1333).** Every check stays under a second on a 2 MB crafted input.
- **https only.** Reeisawake's web requests refuse anything but `https://` and addresses with line breaks, which also rules out the `data:` URL header injection in Python's urllib (CVE-2025-15282).
- **Self-hosting guide** now asks for ntfy v2.38.4 or newer, because of CVE-2026-39087 and two web push advisories.
- **Honeytokens** are now caught through globs (`~/Secrets*/`) and split spellings, and reading one also marks the session as unsafe.
- **Phone input.** `/stay inf`, `nan` or negative hours are refused instead of breaking the Telegram listener, and one bad message no longer stops the others.
- **Phone remote page.** A Content Security Policy, no referrer, and only `https://` alert servers, from a link or typed in. The ntfy setup also requires `https://`.

## 1.0.4

- After an update, Reeisawake shows one short note about what changed. It never shows on a fresh install, and never twice. You can open it again from 👀 → ❓ Help → 🆕 What's new, or with `reeisawake whats-new`.
- The website shows a proper picture and description when its link is shared on LinkedIn and other sites.
- The setup guide has a 35-second video of the whole Mac setup, with captions.
## 1.0.3

- User testing: a ⭐ Feedback button in the menu bar app, the SwiftBar menu and the Windows tray, and a new `reeisawake feedback` command. They open a short GitHub form with the version filled in.
- About a week after first use, Reeisawake asks once, politely, for feedback. It never asks again.
- Website: a "Help test Reeisawake" section and an "In user testing" badge at the top.
- New step-by-step guide page with fixes for common problems, plus a "Need help?" section and LinkedIn contact on the website.
- ❓ Help menu in the app: guide, Report a problem (copies a health report with no secrets and opens the form) and feedback. New commands: `reeisawake guide`, `reeisawake support`.
- Fixed: Settings buttons (Connect to the Claude app, Disconnect, Check now and others) showed their answer at the bottom of the window, out of sight. Answers now pop up where you can see them.
- Settings shows whether the Claude app is connected.
## 1.0.2

- Phone remote, dark mode: the "Ready for Claude" row and the status boxes are readable now, and long values no longer spill into the next box.
- Phone remote: recent activity shows plain words ("Saved file fingerprint", "Setup finished") instead of internal names.
- Fixed: updating could send a false "Reeisawake was changed" integrity alert. The installer now tells the service it is installing, and the check waits until the new fingerprint is saved.
## 1.0.1

- Fixed: the phone remote could fail with "too many messages" (HTTP 429). The Mac now listens to ntfy over one long-lived streaming connection instead of asking every 3 seconds, which went over ntfy.sh's per-connection limit and blocked the phone on the same Wi-Fi too. It also waits longer before retrying if ntfy says "too many requests".
- The phone remote now says why a command could not be sent.
## 1.0.0
- **Windows version:** the same service and guards on Windows 10 and 11, with a tray icon (living eyes) and a PowerShell installer. It needs no admin rights: "close lid → do nothing" is set for your user only and put back on release, plus `SetThreadExecutionState` stops idle sleep.
- **AI:** an MCP server, so the Claude app can check status, readiness and the security score, keep the Mac awake for up to 12 hours and check commands. It deliberately can't approve or deny requests.
- **Plain English:** text "keep it awake for 3 hours", "lock it" or "is it ready?" to the Telegram bot or ntfy; `reeisawake ask`.
- **Trust:** a CycloneDX SBOM, a notarisation script for when there is an Apple Developer ID, a vulnerability disclosure policy and this changelog.

## 0.7.0
- GRC and SOC: a 24-control catalogue mapped to ISO/IEC 27001:2022, NIST CSF 2.0, the UAE IA Standard, Dubai ISR and the UAE PDPL; a Mac security score; SIEM export (CEF, LEEF, JSON); a MITRE ATT&CK Navigator layer.
- Data sovereignty: a data map and sovereign mode.
- Achievements and a weekly story.

## 0.6.0
- Guard mode: network attack (ARP spoofing) alert, new USB device alert, panic button, self-integrity check.
- AI security: prompt-injection tripwire, honeytokens, MFA (TOTP) for risky approvals.
- Decision: no intruder photo (UAE Federal Decree-Law 34/2021 Art. 44).

## 0.5.0
- Welcome guide, QR phone pairing, living-eyes icon, "ready for Claude" check, battery time left, morning recap, sounds.

## 0.4.0
- Mac menu bar app, phone remote, keep screen on, Claude app auto-reopen, Wi-Fi watch, schedules, trusted networks, lid-open alert and lock, Homebrew, security write-up.
