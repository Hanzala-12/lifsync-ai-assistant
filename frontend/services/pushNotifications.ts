function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);

  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }

  return outputArray;
}

export async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) {
    throw new Error("Service workers are not supported in this browser");
  }

  return navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
}

export async function requestNotificationPermission() {
  if (!("Notification" in window)) {
    throw new Error("Notifications are not supported in this browser");
  }

  return Notification.requestPermission();
}

export async function subscribeToNotifications(vapidPublicKey: string) {
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
  });

  const payload = subscription.toJSON() as {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  };

  return {
    endpoint: payload.endpoint,
    keys: payload.keys,
  };
}
