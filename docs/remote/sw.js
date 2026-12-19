// Reeisawake Remote service worker.
// Phase 1: shows a generic notification if a Web Push arrives and opens
// Remote on tap. Host-direct Web Push sending (per-pair VAPID keys on the
// host) is phase 2, so no push is sent yet and Telegram stays the wake
// fallback. Payloads must stay generic: no command, no approval detail.
self.addEventListener("push", (event) => {
  let title = "Reeisawake";
  let body = "Approval needed. Open Remote to answer.";
  try {
    const data = event.data ? event.data.json() : {};
    if (typeof data.title === "string") title = data.title.slice(0, 80);
    if (typeof data.body === "string") body = data.body.slice(0, 160);
  } catch (e) { /* generic text above */ }
  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: "icon-192.png",
    badge: "icon-192.png",
    tag: "reeisawake-approval",
    // Android/Chromium may show these; iPhone shows none and the user
    // taps the notification, then answers inside Remote.
    actions: [
      { action: "allow", title: "Allow" },
      { action: "deny", title: "Deny" },
    ],
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const action = event.action === "allow" || event.action === "deny" ? event.action : "";
  const url = new URL("./", self.location.href);
  if (action) url.hash = "answer=" + action;
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const client of list) {
      if (client.url.startsWith(url.origin + url.pathname) && "focus" in client) {
        client.navigate(url.href);
        return client.focus();
      }
    }
    return clients.openWindow(url.href);
  }));
});
