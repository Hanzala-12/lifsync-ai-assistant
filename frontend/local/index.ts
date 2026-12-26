/** The app's "server": every request is answered on the device. */
import { ApiError } from "@/lib/api-error";
import { load, save, type Row } from "./db";
import { match } from "./router";
import { deliverDueReminders } from "./items";
import { canReadWebsites } from "./http";
import { canFetch, needsCode } from "./billProviders";
import { liveAccounts, refreshAccount } from "./utility";
import "./documents";
import "./vault";
import "./fuel";
import "./fuelPrices";
import "./medication";
import "./groceries";
import "./overview";
import "./insights";

export type LocalRequest = {
  method?: string;
  body?: unknown;
  headers?: HeadersInit;
  progress?: (event: Row) => void;
};

function parseBody(body: unknown): Row {
  if (typeof body === "string") return JSON.parse(body) as Row;
  return body && !(body instanceof FormData) ? (body as Row) : {};
}

let lastDaily = 0;

/** Once a day, while the app is open: look for new bills (Android only). */
async function dailyCheck(): Promise<void> {
  if (!canReadWebsites() || Date.now() - lastDaily < 60_000) return;
  lastDaily = Date.now();
  const db = await load();
  const stale = liveAccounts(db).filter((a) => canFetch(a.provider_id) && !needsCode(a.provider_id) && (!a.last_checked_at || Date.now() - Date.parse(a.last_checked_at) > 20 * 3_600_000));
  for (const account of stale) await refreshAccount(db, account);
  if (stale.length) await save();
}

export async function handle<T>(path: string, request: LocalRequest = {}): Promise<T> {
  const method = (request.method ?? "GET").toUpperCase();
  const url = new URL(path, "https://app.local");
  const route = match(method, url.pathname.replace(/(.)\/$/, "$1"));
  if (!route) throw new ApiError("This feature is not available in the phone version.", 404, null);

  const db = await load();
  const delivered = deliverDueReminders(db);
  void dailyCheck().catch(console.error);
  const result = await route.handler({
    db,
    params: route.params,
    query: url.searchParams,
    body: parseBody(request.body),
    form: request.body instanceof FormData ? request.body : null,
    vaultToken: new Headers(request.headers).get("x-vault-token"),
    progress: request.progress ?? (() => {}),
  });
  if (method !== "GET" || delivered || url.pathname.startsWith("/api/groceries")) await save();
  // Callers get copies, so screens can never change stored data by accident.
  return (result instanceof Blob || result === undefined ? result : JSON.parse(JSON.stringify(result))) as T;
}
