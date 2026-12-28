import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";

import { listUtilityAccounts, listUpcomingReminders } from "@/lib/services";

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
  // While a month is being counted, ask for a reading every three days.
  for (const account of (await listUtilityAccounts(1, 100)).items) {
    const cycle = account.cycle;
    if (!cycle) continue;
    const from = Date.parse(`${cycle.readings.at(-1)?.date ?? cycle.start_date}T19:00:00`);
    const end = Date.parse(`${cycle.start_date}T19:00:00`) + 30 * 86_400_000;
    for (let i = 1; i <= 4; i++) {
      const at = new Date(from + i * 3 * 86_400_000);
      if (at.getTime() <= now || at.getTime() > end) continue;
      notifications.push({ id: notificationId(account.id) + i, title: "Read your meter", body: "Add today's number to see how many units you have left.", schedule: { at, allowWhileIdle: true } });
    }
  }
  // Not to-the-minute alarms: Android 14 withholds that permission, and asking for it
  // would throw the person into a system settings screen.
  if (notifications.length) await LocalNotifications.schedule({ notifications: notifications.map((n) => ({ ...n, isExactNotification: false })) });
}
