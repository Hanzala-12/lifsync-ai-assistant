import { ApiError } from "@/lib/api-error";
import type { Database, Row } from "./db";

export type Request = {
  db: Database;
  params: Record<string, string>;
  query: URLSearchParams;
  body: Row;
  form: FormData | null;
  vaultToken: string | null;
  progress: (event: Row) => void;
};

type Handler = (request: Request) => unknown;

const routes: Array<{ method: string; pattern: RegExp; names: string[]; handler: Handler }> = [];

export function route(method: string, path: string, handler: Handler): void {
  const names: string[] = [];
  const source = path.replace(/:(\w+)/g, (_, name: string) => {
    names.push(name);
    return "([^/]+)";
  });
  routes.push({ method, pattern: new RegExp(`^${source}/?$`), names, handler });
}

export function match(method: string, path: string) {
  for (const entry of routes) {
    if (entry.method !== method) continue;
    const found = entry.pattern.exec(path);
    if (!found) continue;
    const params = Object.fromEntries(entry.names.map((name, i) => [name, decodeURIComponent(found[i + 1])]));
    return { handler: entry.handler, params };
  }
  return null;
}

export function fail(status: number, message: string): never {
  throw new ApiError(message, status, { detail: message });
}

export function find(rows: Row[], id: string, label: string): Row {
  const row = rows.find((entry) => entry.id === id && !entry.deleted_at);
  return row ?? fail(404, `${label} not found`);
}

export function paginate(rows: Row[], query: URLSearchParams, defaultLimit = 20) {
  const page = Math.max(1, Number(query.get("page")) || 1);
  const limit = Math.max(1, Number(query.get("limit")) || defaultLimit);
  return { rows: rows.slice((page - 1) * limit, page * limit), page, limit, total: rows.length, pages: Math.max(1, Math.ceil(rows.length / limit)) };
}
