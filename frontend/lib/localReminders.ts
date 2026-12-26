import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";

import { listUpcomingReminders } from "@/lib/services";

// Android needs a 32-bit integer id per notification.
function notificationId(uuid: string): number {
  return parseInt(uuid.replace(/-/g, "").slice(0, 7), 16);
}

export async function clearLocalReminders(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  const { notifications } = await LocalNotifications.getPending();
  if (notifications.length) await LocalNotifications.cancel({ notifications });
}

/**
 * Schedules upcoming reminders on the phone itself, so they fire even while the
 * free server is asleep or the phone is offline. No-op outside the Android app.
 */
export async function syncLocalReminders(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  let permission = await LocalNotifications.checkPermissions();
  if (permission.display === "prompt") permission = await LocalNotifications.requestPermissions();
  if (permission.display !== "granted") return;

  const { items } = await listUpcomingReminders();
  await clearLocalReminders();

  const now = Date.now();
  const notifications = items
    .filter((reminder) => !reminder.sent)
    .map((reminder) => ({ reminder, at: new Date(reminder.snoozed_until ?? reminder.remind_at) }))
    .filter(({ at }) => at.getTime() > now)
    .map(({ reminder, at }) => ({
      id: notificationId(reminder.id),
      title: "LifeSync reminder",
      body: reminder.item_title ?? "Something is due soon",
      schedule: { at, allowWhileIdle: true },
    }));
  if (notifications.length) await LocalNotifications.schedule({ notifications });
}
