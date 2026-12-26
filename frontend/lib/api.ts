import { vault } from "@/src/ui/vaultToken";
import { handle } from "@/local";
import { ApiError } from "./api-error";

export { ApiError };
export const DATA_UPDATED_EVENT = "lifesync:data-updated";

export type ApiRequestOptions = Omit<RequestInit, "body"> & {
  body?: unknown;
  auth?: boolean;
  responseType?: "json" | "text" | "blob";
};

function emitDataUpdated(path: string, lastSyncedAt?: string) {
  if (typeof window === "undefined") {
    return;
  }
  window.dispatchEvent(
    new CustomEvent(DATA_UPDATED_EVENT, {
      detail: {
        path,
        last_synced_at: lastSyncedAt || new Date().toISOString(),
      },
    })
  );
}

/** Answered on this device; see local/index.ts. */
export async function apiRequest<T = unknown>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const payload = await handle<T>(path, options).catch((error) => {
    // An expired vault key must lead back to the PIN screen, not to a dead end.
    if ((error as { status?: number }).status === 403) vault.token = undefined;
    throw error;
  });
  const method = (options.method ?? "GET").toUpperCase();
  // Only changes should make screens reload.
  if (method !== "GET") emitDataUpdated(path);
  return payload;
}

export function withQuery(path: string, params: Record<string, string | number | boolean | undefined | null>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value == null || value === "") {
      continue;
    }
    query.set(key, String(value));
  }

  const qs = query.toString();
  if (!qs) {
    return path;
  }
  return `${path}?${qs}`;
}
