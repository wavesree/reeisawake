# Changelog

All notable changes to Reeisawake. Versions follow [semantic versioning](https://semver.org).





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
