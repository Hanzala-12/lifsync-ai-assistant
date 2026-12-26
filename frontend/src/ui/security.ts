import { clearLocalReminders } from "@/lib/localReminders";
/** One PIN (the vault PIN) locks the app and the vault; the fingerprint stands in for it. */
import { Capacitor } from "@capacitor/core";
import { AccessControl, NativeBiometric } from "@capgo/capacitor-native-biometric";
import { apiRequest } from "@/lib/api";
import { clearShared } from "@/lib/saveFile";
import { lockVault } from "@/local/vault";
import { replaceAll } from "@/local/db";
import { vault } from "./vaultToken";

const KEY = "lifesync.pin";
const LOCK = "lifesync_app_lock";
const BIO = "lifesync_fingerprint";
// The browser version of the plugin always says yes, so it is only used when testing.
const native = () => Capacitor.isNativePlatform() || import.meta.env.VITE_FAKE_FINGERPRINT === "1";

export const lockEnabled = () => localStorage.getItem(LOCK) === "on";
export const setLockEnabled = (on: boolean) => localStorage.setItem(LOCK, on ? "on" : "off");
export const lockOffered = () => localStorage.getItem(LOCK) !== null;
export const fingerprintOn = () => localStorage.getItem(BIO) === "on";

/** True once the person has said no, so it is not offered again and again. */
export const fingerprintDeclined = () => localStorage.getItem(BIO) === "off";
export const declineFingerprint = () => localStorage.setItem(BIO, "off");

export async function canUseFingerprint(): Promise<boolean> {
  if (!native()) return false;
  try {
    return (await NativeBiometric.isAvailable()).strongBiometryIsAvailable;
  } catch {
    return false;
  }
}

/** The PIN, released by Android only after a matching fingerprint. */
async function pinByFingerprint(title: string): Promise<string> {
  return (await NativeBiometric.getSecureData({ key: KEY, title, negativeButtonText: "Use PIN" })).value;
}

export async function disableFingerprint(): Promise<void> {
  localStorage.removeItem(BIO);
  if (native()) await NativeBiometric.deleteData({ key: KEY }).catch(() => {});
}

export async function enableFingerprint(pin: string): Promise<void> {
  await NativeBiometric.setData({ key: KEY, value: pin, accessControl: AccessControl.BIOMETRY_CURRENT_SET, title: "Confirm your fingerprint" });
  // Read it back once, so it is only switched on if the fingerprint really works.
  await pinByFingerprint("Touch the sensor to finish");
  localStorage.setItem(BIO, "on");
}

export const hasPin = async () => (await apiRequest<{ has_vault: boolean }>("/api/vault/status")).has_vault;

/** Checks a PIN and returns a key to the vault. */
async function open(path: "setup" | "unlock" | "change", pin: string): Promise<string> {
  const headers: Record<string, string> = vault.token ? { "x-vault-token": vault.token } : {};
  const result = await apiRequest<{ vault_token: string }>(`/api/vault/${path}`, { method: "POST", body: { pin }, headers });
  vault.token = result.vault_token;
  return result.vault_token;
}

export const unlockWithPin = (pin: string) => open("unlock", pin);

export async function createPin(pin: string): Promise<void> {
  await open("setup", pin);
}

export async function unlockWithFingerprint(title: string): Promise<void> {
  const pin = await pinByFingerprint(title);
  try {
    await open("unlock", pin);
  } catch (error) {
    // Only a PIN that no longer fits means the fingerprint is stale.
    if ((error as { status?: number }).status === 401) await disableFingerprint();
    throw error;
  }
}

/** Needs an unlocked vault. */
export async function changePin(pin: string): Promise<void> {
  const useFingerprint = fingerprintOn();
  await open("change", pin);
  if (useFingerprint) await enableFingerprint(pin).catch(disableFingerprint);
}

export function lockVaultNow(): void {
  vault.token = undefined;
  lockVault();
  void clearShared();
}

/** Last resort: erases the vault and the lock. */
export async function eraseVault(): Promise<void> {
  lockVaultNow();
  await apiRequest("/api/vault/reset", { method: "POST" });
  await disableFingerprint();
  setLockEnabled(false);
}

/** Forgotten PIN on the app lock: nothing may be shown, so everything goes. */
export async function eraseEverything(): Promise<void> {
  lockVaultNow();
  await replaceAll({}, []);
  // Reminders already scheduled on the phone would keep showing old titles.
  await clearLocalReminders();
  await disableFingerprint();
  for (const key of Object.keys(localStorage).filter((k) => k.startsWith("lifesync"))) localStorage.removeItem(key);
}

/** After a restore the PIN may be a different one, so the lock is set up again. */
export async function forgetLock(): Promise<void> {
  await disableFingerprint();
  localStorage.removeItem(LOCK);
}
