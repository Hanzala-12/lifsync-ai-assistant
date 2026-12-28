import { useCallback, useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { toast } from "sonner";
import { DATA_UPDATED_EVENT } from "@/lib/api";

const recent = new Map<string, unknown>();
export const forgetRecent = () => recent.clear();

/** Loads data for a screen and reloads it whenever something on the phone changes. */
export function useData<T>(loader: () => Promise<T>, key = "", keepAs = "") {
  // With a name, the last result is shown at once while fresh data loads. Never used for vault data.
  const slot = keepAs && `${keepAs}:${key}`;
  const [data, setData] = useState<T | undefined>(() => recent.get(slot) as T | undefined);
  const slotRef = useRef(slot);
  slotRef.current = slot;
  const [error, setError] = useState<string>();
  const latest = useRef(loader);
  latest.current = loader;
  const reload = useCallback(async () => {
    try {
      const result = await latest.current();
      if (slotRef.current) recent.set(slotRef.current, result);
      setData(result);
      setError(undefined);
    } catch (e) {
      setError(message(e));
    }
  }, []);
  useEffect(() => {
    void reload();
    window.addEventListener(DATA_UPDATED_EVENT, reload);
    return () => window.removeEventListener(DATA_UPDATED_EVENT, reload);
  }, [reload, key]);
  return { data, error, reload };
}

export const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

export function tap() {
  if (Capacitor.isNativePlatform()) void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
}

/** Runs an action, says how it went, and reports success to the caller. */
export async function run(action: () => Promise<unknown>, done?: string): Promise<boolean> {
  tap();
  try {
    await action();
    if (done) toast.success(done);
    return true;
  } catch (e) {
    toast.error(message(e));
    return false;
  }
}

export const rupees = (value: number | null | undefined) => (value == null ? "" : `Rs ${Math.round(value).toLocaleString("en-PK")}`);

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const daysFromNow = (date: string) => Math.round((Date.parse(date.slice(0, 10)) - Date.parse(today())) / 86_400_000);

export function shortDate(date: string) {
  return new Date(date.length === 10 ? `${date}T12:00:00` : date).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function when(date: string | null | undefined): string {
  if (!date) return "No date";
  const days = daysFromNow(date);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "1 day late";
  if (days < 0) return `${-days} days late`;
  return days <= 14 ? `In ${days} days` : shortDate(date);
}

export type Tone = "brand" | "bad" | "warn" | "plain";
export const dueTone = (date: string | null | undefined): Tone => {
  if (!date) return "plain";
  const days = daysFromNow(date);
  return days < 0 ? "bad" : days <= 3 ? "warn" : "plain";
};

/** The same, as a full phrase: "Due in 3 days". */
export const dueWords = (date: string | null | undefined) => {
  const words = when(date);
  return !date || words.endsWith("late") ? words : `Due ${/^\d/.test(words) ? words : words.toLowerCase()}`;
};
