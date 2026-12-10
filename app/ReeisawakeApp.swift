// Reeisawake for Mac: the menu bar app.
// It shows the status and runs the same `reeisawake` program you can use in Terminal,
// so the app and the background service always agree.
// Author: Reema A A Awad (github.com/wavesree). MIT License.

import AppKit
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
                p.standardOutput = out
                p.standardError = Pipe()
                do {
                    try p.run()
                } catch {
                    cont.resume(returning: "")
                    return
                }
                let data = out.fileHandleForReading.readDataToEndOfFile()
                p.waitUntilExit()
                cont.resume(returning: String(data: data, encoding: .utf8) ?? "")
            }
        }
    }
}

// MARK: - Model

@MainActor
final class Model: ObservableObject {
    @Published var s: [String: Any] = [:]
    @Published var lastMessage = ""
    private var timer: Timer?

    init() {
        refresh()
        timer = Timer.scheduledTimer(withTimeInterval: 15, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.refresh() }
        }
    }

    func refresh() {
        Task {
            let out = await CLI.run(["state"])
            if let data = out.data(using: .utf8),
               let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] {
                self.s = obj
            } else {
                self.s = [:]
            }
        }
    }

    /// Runs a command, shows its answer for a few seconds, then refreshes.
    func act(_ args: [String]) {
        Task {
            let out = await CLI.run(args)
            let first = out.split(separator: "\n").first.map(String.init) ?? ""
            self.lastMessage = first
            self.refresh()
            try? await Task.sleep(nanoseconds: 4_000_000_000)
            if self.lastMessage == first { self.lastMessage = "" }
        }
    }

    func setLocal(_ key: String, _ value: Any) { s[key] = value }

    func bool(_ k: String) -> Bool { (s[k] as? Bool) ?? false }
    func int(_ k: String) -> Int? { (s[k] as? NSNumber)?.intValue }
    func str(_ k: String) -> String { (s[k] as? String) ?? "" }
    var schedules: [String] { (s["schedules"] as? [String]) ?? [] }
    var connected: Bool { !s.isEmpty }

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
        if !connected { return "Run ./install.sh in the reeisawake folder." }
        if bool("paused") { return "Opening the lid switches it back on." }
        switch str("reason") {
        case "claude_app": return "because the Claude app is open"
        case "stay": return "because Stay awake is on"
        case "schedule": return "because of your schedule"
        case "working": return "because a Claude Code task is running"
        default: return "Your Mac can sleep as usual."
        }
    }

    var batteryText: String {
        guard let pct = int("battery") else { return "No battery info" }
        let floor = int("battery_floor") ?? 10
        return "Battery \(pct)% · \(bool("on_ac") ? "plugged in" : "on battery") · sleeps at \(floor)%"
    }
}

// MARK: - Menu bar panel

struct BigButton: View {
    let title: String
    let color: Color
    let action: () -> Void
    @Environment(\.colorScheme) private var scheme
    var body: some View {
        Button(action: action) {
            Text(title)
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(scheme == .dark ? color : Color(red: 0.17, green: 0.13, blue: 0.22))
                .frame(maxWidth: .infinity, minHeight: 34)
                .background(color.opacity(scheme == .dark ? 0.14 : 0.75), in: RoundedRectangle(cornerRadius: 10))
                .overlay(RoundedRectangle(cornerRadius: 10)
                    .stroke(color.opacity(scheme == .dark ? 0.45 : 0), lineWidth: 1))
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
                Text(m.icon).font(.system(size: 34))
                VStack(alignment: .leading, spacing: 2) {
                    Text(m.headline).font(.headline)
                    Text(m.subline).font(.caption).foregroundStyle(.secondary)
                }
            }
            if m.connected {
                VStack(alignment: .leading, spacing: 4) {
                    ProgressView(value: Double(m.int("battery") ?? 0), total: 100)
                        .tint((m.int("battery") ?? 100) <= 25 ? .pink : .green)
                    Text(m.batteryText).font(.caption).foregroundStyle(.secondary)
                }

                if m.bool("pending_request") {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("🙋 Claude Code is waiting for your answer").font(.callout.weight(.semibold))
                        HStack {
                            BigButton(title: "✅ Allow", color: mint) { m.act(["allow"]) }
                            BigButton(title: "❌ Deny", color: pink) { m.act(["deny"]) }
                        }
                    }
                    .padding(8)
                    .background(butter.opacity(0.5), in: RoundedRectangle(cornerRadius: 10))
                }

                Toggle("Keep awake while Claude app is open", isOn: Binding(
                    get: { m.bool("claude_app_mode") },
                    set: { v in m.setLocal("claude_app_mode", v); m.act(["claude-app", v ? "on" : "off"]) }))
                Toggle("Keep screen on (lid open)", isOn: Binding(
                    get: { m.bool("screen_on") },
                    set: { v in m.setLocal("screen_on", v); m.act(["screen", v ? "on" : "off"]) }))

                Grid(horizontalSpacing: 8, verticalSpacing: 8) {
                    GridRow {
                        if m.bool("stay_active") {
                            BigButton(title: "☀️ Stop staying awake", color: butter) { m.act(["stopstay"]) }
                                .gridCellColumns(2)
                        } else {
                            BigButton(title: "☀️ Stay awake", color: butter) { m.act(["stay"]) }
                            BigButton(title: "☀️ 2 hours", color: butter) { m.act(["stay", "2"]) }
                        }
                    }
                    GridRow {
                        BigButton(title: "😴 Sleep now", color: blue) { m.act(["sleep"]) }
                        BigButton(title: "🔒 Lock screen", color: pink) { m.act(["lock"]) }
                    }
                    GridRow {
                        if m.bool("paused") {
                            BigButton(title: "▶️ Resume", color: mint) { m.act(["resume"]) }
                        } else {
                            BigButton(title: "⏸ Pause", color: mint) { m.act(["pause"]) }
                        }
                        BigButton(title: "📄 Weekly report", color: mint) { m.act(["weekly-report", "--open"]) }
                    }
                }

                if !m.lastMessage.isEmpty {
                    Text(m.lastMessage).font(.caption).foregroundStyle(.secondary).lineLimit(3)
                }
            }

            Divider()
            HStack {
                Button("⬆️ Update") { m.act(["update"]) }
                Spacer()
                Button("Settings…") {
                    openWindow(id: "settings")
                    NSApp.activate(ignoringOtherApps: true)
                }
                Button("Quit") { NSApp.terminate(nil) }
            }
            .buttonStyle(.borderless)
            .font(.callout)
        }
        .padding(14)
        .frame(width: 330)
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
                Text(m.bool("phone") ? "Phone alerts are set up." : "Phone alerts aren't set up. In Terminal: reeisawake setup telegram")
                Button("Send my phone remote link to Telegram") { m.act(["remote"]) }
                Button("Send a test alert") { m.act(["test"]) }
            }
            if !m.lastMessage.isEmpty {
                Text(m.lastMessage).font(.caption).foregroundStyle(.secondary)
            }
            Text("Reeisawake \(m.str("version")) · by Reema A A Awad").font(.caption).foregroundStyle(.secondary)
        }
        .formStyle(.grouped)
        .frame(width: 470, height: 620)
        .onAppear { m.refresh() }
    }
}

// MARK: - App

@main
struct ReeisawakeApp: App {
    @StateObject private var model = Model()

    var body: some Scene {
        MenuBarExtra {
            Panel(m: model)
        } label: {
            Text(model.icon)
        }
        .menuBarExtraStyle(.window)

        Window("Reeisawake Settings", id: "settings") {
            SettingsView(m: model)
        }
        .windowResizability(.contentSize)
    }
}
