const rawBaseUrl = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
export const API_BASE_URL = rawBaseUrl.replace(/\/$/, "");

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

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: requestHeaders,
    body: buildRequestBody(body),
  });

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

    const message =
      (details as { detail?: string } | null)?.detail ||
      (typeof details === "string" ? details : `Request failed with status ${response.status}`);

    throw new ApiError(message, response.status, details);
  }

  if (responseType === "blob") {
    return (await response.blob()) as T;
  }

  if (responseType === "text") {
    return (await response.text()) as T;
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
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
