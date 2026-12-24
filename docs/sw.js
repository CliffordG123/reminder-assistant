// This helper runs even when the app is closed. It shows the alerts.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let alert = {};
  try { alert = event.data.json(); } catch { /* still show something below */ }
  event.waitUntil(self.registration.showNotification(alert.title ?? "Reminders", {
    body: alert.body ?? "You have a reminder.",
    icon: "icon-192.png",
    tag: alert.id ? `reminder-${alert.id}` : undefined,
  }));
});

// Tapping an alert opens the app.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    return open ? open.focus() : self.clients.openWindow("./");
  })());
});
