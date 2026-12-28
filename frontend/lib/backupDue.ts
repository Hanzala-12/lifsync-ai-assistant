const DAY = 86_400_000;

/** True when there has been data for two weeks without a copy kept off the phone. */
export function backupDue(hasData: boolean): boolean {
  if (!hasData) return false;
  const since = Number(localStorage.getItem("lifesync_backup_at") ?? localStorage.getItem("lifesync_first_data"));
  if (since) return Date.now() - since > 14 * DAY;
  localStorage.setItem("lifesync_first_data", String(Date.now()));
  return false;
}
