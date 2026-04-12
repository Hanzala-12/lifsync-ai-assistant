self.addEventListener("push", (event) => {
  if (!event.data) {
    return;
  }

  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: "LifeSync", body: event.data.text() };
  }

  const title = payload.title || "LifeSync Reminder";
  const options = {
    body: payload.body || "You have a new reminder.",
    icon: payload.icon || undefined,
    badge: payload.badge || undefined,
    data: payload.data || {},
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
      if (windowClients.length > 0) {
        return windowClients[0].focus();
      }
      return clients.openWindow("/");
    })
  );
});
