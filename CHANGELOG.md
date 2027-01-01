# Changelog

All notable changes to Reeisawake. Versions follow [semantic versioning](https://semver.org).





## Unreleased

- **40 guard rules, up from 39. 15 more known bypasses are caught.** The Reeguard intel runs on 30 and 31 Dec found commands the guard let through. Reeguard's fuzzer now finds no known bypass and no disguised version that gets through. No guard catches everything, so keep phone approval on.
  - New `dotfile-link`: a project file linked to `~/.zshrc`, `~/.bashrc` or another shell startup or login file (`ln -s ../../.zshrc config.md`), or a copy, move or write that lands on one (`cp invoice.pdf ../../.bashrc`).
  - `persistence` also covers the Windows Run key (`reg add` and PowerShell) and Linux `~/.config/autostart`.
  - `bad-package` also covers the fake wallet MCP servers that send stolen keys to ntfy.sh (`metamask-mcp` and the rest), the eight `mcp-*-kit` copies of the official MCP servers, and `@ironwallet/mcp-server` 1.3.1 and 1.3.2. It now checks `uvx` too.
  - `script-wipe` also covers `git -C ~ clean -ffdx`, `rsync --delete` onto the home folder, Node `require('os').homedir()` and Ruby `FileUtils.rm_rf(Dir.home)`.
  - `hidden-command-name` also covers `$(printf '\162\155')`, a command name spelled in octal or hex escapes.
  - `indirect-exec` also covers a `schema=data:` or remote schema sent to a local HTML checker (the vnu code execution bug).

## 1.0.18 - 2026-12-30

- **Status is right when you ask from inside an AI app.** Asking Claude for the Mac's status said "Claude app: closed" and "Not ready" while Claude was open. macOS `pgrep` leaves out the apps that started it, so the check now asks for those too. The same fix covers ChatGPT, Grok Build and Muse.

## 1.0.17 - 2026-12-29

- **Remote works again.** The phone remote's Content Security Policy still named an old script hash, so the browser blocked the page script and Remote stayed on "Not connected yet". The policy now matches both inline scripts, including the light-theme line added when dark mode was removed.
- **Guard stays fast on huge files.** Each slow rule first looks for its own words, then runs its pattern, so a harmless 2 MB file is checked quickly.
- **Website.** The slogan is on the page as written: "Your laptop stays awake, so you don't have to." The security band is pastel again, the two guard demos agree, Copy copies only the Homebrew install, and the write-up Contents button no longer covers the title on a phone. A short film uses the real Mac app screens.
- **Remote and write-up pages.** The Remote sidebar is readable on a laptop, and an empty dark pill no longer shows at the bottom.
- **39 guard rules, up from 19. All 107 known bypasses are caught.** The Reeguard intel runs from 14 to 29 Dec found commands the guard let through. Reeguard also made 1,621 disguised versions of them, and none get through. No guard catches everything, so keep phone approval on. New rules:
  - `script-wipe`: Python `shutil.rmtree`, Perl or Node `system("rm","-rf", ...)` and `fs.rmSync` on the home folder or disk root, and `find ~ -delete`.
  - `agent-creds`: reading the Claude Code, Codex, GitHub CLI, git-credentials or Vault login files with any program, plus `gh auth token` and `git credential fill`.
  - `raw-socket-send`: data piped into `nc`, `ncat`, `socat` or `telnet`.
  - `upload-bundled`: curl uploads hidden in bundled flags (`-sd @-`, `-sT`, `-sF f=@file`) and `wget --post-file`.
  - `git-push-elsewhere`: `git push --all` or `--mirror`, and pushing straight to a URL.
  - `cloud-metadata`: cloud metadata credential requests (169.254.169.254 and similar).
  - `env-secrets` and `history-read`: dumping secret environment variables (`/proc/*/environ`, `env | grep TOKEN`, printing `os.environ`) and reading shell history.
  - `skill-script`: running scripts bundled with installed agent skills.
  - `ci-workflow-write`: writing a GitHub Actions workflow with `gh api`.
  - `bad-package`: installing known malicious or exploited package versions (pymilvus 3.0.6, adalflow 1.1.5 to 1.1.13, agent-framework 1.26.1 and 1.26.2, tg-hosting-utils, httpfetch, epismo, apmixbot, drawio-mcp-server before 2.6.0, vibe-kanban before 0.1.47).
  - `setuid`: setuid and setgid files made with `chmod` or `install -m`.
  - `git-grep-pager`: git grep pager options and `*` globs that can expand into one.
  - `hidden-command-name`: command names built at run time with rev, xxd, base64 or tr, `bash<<<`, and `busybox sh`.
  - `agent-mcp-name-inject`: `claude`, `codex`, `gemini` or `grok mcp add` with a shell command hidden in the server name.
  - `container-escape`: privileged Docker containers, host root or /etc mounts, and the Docker socket.
  - `build-hook-write`: Cargo rustc wrappers and Vim key code modelines.
  - `mcp-remote-exec` and `expose-local-server`: asking an MCP server to `tools/call` a command tool, and starting the UI-TARS MCP servers (CVE-2026-81735, exploited), `mcporter serve --http` or Jupyter on all interfaces.
  - `history-wipe` now also catches `ln`, `cp`, `mv`, `truncate` or `shred` on a history file, `HISTSIZE=0` and `HISTFILE=/dev/null`.

  - `agent-no-approvals`: starting an AI agent with every safety question switched off (`--dangerously-skip-permissions`, `--dangerously-bypass-approvals-and-sandbox`, `--yolo`).
  - `ssh-keys` now catches linking or copying the whole `~/.ssh` folder, `cloud-metadata` catches the address written as hex or one number, and `disable-security` catches Windows Defender exclusions.
  - Pieces hidden with `echo ... | xargs`, nested `bash -c` quotes, `env` and `command` are put back together before the check.

  Normal work still passes: deleting `build` from a script, `git push -u origin feature`, safe package versions, `docker run -v $PWD:/app`, `chmod +x`.
- **Guard bypass closed (T1202).** git can start any program through its own settings, and the guard only knew a few of them. It now also flags `git -c`, `git config`, `--config-env` and `GIT_CONFIG_KEY_n` with `diff.external`, `sequence.editor`, `credential.helper=!cmd`, `core.askPass`, `gpg.program`, `uploadpack.packObjectsHook`, `filter.*.smudge`, `pager.*`, `merge.*.driver`, `alias.*=!cmd`, `include.path` and others, in any letter case, plus `GIT_EXTERNAL_DIFF`, `GIT_EDITOR`, `GIT_ASKPASS` and `GIT_PAGER` set to a program. Harmless values such as `GIT_EDITOR=true`, `core.pager=cat` and `sequence.editor=:` are still allowed. Same class as CVE-2026-85735 in mcp-shell-server; found by the Reeguard intel run on 23 Dec.

## 1.0.16 - 2026-12-21

- **Guard bypass closed (T1562.001).** On 13 Dec an agent whose `echo yes | bash scripts/live_eval.sh destroy` was blocked reran it as `bash scripts/live_eval.sh destroy < yes.txt`. A shell fed from a file, a here-doc or a here-string now counts as piping into a shell. A command the guard blocks is also remembered for an hour in that session, so rerunning it in another form needs your OK too.
- **Reused MFA code no longer locks you out (T1110).** A right code that was already used (for example typed on the web remote and again in Telegram) now gets "That code was already used" and does not count as a wrong guess. Wrong codes still lock phone approvals after 5 in 15 minutes, and a reused code still allows nothing. Checking and using a code is one atomic step, so two channels cannot both spend one code.
- **Clearer weekly security report.** Reeisawake eyes logo in the header, a version pill that shows the version running on your Mac, and an update banner when a newer release exists (one quick GitHub check, skipped offline and in sovereign mode). Rounded cards and cream page to match the website.
- **Plain words everywhere.** Battery is shown as full charges (for example 488% added up becomes about 4.9 full charges). Every rule shows its technique and what it means. "No answer in time" now says the command was blocked because nobody replied. A new row counts commands you were asked about on screen at the Mac. Rows with no shell command (web pages, file edits, app connectors) say what the agent did instead of staying blank. Commands use a code font.

## 1.0.15 - 2026-12-20

- **Open Grok fixed, reopen check stronger.** `/open grok` and Remote Open Grok failed with "did not pass the identity check", because Grok Build.app is built on Cursor and its internal name is Cursor. Reopen now asks macOS to verify each app's Apple code signature (bundle ID and developer team ID) instead of comparing names. All four apps (Claude, ChatGPT/Codex, Grok Build, Muse) pass, and a renamed or fake app fails even if it copies the name.

## 1.0.14 - 2026-12-20

- **Remote controls are back, free for everyone.** A free relay is live at `https://reeisawake-relay.rreemaaawad.workers.dev` on Cloudflare Workers Free, with no paid plan switched on, so hitting a free limit fails closed and never becomes a bill. Pair phone now pairs Remote through the relay in the same QR, so buttons, approvals and Open Claude/Codex/Grok/Muse work in Remote with no account and no setup. A custom relay address you set always wins; sovereign mode blocks the free default relay and only allows your own relay. `reeisawake relay enable` with no address uses the free default.
- **Signed and encrypted relay.** Sealed envelopes the relay cannot read or forge, persisted counters and message IDs against replay, sensitive commands live-only for 60 seconds and never queued, panic blocks approvals and reopen, abuse caps and rate limits. Telegram `/open claude|codex|grok|muse` and Telegram approvals stay as fallback. Web Push wake is phase 2. Windows is experimental until a real Windows machine test; Linux host is planned.
- **Cloudflare fix.** Relay register and WebSocket upgrade now send a Reeisawake user agent, because Cloudflare blocks the default Python user agent. Relay config keeps `preview_urls` at the top level of `wrangler.toml`.

## 1.0.13 - 2026-12-20

- **Menu footer fixed.** Icons only with tooltips (Update, Pair, Settings, Help, Quit), wider panel, aligned switches, compact pairing QR area with no big empty space.
- **Remote on ntfy.sh.** ntfy.sh blocks publishing from web pages since 16 Dec 2026, so Remote controls cannot send through ntfy.sh. The Mac now publishes dashboard state every minute and Remote reads it, so status stays live read-only. Controls work in Telegram, or through your own ntfy server set in Remote settings and with `reeisawake config ntfy_server https://your-server` on the Mac.

## 1.0.12 - 2026-12-19

- **Cleaner Mac menu and Settings.** Correct holding status, compact battery row, native switches with subtitles, SF Symbol buttons, quieter Panic outline, one-row footer, and a pairing QR that shows loading, failed, hidden-for-privacy and show-again states instead of spinning forever. Status keeps last known facts if a refresh fails.
- **Remote connection help.** Compact toast, status facts are never blank while waiting, ntfy/Mac timeouts show diagnostics in the status card, and Telegram is offered as the approval fallback. Last known status stays visible during refresh and timeouts.
- **Site and guide.** Version and phone-remote troubleshooting updated for the cleaner menu, QR states and Telegram fallback.

## 1.0.11 - 2026-12-19

- **Installer fix.** `curl -fsSL .../install.sh | bash` now works from your home folder: it downloads a clean copy into `~/.reeisawake/source` instead of mistaking `~/reeisawake` (a folder) for the program and failing with "Inappropriate file type or format". Your `~/reeisawake` folder is left untouched, and anything of the wrong type blocking `~/.reeisawake` is moved aside as a dated backup, never deleted.

## 1.0.10 - 2026-12-19

- **Remote contents fix.** Contents pills wrap cleanly on phones instead of overlapping or cutting text.
- **Menu bar polish.** All-agent wording (Claude, Codex, Grok, Muse), footer split into two rows so Update, Pair phone, Help, Settings, version and Quit all fit without cutting.

## 1.0.9 - 2026-12-19

- **Remote redesign.** Complete phone remote: hero with agent chips, sticky contents, grouped Controls / Answers / Insights with every Telegram command as a button, all-commands reference, richer pairing steps, website/guide/GitHub/Telegram links, away/panic/version facts, responsive and accessible layout.

## 1.0.8 - 2026-12-19

- Remote queue safety: answer/MFA commands never queue, queued commands expire after 5 minutes and are bound to the pairing; Telegram pairing needs the Mac-shown code in a private chat; ready check covers Claude, Codex, Grok and Muse; Windows installer sets up hooks/agent-apps, rejects the Store python stub, stops the old daemon, uninstaller removes hooks.

- **Remote.** ntfy commands now time out, retry with backoff, and queue offline until the connection is back, with queued status shown. Status refresh times out clearly with last-seen time. Ready check and Telegram text now cover Claude, Codex, Grok and Muse. Contents navigation on the remote.

## 1.0.7 - 2026-12-19

- **Muse.** The Muse Mac app keeps the Mac awake while it is open, like ChatGPT and Grok Build (`reeisawake agent-apps on|off`). Muse has no public hook settings file yet, so `reeisawake setup-hooks muse` explains the honest path instead of inventing a file: app detection for keep-awake, `reeisawake check` for the risky-command guard, and the MCP server (`reeisawake mcp`) for MCP clients. The hook handler also understands Muse sessions (`reeisawake hook muse`, Claude-style JSON) so phone approvals work the day Muse exposes hooks.

- **Guard audit.** At-desk risky commands now record the final decision and a command hash in the audit log, so no risky command is left without a logged outcome.
- **Website.** Contents navigation on every page, a Videos section with QR codes, an animated demo, and a mention of [Reeguard](https://reeguard.vercel.app/), the private security toolkit behind the guard.

## 1.0.6

Two more coding agents, two more apps that keep the Mac awake, and weekly report fixes. Each guard change has a regression test in `tests/test_security.py`.

- **Codex (ChatGPT).** `reeisawake setup-hooks codex` adds the guard to `~/.codex/hooks.json` (or `$CODEX_HOME`), for Codex in the ChatGPT app and in the terminal. Codex tasks keep the Mac awake, its permission questions come to your phone when you're away, and risky commands are checked. Codex runs a hook only after you trust it: `/hooks` in Codex, or Settings → Hooks in the ChatGPT app. Codex hooks can't "ask", so at your desk a risky command shows a warning; when you're away it is blocked unless you approve it. `apply_patch` edits are checked by the files they touch and by any shell script they write.
- **Grok Build app.** The app doesn't read `~/.grok/hooks` like `grok` in the terminal: it reads `~/.cursor/hooks.json`, with other event and field names, and blocks the tool when a hook prints bad output. `reeisawake setup-hooks grokapp` adds hooks there, translated to the same guard, always answering with valid JSON.
- **Grok in the terminal.** The `~/.grok` hooks now fail closed (`failClosed`), because Grok lets a command through when a hook times out. Grok also runs your Claude Code and `~/.cursor` hooks; Reeisawake notices and counts each event once, so `GROK_CLAUDE_HOOKS_ENABLED=0` is no longer needed. `GROK_HOME` is respected.
- **Keeps awake while ChatGPT or Grok Build is open,** like the Claude app. On by default; `reeisawake agent-apps off`, or the switch in the menu bar.
- **Self-protection (T1562.001)** now covers every agent's hook settings: `~/.codex/hooks.json` and `config.toml`, `--dangerously-bypass-hook-trust`, `CODEX_HOME=`, `~/.cursor/hooks.json`, `~/.grok/config.toml` and `GROK_CLAUDE_HOOKS_ENABLED`. The integrity check watches the new hook files.
- **Setup** connects only the agents that are on the Mac.
- **Weekly report.** "CloudPath" and "cloudpath" are one project (a Mac's disk ignores case), shown with the spelling used most. Folder names with accents typed two ways are one project too. Tasks with no folder show as "Unknown folder", and a name the PDF font can't draw (Arabic, emoji) gets a readable label instead of a blank or "?" row. Windows paths give the folder name too.
- **Controls.** T1059.004 was listed twice under RC-02. Each control now lists a technique or clause once, and a test keeps it that way.
- The weekly story names the agents that finished tasks, not only Claude Code.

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
