const rawBaseUrl = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
export const API_BASE_URL = rawBaseUrl.replace(/\/$/, "");
const DEFAULT_API_TIMEOUT_MS = 15000;
export const DATA_UPDATED_EVENT = "lifesync:data-updated";
const configuredTimeout = Number(import.meta.env.VITE_API_TIMEOUT_MS);
const API_TIMEOUT_MS = Number.isFinite(configuredTimeout) && configuredTimeout > 0
  ? configuredTimeout
  : DEFAULT_API_TIMEOUT_MS;

export class ApiError extends Error {
  status: number;
  details: unknown;

  constructor(message: string, status: number, details: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

type ApiResponseType = "json" | "text" | "blob";

export type ApiRequestOptions = Omit<RequestInit, "body"> & {
  body?: unknown;
  auth?: boolean;
  responseType?: ApiResponseType;
};

function isFormData(value: unknown): value is FormData {
  return typeof FormData !== "undefined" && value instanceof FormData;
}

function buildRequestBody(body: unknown): BodyInit | undefined {
  if (body == null) {
    return undefined;
  }
  if (isFormData(body)) {
    return body;
  }
  if (typeof body === "string" || body instanceof Blob) {
    return body;
  }
  return JSON.stringify(body);
}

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

export async function apiRequest<T = unknown>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const { auth = true, body, headers, responseType = "json", ...rest } = options;
  const token = typeof window !== "undefined" ? localStorage.getItem("lifesync_token") : null;

  const requestHeaders = new Headers(headers || {});
  if (auth && token) {
    requestHeaders.set("Authorization", `Bearer ${token}`);
  }

  if (!isFormData(body) && body != null && !requestHeaders.has("Content-Type")) {
    requestHeaders.set("Content-Type", "application/json");
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      headers: requestHeaders,
      body: buildRequestBody(body),
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError(
        `Request timed out after ${Math.round(API_TIMEOUT_MS / 1000)}s`,
        408,
        null
      );
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }

  if (!response.ok) {
    let details: unknown = null;
    try {
      details = await response.json();
    } catch {
      try {
        details = await response.text();
      } catch {
        details = null;
      }
    }

    if (response.status === 401 && typeof window !== "undefined") {
      localStorage.removeItem("lifesync_token");
      window.dispatchEvent(new CustomEvent("lifesync:unauthorized"));
    }

    const detailField = (details as { detail?: unknown } | null)?.detail;
    const structuredDetail =
      typeof detailField === "object" && detailField !== null
        ? (detailField as { message?: unknown })
        : null;

    const message =
      (typeof detailField === "string" ? detailField : null) ||
      (typeof structuredDetail?.message === "string" ? structuredDetail.message : null) ||
      (typeof details === "string" ? details : `Request failed with status ${response.status}`);

    throw new ApiError(message, response.status, details);
  }

  if (responseType === "blob") {
    const payload = (await response.blob()) as T;
    emitDataUpdated(path);
    return payload;
  }

  if (responseType === "text") {
    const payload = (await response.text()) as T;
    emitDataUpdated(path);
    return payload;
  }

  if (response.status === 204) {
    emitDataUpdated(path);
    return undefined as T;
  }

  const payload = (await response.json()) as T;
  const freshness =
    typeof payload === "object" && payload !== null && "last_synced_at" in (payload as Record<string, unknown>)
      ? (payload as Record<string, unknown>).last_synced_at
      : null;
  emitDataUpdated(path, typeof freshness === "string" ? freshness : undefined);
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
