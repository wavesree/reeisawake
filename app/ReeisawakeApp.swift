// Reeisawake for Mac: the menu bar app.
// It shows the status and runs the same `reeisawake` program you can use in Terminal,
// so the app and the background service always agree.
// Author: Reema A A Awad (github.com/wavesree). MIT License.

import AppKit
import CoreImage
import CoreImage.CIFilterBuiltins
import SwiftUI

// MARK: - Talking to the reeisawake program

enum CLI {
    static let python = "/usr/bin/python3"
    static var program: String { NSHomeDirectory() + "/.reeisawake/bin/reeisawake" }

    /// Runs `reeisawake <args>` in the background and returns what it printed.
    static func run(_ args: [String]) async -> String {
        await withCheckedContinuation { cont in
            DispatchQueue.global(qos: .userInitiated).async {
                let p = Process()
                p.executableURL = URL(fileURLWithPath: python)
                p.arguments = [program] + args
                let out = Pipe()
                let err = Pipe()
                p.standardOutput = out
                p.standardError = err
                do {
                    try p.run()
                } catch {
                    cont.resume(returning: "")
                    return
                }
                let data = out.fileHandleForReading.readDataToEndOfFile()
                let errData = err.fileHandleForReading.readDataToEndOfFile()
                p.waitUntilExit()
                var text = String(data: data, encoding: .utf8) ?? ""
                if text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, p.terminationStatus != 0 {
                    let e = (String(data: errData, encoding: .utf8) ?? "").split(separator: "\n").last.map(String.init) ?? ""
                    text = "⚠️ That didn't work" + (e.isEmpty ? "." : ": " + e)
                }
                cont.resume(returning: text)
            }
        }
    }
}

// MARK: - Model

@MainActor
final class Model: ObservableObject {
    static let shared = Model()
    @Published var s: [String: Any] = [:]
    @Published var lastMessage = ""
    @Published var blink = false
    @Published var pairLink = ""
    @Published var pairFailed = false
    @Published var pairHidden = false
    @Published var stateStale = false
    /// Called once, the first time the state loads, so the app can show the welcome guide.
    var onFirstState: ((Model) -> Void)?
    private var loadedOnce = false

    init(live: Bool = true) {
        guard live else { return }
        refresh()
        // Task loops instead of Timers: they stay on the main actor, so newer Swift
        // compilers (strict concurrency) accept them.
        Task { [self] in
            while true {
                try? await Task.sleep(nanoseconds: 15_000_000_000)
                self.refresh()
            }
        }
        scheduleBlink()
    }

    /// The eyes blink every few seconds, like a living thing (not while asleep).
    private func scheduleBlink() {
        Task { [self] in
            while true {
                try? await Task.sleep(nanoseconds: UInt64(Double.random(in: 4...8) * 1_000_000_000))
                if self.mood == "awake" || self.mood == "sleepy" {
                    self.blink = true
                    try? await Task.sleep(nanoseconds: 160_000_000)
                    self.blink = false
                }
            }
        }
    }

    func refresh() {
        Task {
            let out = await CLI.run(["state"])
            if let data = out.data(using: .utf8),
               let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] {
                self.s = obj
                self.stateStale = false
                if !self.loadedOnce {
                    self.loadedOnce = true
                    self.onFirstState?(self)
                }
            } else if self.s.isEmpty {
                self.s = [:]
            } else {
                self.stateStale = true
            }
        }
    }

    @Published var mfaURI = ""

    func startMFASetup() {
        Task {
            let out = await CLI.run(["mfa", "setup", "--json"])
            if let data = out.data(using: .utf8),
               let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
               let uri = obj["uri"] as? String {
                self.mfaURI = uri
            }
        }
    }

    func loadPairLink(new: Bool = false) {
        Task {
            let out = await CLI.run(new ? ["pair", "--new", "--json"] : ["pair", "--json"])
            if let data = out.data(using: .utf8),
               let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
               let link = obj["link"] as? String {
                self.pairLink = link
                self.pairFailed = false
                self.pairHidden = false
            } else {
                self.pairFailed = true
            }
            self.refresh()
        }
    }

    /// Runs a command, shows its answer for a few seconds, then refreshes.
    func act(_ args: [String]) {
        Task {
            let out = await CLI.run(args)
            let lines = out.split(separator: "\n").map(String.init).filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
            let first = lines.isEmpty ? "✔ Done" : String(lines[0].prefix(140))
            self.lastMessage = first
            self.refresh()
            try? await Task.sleep(nanoseconds: 8_000_000_000)
            if self.lastMessage == first { self.lastMessage = "" }
        }
    }

    func setLocal(_ key: String, _ value: Any) { s[key] = value }

    func bool(_ k: String) -> Bool { (s[k] as? Bool) ?? false }
    func int(_ k: String) -> Int? { (s[k] as? NSNumber)?.intValue }
    func str(_ k: String) -> String { (s[k] as? String) ?? "" }
    var schedules: [String] { (s["schedules"] as? [String]) ?? [] }
    var connected: Bool { !s.isEmpty }

    var mood: String {
        if !connected { return "asleep" }
        return str("mood").isEmpty ? (bool("holding") ? "awake" : "asleep") : str("mood")
    }

    /// nil = not checked yet
    var ready: Bool? { s["ready"] as? Bool }
    var readyProblems: [String] { (s["ready_problems"] as? [String]) ?? [] }

    var etaText: String? {
        guard let m = int("battery_eta_minutes") else { return nil }
        return m >= 60 ? "\(m / 60) h \(m % 60) min" : "\(m) min"
    }

    var icon: String {
        if !connected { return "💤" }
        if bool("paused") { return "⏸" }
        return bool("holding") ? "👀" : "💤"
    }

    var headline: String {
        if !connected { return "Reeisawake isn't running" }
        if bool("paused") { return "Paused" }
        return bool("holding") ? "Staying awake" : "Normal sleep"
    }

    var subline: String {
        if !connected { return "Run the installer again, then reopen Reeisawake." }
        if bool("paused") { return "Opening the lid switches it back on." }
        if stateStale { return "Showing the last known status." }
        switch str("reason") {
        case "claude_app": return "because an agent app is open"
        case "stay": return "because Stay awake is on"
        case "schedule": return "because of your schedule"
        case "working": return "because an agent task is running"
        default: return bool("holding") ? "Keeping your Mac reachable." : "Your Mac can sleep as usual."
        }
    }

    var batteryText: String {
        guard let pct = int("battery") else { return "No battery info" }
        let floor = int("battery_floor") ?? 10
        var text = "Battery \(pct)% · \(bool("on_ac") ? "plugged in" : "on battery") · sleeps at \(floor)%"
        if let eta = etaText { text += "\nAbout \(eta) left before it sleeps to save the battery" }
        return text
    }
}

// MARK: - Living eyes (the menu bar icon)

/// Draws the 👀 eyes as a small black-and-white picture that macOS colours to match the menu bar.
/// Moods: awake (looking around), sleepy (half closed), asleep (closed), alert (wide open), paused.
enum Eyes {
    static func image(mood: String, blink: Bool, size: CGFloat = 18) -> NSImage {
        let w = size * 1.5, h = size
        let img = NSImage(size: NSSize(width: w, height: h), flipped: false) { _ in
            NSColor.black.setStroke()
            NSColor.black.setFill()
            let eyeW = w * 0.42, eyeH = h * (mood == "alert" ? 0.86 : 0.74)
            for i in 0..<2 {
                let x = i == 0 ? w * 0.05 : w * 0.53
                let rect = NSRect(x: x, y: (h - eyeH) / 2, width: eyeW, height: eyeH)
                let closed = blink || mood == "asleep" || mood == "paused"
                if closed {
                    // a sleepy curve
                    let p = NSBezierPath()
                    p.lineWidth = 1.6
                    p.lineCapStyle = .round
                    p.move(to: NSPoint(x: rect.minX + 1, y: rect.midY))
                    p.curve(to: NSPoint(x: rect.maxX - 1, y: rect.midY),
                            controlPoint1: NSPoint(x: rect.minX + eyeW * 0.3, y: rect.midY - eyeH * 0.28),
                            controlPoint2: NSPoint(x: rect.maxX - eyeW * 0.3, y: rect.midY - eyeH * 0.28))
                    p.stroke()
                    continue
                }
                let outline = NSBezierPath(ovalIn: rect.insetBy(dx: 0.8, dy: 0.8))
                outline.lineWidth = 1.5
                outline.stroke()
                let r = eyeW * (mood == "alert" ? 0.2 : 0.26)
                let pupil = NSRect(x: rect.midX - r + eyeW * 0.08, y: rect.midY - r - eyeH * (mood == "sleepy" ? 0.12 : 0.02),
                                   width: r * 2, height: r * 2)
                NSBezierPath(ovalIn: pupil).fill()
                if mood == "sleepy" {
                    // heavy eyelid over the top half, kept inside the eye
                    NSGraphicsContext.saveGraphicsState()
                    NSBezierPath(ovalIn: rect.insetBy(dx: 0.8, dy: 0.8)).addClip()
                    NSBezierPath(rect: NSRect(x: rect.minX, y: rect.midY + eyeH * 0.05,
                                              width: eyeW, height: eyeH / 2)).fill()
                    NSGraphicsContext.restoreGraphicsState()
                }
            }
            if mood == "paused" {
                let bar = h * 0.32
                NSBezierPath(rect: NSRect(x: w * 0.46, y: h - bar - 1, width: 1.3, height: bar)).fill()
                NSBezierPath(rect: NSRect(x: w * 0.52, y: h - bar - 1, width: 1.3, height: bar)).fill()
            }
            return true
        }
        img.isTemplate = true
        img.accessibilityDescription = "Reeisawake: " + mood
        return img
    }
}

// MARK: - QR code for pairing the phone

enum QR {
    static func image(_ text: String, scale: CGFloat = 8) -> NSImage? {
        let f = CIFilter.qrCodeGenerator()
        f.message = Data(text.utf8)
        f.correctionLevel = "M"
        guard let out = f.outputImage?.transformed(by: CGAffineTransform(scaleX: scale, y: scale)) else { return nil }
        let rep = NSCIImageRep(ciImage: out)
        let img = NSImage(size: rep.size)
        img.addRepresentation(rep)
        return img
    }
}

struct PairView: View {
    @ObservedObject var m: Model
    var compact = false

    var body: some View {
        VStack(spacing: 10) {
            if !compact {
                Text("📱 Pair your phone").font(.title2.weight(.semibold))
            }
            Text("Point your iPhone camera at this code and open the link. Then tap Share → Add to Home Screen. "
                 + "You get buttons to keep the Mac awake, lock it, check it's ready for your agents and answer Claude, Codex, Grok or Muse.")
                .font(.callout).foregroundStyle(.secondary).multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            if let img = m.pairLink.isEmpty ? nil : QR.image(m.pairLink) {
                Image(nsImage: img).interpolation(.none).resizable()
                    .frame(width: 150, height: 150)
                    .padding(10).background(.white, in: RoundedRectangle(cornerRadius: 12))
            } else if m.pairFailed {
                VStack(spacing: 8) { Image(systemName: "wifi.exclamationmark"); Text("Could not make a pairing code."); Button("Try again") { m.pairFailed = false; m.loadPairLink() } }
                    .frame(maxWidth: .infinity, minHeight: 84)
            } else if m.pairHidden {
                VStack(spacing: 8) { Image(systemName: "eye.slash"); Text("Code hidden for privacy."); Button("Show code again") { m.pairHidden = false; m.loadPairLink() } }
                    .frame(maxWidth: .infinity, minHeight: 84)
            } else {
                VStack(spacing: 8) { ProgressView(); Text("Making your private code…").font(.caption).foregroundStyle(.secondary) }
                    .frame(maxWidth: .infinity, minHeight: 84)
            }
            Text("Keep this code private: anyone who scans it can control your Mac's sleep.")
                .font(.caption).foregroundStyle(.secondary).multilineTextAlignment(.center)
            HStack {
                Button("Copy link") {
                    NSPasteboard.general.clearContents()
                    NSPasteboard.general.setString(m.pairLink, forType: .string)
                }
                Button("Send to Telegram too") { m.act(["remote"]) }
            }
            .disabled(m.pairLink.isEmpty)
            Button("New link (old one stops working)") {
                m.pairLink = ""
                m.loadPairLink(new: true)
            }
            .font(.caption)
            .help("Use this if someone else may have your link or QR code. Scan the new code on your phone afterwards.")
        }
        .padding(compact ? 0 : 20)
        .frame(width: compact ? nil : 380)
        .onAppear { if m.pairLink.isEmpty { m.loadPairLink() } }
        .task(id: m.pairLink) { if !m.pairLink.isEmpty { try? await Task.sleep(nanoseconds: 60_000_000_000); m.pairLink = ""; m.pairHidden = true } }
        .onDisappear { if !m.pairLink.isEmpty { m.pairHidden = true }; m.pairLink = "" }
    }
}

// MARK: - Welcome guide (first launch)

struct StepRow<Content: View>: View {
    let number: Int
    let title: String
    let done: Bool
    @ViewBuilder let content: Content
    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Text(done ? "✓" : "\(number)")
                .font(.system(size: 13, weight: .bold))
                .frame(width: 26, height: 26)
                .background((done ? Color.green : Color.accentColor).opacity(0.18), in: Circle())
            VStack(alignment: .leading, spacing: 6) {
                Text(title).font(.headline)
                content
            }
            Spacer(minLength: 0)
        }
    }
}

struct WelcomeView: View {
    @ObservedObject var m: Model
    var close: () -> Void = {}
    @State private var showQR = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                HStack(spacing: 12) {
                    Image(nsImage: Eyes.image(mood: "awake", blink: false, size: 30))
                        .renderingMode(.template).foregroundStyle(.primary)
                    VStack(alignment: .leading) {
                        Text("Welcome to Reeisawake").font(.title.weight(.semibold))
                        Text("Keeps your Mac awake, lid closed too, so Claude, Codex, Grok and Muse can always reach it.")
                            .foregroundStyle(.secondary)
                    }
                }
                StepRow(number: 1, title: "Allow lid-closed mode", done: m.bool("permission")) {
                    Text("macOS asks for your Mac password once. Reeisawake can then only switch sleep off and on, nothing else.")
                        .font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                    if !m.bool("permission") { Button("Allow…") { m.act(["permission"]) } }
                }
                StepRow(number: 2, title: "Stay awake while an agent app is open", done: m.bool("claude_app_mode")) {
                    Toggle("Recommended, so your agents can reach this Mac", isOn: Binding(
                        get: { m.bool("claude_app_mode") },
                        set: { v in m.setLocal("claude_app_mode", v); m.act(["claude-app", v ? "on" : "off"]) }))
                }
                StepRow(number: 3, title: "Coding agents (optional)", done: m.bool("claude_code_hooks")) {
                    Toggle("Stay awake during agent tasks and ask my phone before risky commands", isOn: Binding(
                        get: { m.bool("claude_code_hooks") },
                        set: { v in m.setLocal("claude_code_hooks", v)
                            m.act(v ? ["setup-hooks", "claude"] : ["remove-hooks", "claude"]) }))
                }
                StepRow(number: 4, title: "Pair your phone", done: m.bool("phone")) {
                    if showQR {
                        PairView(m: m, compact: true)
                    } else {
                        Button("Show the QR code") { showQR = true }
                    }
                }
                StepRow(number: 5, title: "Lock the screen when the lid opens",
                        done: m.str("screen_lock") == "immediate") {
                    Text(m.str("screen_lock") == "immediate"
                         ? "Your Mac already asks for the password straight away. 👍"
                         : "Your Mac stays unlocked a little while after waking. Set \"Require password\" to \"Immediately\" so nobody can use it while you're away.")
                        .font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                    if m.str("screen_lock") != "immediate" {
                        Button("Open Lock Screen settings") {
                            NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.Lock-Screen-Settings.extension")!)
                        }
                    }
                }
                StepRow(number: 6, title: "Sounds", done: true) {
                    Toggle("Soft sounds when it starts staying awake, a task ends or something needs you", isOn: Binding(
                        get: { m.bool("sounds") },
                        set: { v in m.setLocal("sounds", v); m.act(["config", "sounds", v ? "true" : "false"]) }))
                }
                HStack {
                    Text("You can change all of this later in Settings.").font(.caption).foregroundStyle(.secondary)
                    Spacer()
                    Button("Done") {
                        m.act(["welcome-done"])
                        close()
                    }
                    .keyboardShortcut(.defaultAction)
                }
            }
            .padding(24)
        }
        .frame(width: 520, height: 640)
        .onAppear { m.refresh() }
    }
}

// MARK: - Menu bar panel

struct BigButton: View {
    let title: String
    let color: Color
    var icon: String? = nil
    var outline = false
    let action: () -> Void
    @Environment(\.colorScheme) private var scheme
    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                    if let icon { Image(systemName: icon) }
                    Text(title).lineLimit(1)
                }
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(scheme == .dark ? color : Color(red: 0.17, green: 0.13, blue: 0.22))
                .frame(maxWidth: .infinity, minHeight: 34)
                .background(color.opacity(outline ? 0.18 : (scheme == .dark ? 0.14 : 0.75)), in: RoundedRectangle(cornerRadius: 10))
                .overlay(RoundedRectangle(cornerRadius: 10)
                    .stroke(color.opacity(outline ? 0.8 : (scheme == .dark ? 0.45 : 0)), lineWidth: 1))
        }
        .buttonStyle(.plain)
    }
}

struct Panel: View {
    @ObservedObject var m: Model
    @Environment(\.openWindow) private var openWindow

    private let butter = Color(red: 1.0, green: 0.94, blue: 0.72)
    private let blue = Color(red: 0.85, green: 0.92, blue: 1.0)
    private let pink = Color(red: 1.0, green: 0.84, blue: 0.89)
    private let mint = Color(red: 0.84, green: 0.96, blue: 0.88)

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 12) {
                Image(nsImage: Eyes.image(mood: m.mood, blink: m.blink, size: 26))
                    .renderingMode(.template).foregroundStyle(.primary)
                    .frame(width: 44)
                VStack(alignment: .leading, spacing: 2) {
                    Text(m.headline).font(.headline)
                    Text(m.subline).font(.caption).foregroundStyle(.secondary)
                }
            }
            if m.connected {
                HStack(spacing: 8) {
                    Image(systemName: m.bool("on_ac") ? "battery.100.bolt" : "battery.75")
                        .foregroundStyle(.secondary)
                    ProgressView(value: Double(m.int("battery") ?? 0), total: 100)
                        .tint((m.int("battery") ?? 100) <= 25 ? .pink : .green)
                        .scaleEffect(y: 0.55)
                    Text("\(m.int("battery") ?? 0)%").font(.caption.weight(.semibold)).monospacedDigit()
                }
                Text(m.batteryText).font(.caption).foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)

                if m.bool("lockdown") {
                    VStack(alignment: .leading, spacing: 6) {
                        Label("Panic mode is on", systemImage: "exclamationmark.octagon.fill").font(.callout.weight(.semibold))
                        Text("Phone approvals are blocked and the Mac isn't kept awake.").font(.caption)
                        BigButton(title: "Turn panic mode off", color: pink) { m.act(["unpanic"]) }
                    }
                    .padding(8)
                    .background(pink.opacity(0.5), in: RoundedRectangle(cornerRadius: 10))
                }

                if let ready = m.ready {
                    HStack(alignment: .top, spacing: 6) {
                        Image(systemName: ready ? "checkmark.circle.fill" : "exclamationmark.triangle.fill").foregroundStyle(ready ? .green : .orange)
                        Text(ready ? "Ready for your agents"
                                   : "Not ready: " + m.readyProblems.joined(separator: ", "))
                            .font(.caption).fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(.horizontal, 8).padding(.vertical, 6)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background((ready ? mint : pink).opacity(0.45), in: RoundedRectangle(cornerRadius: 8))
                }

                if m.bool("pending_request") {
                    VStack(alignment: .leading, spacing: 6) {
                        Label("An agent is waiting for your answer", systemImage: "hand.raised.fill").font(.callout.weight(.semibold))
                        HStack {
                            BigButton(title: "Allow", color: mint, icon: "checkmark") { m.act(["allow"]) }
                            BigButton(title: "Deny", color: pink, icon: "xmark") { m.act(["deny"]) }
                        }
                    }
                    .padding(8)
                    .background(butter.opacity(0.5), in: RoundedRectangle(cornerRadius: 10))
                }

                VStack(spacing: 8) {
                    Toggle(isOn: Binding(
                        get: { m.bool("claude_app_mode") },
                        set: { v in m.setLocal("claude_app_mode", v); m.act(["claude-app", v ? "on" : "off"]) })) {
                        VStack(alignment: .leading, spacing: 1) {
                            Text("Agent apps keep Mac awake")
                            Text("Claude, Codex, Grok or Muse").font(.caption).foregroundStyle(.secondary)
                        }.frame(maxWidth: .infinity, alignment: .leading)
                    }
                    Toggle(isOn: Binding(
                        get: { m.bool("screen_on") },
                        set: { v in m.setLocal("screen_on", v); m.act(["screen", v ? "on" : "off"]) })) {
                        VStack(alignment: .leading, spacing: 1) {
                            Text("Keep screen on")
                            Text("Only while the lid is open").font(.caption).foregroundStyle(.secondary)
                        }.frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
                .toggleStyle(.switch)
                .controlSize(.small)

                Grid(horizontalSpacing: 8, verticalSpacing: 8) {
                    GridRow {
                        if m.bool("stay_active") {
                            BigButton(title: "Stop staying awake", color: butter, icon: "sun.max") { m.act(["stopstay"]) }
                                .gridCellColumns(2)
                        } else {
                            BigButton(title: "Stay awake", color: butter, icon: "sun.max.fill") { m.act(["stay"]) }
                            BigButton(title: "2 hours", color: butter, icon: "timer") { m.act(["stay", "2"]) }
                        }
                    }
                    GridRow {
                        BigButton(title: "Sleep now", color: blue, icon: "moon.fill") { m.act(["sleep"]) }
                        BigButton(title: "Lock screen", color: pink, icon: "lock.fill") { m.act(["lock"]) }
                    }
                    GridRow {
                        if m.bool("paused") {
                            BigButton(title: "Resume", color: mint, icon: "play.fill") { m.act(["resume"]) }
                        } else {
                            BigButton(title: "Pause", color: mint, icon: "pause.fill") { m.act(["pause"]) }
                        }
                        BigButton(title: "Weekly report", color: mint, icon: "doc.text") { m.act(["weekly-report", "--open"]) }
                    }
                    if !m.bool("lockdown") {
                        GridRow {
                            BigButton(title: "Panic: deny all, lock, sleep", color: pink, icon: "exclamationmark.octagon", outline: true) { m.act(["panic"]) }
                                .gridCellColumns(2)
                        }
                    }
                }

                if !m.lastMessage.isEmpty {
                    Text(m.lastMessage).font(.caption).foregroundStyle(.secondary).lineLimit(3)
                }
            }

            Divider()
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 4) {
                    Button { m.act(["update"]) } label: { Image(systemName: "arrow.down.circle") }.help("Update").accessibilityLabel("Update")
                    Button { openWindow(id: "pair"); NSApp.activate(ignoringOtherApps: true) } label: { Image(systemName: "iphone") }.help("Pair phone").accessibilityLabel("Pair phone")
                    Button { openWindow(id: "settings"); NSApp.activate(ignoringOtherApps: true) } label: { Image(systemName: "gearshape") }.help("Settings").accessibilityLabel("Settings")
                    Spacer(minLength: 0)
                    Menu {
                        Button("Step-by-step guide") { m.act(["guide"]) }
                        Button("Report a problem") { m.act(["support"]) }
                        Button("Rate it (user testing)") { m.act(["feedback"]) }
                        Button("What's new") { m.act(["whats-new"]) }
                    } label: { Image(systemName: "questionmark.circle") }.help("Help").accessibilityLabel("Help")
                    .menuStyle(.borderlessButton).fixedSize()
                    Button { NSApp.terminate(nil) } label: { Image(systemName: "power") }.help("Quit").accessibilityLabel("Quit")
                }
                Text("Reeisawake \(m.str("version"))\(m.stateStale ? " · last known status" : "")")
                    .font(.caption2).foregroundStyle(.secondary)
            }
            .buttonStyle(.borderless)
            .font(.title3)
            .imageScale(.medium)
            .lineLimit(1)
        }
        .padding(16)
        .frame(width: 380)
        .onAppear { m.refresh() }
    }
}

// MARK: - Settings window

struct SettingsView: View {
    @ObservedObject var m: Model
    @State private var days = "mon-fri"
    @State private var from = "08:00"
    @State private var to = "16:00"
    @State private var networkName = ""
    @State private var mfaCode = ""

    private func toggle(_ title: String, _ key: String) -> some View {
        Toggle(title, isOn: Binding(
            get: { m.bool(key) },
            set: { v in m.setLocal(key, v); m.act(["config", key, v ? "true" : "false"]) }))
    }

    var body: some View {
        Form {
            Section("Battery") {
                Stepper("Always sleep at \(m.int("battery_floor") ?? 10)% battery", value: Binding(
                    get: { m.int("battery_floor") ?? 10 },
                    set: { v in m.setLocal("battery_floor", v); m.act(["config", "battery_floor", String(v)]) }),
                    in: 5...50, step: 5)
                Stepper("Warn me at \(m.int("battery_warn") ?? 25)%", value: Binding(
                    get: { m.int("battery_warn") ?? 25 },
                    set: { v in m.setLocal("battery_warn", v); m.act(["config", "battery_warn", String(v)]) }),
                    in: 10...60, step: 5)
            }
            Section("Security") {
                toggle("Alert my phone when the lid is opened", "lid_open_alert")
                toggle("Lock the screen as soon as the lid opens", "lid_open_lock")
                Button("🔒 Lock screen now") { m.act(["lock"]) }
            }
            Section("Guard mode") {
                toggle("Warn me about network attacks (ARP spoofing)", "network_watch")
                Picker("New USB device alert", selection: Binding(
                    get: { m.str("usb_alert").isEmpty ? "away" : m.str("usb_alert") },
                    set: { v in m.setLocal("usb_alert", v); m.act(["config", "usb_alert", v]) })) {
                    Text("When I'm away").tag("away")
                    Text("Always").tag("always")
                    Text("Off").tag("off")
                }
                toggle("Check that Reeisawake itself wasn't tampered with", "integrity_check")
                Button("Check now") { m.act(["integrity"]) }
            }
            Section("AI security") {
                toggle("Prompt-injection tripwire", "injection_tripwire")
                Toggle("Honeytokens (fake secrets that catch AI agents)", isOn: Binding(
                    get: { m.bool("honeytokens") },
                    set: { v in m.setLocal("honeytokens", v); m.act(["honeytoken", v ? "on" : "off"]) }))
                if m.bool("mfa") {
                    Text("🔐 MFA is on: risky commands need your 6-digit code (/allow 123456).")
                    HStack {
                        TextField("Code to turn it off", text: $mfaCode).labelsHidden().frame(width: 130)
                        Button("Turn MFA off") { m.act(["mfa", "off", mfaCode]); mfaCode = "" }
                    }
                } else if !m.mfaURI.isEmpty {
                    Text("Scan with an authenticator app, then type the code it shows.").font(.caption)
                    if let img = QR.image(m.mfaURI, scale: 5) {
                        Image(nsImage: img).interpolation(.none).resizable().frame(width: 140, height: 140)
                            .padding(6).background(.white, in: RoundedRectangle(cornerRadius: 8))
                    }
                    HStack {
                        TextField("123456", text: $mfaCode).labelsHidden().frame(width: 100)
                        Button("Confirm") { m.act(["mfa", "confirm", mfaCode]); mfaCode = ""; m.mfaURI = "" }
                    }
                } else {
                    Button("Set up MFA for risky commands…") { m.startMFASetup() }
                }
            }
            Section("GRC & SOC") {
                HStack {
                    Button("🛡 Security score") { m.act(["score", "--open"]) }
                    Button("📋 Compliance mapping") { m.act(["compliance", "--open"]) }
                }
                Text("Export the audit log for a SIEM (saved in Downloads):").font(.caption)
                HStack {
                    Button("Splunk (JSON)") { m.act(["export", "json", "--out", "~/Downloads/reeisawake-events.json"]) }
                    Button("Sentinel (CEF)") { m.act(["export", "cef", "--out", "~/Downloads/reeisawake-events.cef"]) }
                    Button("QRadar (LEEF)") { m.act(["export", "leef", "--out", "~/Downloads/reeisawake-events.leef"]) }
                }
                Button("MITRE ATT&CK Navigator layer") {
                    m.act(["attack-layer", "--out", "~/Downloads/reeisawake-attack-layer.json"])
                }
            }
            Section("Data sovereignty") {
                Toggle("Sovereign mode: only send alerts to a server I control", isOn: Binding(
                    get: { m.bool("sovereign_mode") },
                    set: { v in m.setLocal("sovereign_mode", v); m.act(["sovereign", v ? "on" : "off"]) }))
                Text(m.bool("sovereignty_ok") ? "✅ No data goes to third-party cloud services."
                     : "ℹ️ Some alerts use third-party cloud services (Telegram or public ntfy.sh).")
                    .font(.caption)
                Button("🗺 Show where my data goes") { m.act(["datamap", "--open"]) }
            }
            Section("AI apps") {
                Text("Let the Claude app check Reeisawake and keep the Mac awake for you (MCP). It can never approve risky commands.")
                    .font(.caption)
                Text(m.bool("mcp_connected")
                     ? "✅ Connected. If Claude doesn't see it yet, quit Claude with ⌘Q and open it again."
                     : "Not connected yet.")
                    .font(.callout)
                HStack {
                    Button(m.bool("mcp_connected") ? "Connect again" : "Connect to the Claude app") { m.act(["setup-mcp"]) }
                    Button("Disconnect") { m.act(["setup-mcp", "remove"]) }
                        .disabled(!m.bool("mcp_connected"))
                }

            }
            Section("Extras") {
                Button("🏆 My achievements") { m.act(["achievements", "--open"]) }
                toggle("Soft sounds (awake, task done, alerts)", "sounds")
                toggle("Morning recap on my phone (only after a night awake)", "morning_recap")
                Button("Show the welcome guide again") { WelcomeWindow.show(m) }
            }
            Section("Staying reachable") {
                toggle("Reopen the Claude app if it closes while I'm away", "claude_app_autorestart")
                toggle("Watch the internet connection and reconnect Wi-Fi", "wifi_watch")
            }
            Section("Schedules (stay awake at set times)") {
                if m.schedules.isEmpty {
                    Text("No schedules yet.").foregroundStyle(.secondary)
                }
                ForEach(Array(m.schedules.enumerated()), id: \.offset) { i, text in
                    HStack {
                        Text(text)
                        Spacer()
                        Button("Remove") { m.act(["schedule", "remove", String(i + 1)]) }
                    }
                }
                HStack(alignment: .bottom) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Days").font(.caption)
                        TextField("mon-fri", text: $days).labelsHidden().frame(width: 110)
                    }
                    VStack(alignment: .leading, spacing: 2) {
                        Text("From").font(.caption)
                        TextField("08:00", text: $from).labelsHidden().frame(width: 70)
                    }
                    VStack(alignment: .leading, spacing: 2) {
                        Text("To").font(.caption)
                        TextField("16:00", text: $to).labelsHidden().frame(width: 70)
                    }
                    Spacer()
                    Button("Add") { m.act(["schedule", "add", days, from, to]) }
                }
                Text("Days: mon-fri, sun-thu, sat,sun, daily. Times: 24-hour, like 08:00.")
                    .font(.caption).foregroundStyle(.secondary)
            }
            Section("Trusted networks") {
                let n = m.int("trusted_networks") ?? 0
                Text(n == 0 ? "Any network (not limited)."
                     : "Only keeps awake on \(n) trusted network\(n == 1 ? "" : "s") (\(m.bool("network_trusted") ? "you're on one now" : "this network is NOT trusted")).")
                HStack {
                    TextField("Name, like home", text: $networkName).labelsHidden()
                    Button("Trust this network") { m.act(["trust-network", networkName.isEmpty ? "network" : networkName]) }
                }
                if n > 0 { Button("Clear all") { m.act(["networks", "clear"]) } }
            }
            Section("Phone") {
                Text(m.bool("phone") ? "Phone alerts are set up." : "Phone alerts aren't set up yet. Pair your phone below.")
                PairView(m: m, compact: true)
                HStack {
                    Button("Send a test alert") { m.act(["test"]) }
                    Button("Open Telegram bot") { NSWorkspace.shared.open(URL(string: "https://t.me/ReeAwakeBot")!) }
                    Button("Remote help") { m.act(["guide"]) }
                }
                Text("If the phone remote cannot reach ntfy, use Telegram for approvals and check the phone internet. The pairing link stays private.")
                    .font(.caption).foregroundStyle(.secondary)
            }
            Text("Reeisawake \(m.str("version")) · by Reema A A Awad").font(.caption).foregroundStyle(.secondary)
        }
        .formStyle(.grouped)
        .overlay(alignment: .bottom) {
            // Every button's answer shows here, so it's visible wherever you've scrolled to.
            if !m.lastMessage.isEmpty {
                Text(m.lastMessage)
                    .font(.callout)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 12).padding(.vertical, 8)
                    .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 12))
                    .shadow(radius: 4)
                    .frame(maxWidth: 360)
                    .padding(14)
                    .transition(.opacity)
            }
        }
        .frame(width: 470, height: 680)
        .onAppear { m.refresh() }
    }
}

/// The welcome guide opens in its own window on first launch.
@MainActor
enum WelcomeWindow {
    private static var window: NSWindow?

    static func show(_ m: Model) {
        if let w = window {
            w.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
            return
        }
        let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 520, height: 640),
                         styleMask: [.titled, .closable], backing: .buffered, defer: false)
        w.title = "Welcome to Reeisawake"
        w.isReleasedWhenClosed = false
        w.contentView = NSHostingView(rootView: WelcomeView(m: m, close: { window?.close() }))
        w.center()
        window = w
        w.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }
}

// MARK: - App

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ notification: Notification) {
        let m = Model.shared
        if m.connected {
            if !m.bool("welcome_done") { WelcomeWindow.show(m) }
        } else {
            m.onFirstState = { m in
                if !m.bool("welcome_done") { WelcomeWindow.show(m) }
            }
        }
    }
}

@main
struct ReeisawakeApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @ObservedObject private var model = Model.shared

    var body: some Scene {
        MenuBarExtra {
            Panel(m: model)
        } label: {
            Image(nsImage: Eyes.image(mood: model.mood, blink: model.blink))
        }
        .menuBarExtraStyle(.window)

        Window("Reeisawake Settings", id: "settings") {
            SettingsView(m: model)
        }
        .windowResizability(.contentSize)

        Window("Pair your phone", id: "pair") {
            PairView(m: model)
        }
        .windowResizability(.contentSize)
    }
}
