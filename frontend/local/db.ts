/** All app data lives on this device, in IndexedDB. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

export const COLLECTIONS = [
  "documents", "items", "reminders", "notifications", "vehicles", "fuelLogs", "medications",
  "fills", "accounts", "bills", "reports", "fuelHistory", "fuelFetches", "groceryRates", "usage",
] as const;
export type Collection = (typeof COLLECTIONS)[number];

export type Database = Record<Collection, Row[]> & { meta: Row };

const DB_NAME = "lifesync";
const STORE = "state";
const FILES = "files";

function emptyDatabase(): Database {
  const db = { meta: {} } as Database;
  for (const name of COLLECTIONS) db[name] = [];
  return db;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => {
      const names = request.result.objectStoreNames;
      if (!names.contains(STORE)) request.result.createObjectStore(STORE);
      if (!names.contains(FILES)) request.result.createObjectStore(FILES);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

let cache: Promise<Database> | null = null;

export function load(): Promise<Database> {
  cache ??= (async () => {
    const handle = await open();
    const stored = await new Promise<Database | undefined>((resolve, reject) => {
      const request = handle.transaction(STORE).objectStore(STORE).get("db");
      request.onsuccess = () => resolve(request.result as Database | undefined);
      request.onerror = () => reject(request.error);
    });
    handle.close();
    // Ask the browser not to evict the data when the phone runs low on space.
    void navigator.storage?.persist?.();
    return { ...emptyDatabase(), ...stored };
  })().catch((error) => {
    cache = null;
    throw error;
  });
  return cache;
}

export async function save(): Promise<void> {
  const db = await load();
  const handle = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = handle.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(db, "db");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  handle.close();
}

/** Writes records and files in one transaction: all of it happens, or none of it. */
export async function commit(state: Database, files: Array<[string, StoredFile]>, clearFirst = false): Promise<void> {
  const handle = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = handle.transaction([STORE, FILES], "readwrite");
      const fileStore = tx.objectStore(FILES);
      if (clearFirst) fileStore.clear();
      for (const [id, file] of files) fileStore.put(file, id);
      tx.objectStore(STORE).put(state, "db");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    handle.close();
  }
}

export async function replaceAll(next: Partial<Database>, files: Array<[string, StoredFile]>): Promise<void> {
  const db = await load();
  const whole: Database = { ...emptyDatabase(), ...next, meta: next.meta ?? {} };
  await commit(whole, files, true);
  Object.assign(db, whole);
}

/** An original photo or PDF. `iv` is set when the bytes are encrypted for the vault. */
export type StoredFile = { name: string; type: string; data: ArrayBuffer; iv?: Uint8Array<ArrayBuffer> };

async function files<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const handle = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = handle.transaction(FILES, mode);
      const request = work(tx.objectStore(FILES));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    handle.close();
  }
}

export const putFile = (id: string, file: StoredFile) => files("readwrite", (s) => s.put(file, id));
export const getFile = (id: string) => files<StoredFile | undefined>("readonly", (s) => s.get(id));
export const deleteFile = (id: string) => files("readwrite", (s) => s.delete(id));

export const uid = () => crypto.randomUUID();
export const nowIso = () => new Date().toISOString();
export const USER_ID = "00000000-0000-4000-8000-000000000000";

/** Calendar date on this phone, as YYYY-MM-DD. */
export function dateKey(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function daysUntil(isoDate: string): number {
  return Math.round((Date.parse(isoDate) - Date.parse(dateKey())) / 86_400_000);
}

export function addDays(isoDate: string, days: number): string {
  return new Date(Date.parse(isoDate) + days * 86_400_000).toISOString().slice(0, 10);
}

/** YYYY-MM keys for the last `count` months, oldest first. */
export function recentMonths(count: number): string[] {
  const now = new Date();
  return Array.from({ length: Math.max(1, count) }, (_, i) =>
    dateKey(new Date(now.getFullYear(), now.getMonth() - (count - 1 - i), 1)).slice(0, 7)
  );
}

export const monthLabel = (key: string) =>
  new Date(`${key}-15T00:00:00`).toLocaleDateString("en-GB", { month: "short", year: "numeric" });

export const round2 = (n: number) => Math.round(n * 100) / 100;
export const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
