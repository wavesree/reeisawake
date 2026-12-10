// Renders the app's panel and Settings window to PNG files (used by CI to check the design).
import AppKit
import SwiftUI

let app = NSApplication.shared

@MainActor
func render(_ out: String) {
let model = Model(live: false)
model.s = ["holding": true, "reason": "claude_app", "battery": 64, "on_ac": false, "battery_floor": 10,
           "claude_app_mode": true, "screen_on": false, "stay_active": false, "paused": false,
           "pending_request": true, "version": "0.5.0", "schedules": ["sun-thu 08:00–15:30"],
           "trusted_networks": 1, "network_trusted": true, "lid_open_alert": true, "lid_open_lock": false,
           "claude_app_autorestart": true, "wifi_watch": true, "battery_warn": 25, "phone": true,
           "mood": "awake", "ready": true, "ready_problems": [], "battery_eta_minutes": 312,
           "permission": true, "claude_code_hooks": false, "screen_lock": "delayed", "sounds": true,
           "morning_recap": true, "welcome_done": false,
           "network_watch": true, "usb_alert": "away", "integrity_check": true, "injection_tripwire": true,
           "honeytokens": true, "mfa": false, "lockdown": false,
           "sovereign_mode": false, "sovereignty_ok": false]
model.pairLink = "https://wavesree.github.io/reeisawake/remote/#t=reeisawake-preview-only-not-a-real-topic"

snap(Panel(m: model).background(Color(nsColor: .windowBackgroundColor)), NSSize(width: 330, height: 590),
     out + "/panel-light.png", dark: false)
snap(Panel(m: model).background(Color(nsColor: .windowBackgroundColor)), NSSize(width: 330, height: 590),
     out + "/panel-dark.png", dark: true)
snap(WelcomeView(m: model).background(Color(nsColor: .windowBackgroundColor)), NSSize(width: 520, height: 640),
     out + "/welcome.png", dark: false)
snap(PairView(m: model).background(Color(nsColor: .windowBackgroundColor)), NSSize(width: 380, height: 460),
     out + "/pair.png", dark: true)
// the eyes in every mood, big, for checking the drawing
let moods = ["awake", "sleepy", "asleep", "alert", "paused"]
snap(HStack(spacing: 24) { ForEach(moods, id: \.self) { mood in
        VStack { Image(nsImage: Eyes.image(mood: mood, blink: false, size: 48)).renderingMode(.template)
            Text(mood) } } }.padding(20).background(.white),
     NSSize(width: 560, height: 140), out + "/eyes.png", dark: false)
snap(SettingsView(m: model), NSSize(width: 470, height: 680), out + "/settings.png", dark: false)
snap(ScrollView { SettingsView(m: model).frame(height: 1900) }.scrollDisabled(true), NSSize(width: 470, height: 1900), out + "/settings-full.png", dark: false)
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
