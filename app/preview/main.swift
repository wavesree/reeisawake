// Renders the app's panel and Settings window to PNG files (used by CI to check the design).
import AppKit
import SwiftUI

let app = NSApplication.shared

@MainActor
func render(_ out: String) {
let model = Model()
model.s = ["holding": true, "reason": "claude_app", "battery": 64, "on_ac": false, "battery_floor": 10,
           "claude_app_mode": true, "screen_on": false, "stay_active": false, "paused": false,
           "pending_request": true, "version": "0.4.0", "schedules": ["sun-thu 08:00–15:30"],
           "trusted_networks": 1, "network_trusted": true, "lid_open_alert": true, "lid_open_lock": false,
           "claude_app_autorestart": true, "wifi_watch": true, "battery_warn": 25, "phone": true]

snap(Panel(m: model).background(Color(nsColor: .windowBackgroundColor)), NSSize(width: 330, height: 470),
     out + "/panel-light.png", dark: false)
snap(Panel(m: model).background(Color(nsColor: .windowBackgroundColor)), NSSize(width: 330, height: 470),
     out + "/panel-dark.png", dark: true)
snap(SettingsView(m: model), NSSize(width: 470, height: 620), out + "/settings.png", dark: false)
snap(ScrollView { SettingsView(m: model).frame(height: 1000) }.scrollDisabled(true), NSSize(width: 470, height: 1000), out + "/settings-full.png", dark: false)
print("rendered")
}

@MainActor
func snap<V: View>(_ view: V, _ size: NSSize, _ path: String, dark: Bool) {
    let host = NSHostingView(rootView: view.environment(\.colorScheme, dark ? .dark : .light))
    host.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
    host.frame = NSRect(origin: .zero, size: size)
    host.layoutSubtreeIfNeeded()
    let rep = host.bitmapImageRepForCachingDisplay(in: host.bounds)!
    host.cacheDisplay(in: host.bounds, to: rep)
    try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: path))
}

let out = CommandLine.arguments[1]
Task { @MainActor in
    render(out)
    exit(0)
}
RunLoop.main.run()
