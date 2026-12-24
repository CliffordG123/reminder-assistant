// This helper runs even when the app is closed. It shows the alerts.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let alert = {};
  try { alert = event.data.json(); } catch { /* still show something below */ }
  event.waitUntil(self.registration.showNotification(alert.title ?? "Reminders", {
    body: alert.body ?? "You have a reminder.",
    icon: "icon-192.png",
    data: alert.id,
    tag: alert.id ? `reminder-${alert.id}` : undefined,
  }));
});

// Tapping an alert opens the app. First leave a note, so the app knows which alert it was.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    if (event.notification.data) {
      const notes = await caches.open("tapped");
      await notes.put("tapped", new Response(event.notification.data));
    }
    const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (!open) return self.clients.openWindow("./");
    open.postMessage("tapped");
    return open.focus();
  })());
});
