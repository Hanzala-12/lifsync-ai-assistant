self.BUILD_FILES = ["assets/index-Cqwd2Gx8.css","assets/index-D2vxpC1V.js","assets/schibsted-grotesk-extra-wght-normal-DIdIYWD-.woff2","assets/schibsted-grotesk-latin-ext-wght-normal-CL5Yooja.woff2","assets/schibsted-grotesk-latin-wght-normal-BoFPnx41.woff2","assets/web-CTAH9afj.js","assets/web-Cf0MB1kQ.js","assets/web-DCaanrRx.js","assets/web-DHPsf-pF.js","assets/web-DqMA6eVi.js","assets/web-mxtSO3RI.js"];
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
      return clients.openWindow(self.registration.scope);
    })
  );
});

// Keep the app's own files on the device so it opens without a connection.
const CACHE = "lifesync-app-v3";
self.BUILD_FILES = self.BUILD_FILES || [];
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const shell = await fetch(self.registration.scope, { cache: "reload" });
      const html = await shell.clone().text();
      await cache.put(self.registration.scope, shell);
      const assets = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map((m) => m[1]);
      // The build lists every file here, including screens that are loaded only when opened.
      const all = [...new Set([...assets, ...self.BUILD_FILES.map((f) => new URL(f, self.registration.scope).pathname)])];
      await cache.addAll(all);
      await self.skipWaiting();
    })(),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Only this app's files. Requests to other sites (including the AI) are never cached.
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match(self.registration.scope)));
    return;
  }
  if (!url.pathname.includes("/assets/")) return;
  event.respondWith(
    caches.match(request, { ignoreVary: true }).then(
      (hit) =>
        hit ||
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE).then((c) => c.put(request, copy));
          }
          return response;
        }),
    ),
  );
});
