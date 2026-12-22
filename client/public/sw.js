self.addEventListener("push", (event) => {
  if (!event.data) return;

  let payload;
  try {
    payload = event.data.json();
  } catch {
    payload = { title: "SyncStock", body: event.data.text() };
  }

  const title = payload.title || "SyncStock";
  const options = {
    body: payload.body || "",
    // PNG: Android doesn't show SVG notification icons
    icon: payload.icon || "/icon-192.png",
    data: { url: payload.url || "/store/dashboard" },
    // Same tag: replaces the one already showing. quiet: without a sound
    ...(payload.tag && { tag: payload.tag, renotify: !payload.quiet }),
    ...(payload.quiet && { silent: true }),
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/store/dashboard";

  event.waitUntil(
    clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if (client.url.includes(self.location.origin) && "focus" in client) {
            client.navigate(url);
            return client.focus();
          }
        }
        return clients.openWindow(url);
      }),
  );
});
