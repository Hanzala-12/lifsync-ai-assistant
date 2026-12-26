/** PIN vault: vaulted document text is encrypted with a key derived from the PIN, which is never stored. */
import { fail, route } from "./router";
import { commit, deleteFile, getFile, save, uid, type Database, type StoredFile } from "./db";

const PREFIX = "vault:v1:";
const ITERATIONS = 310_000;
const UNLOCK_MINUTES = 15;

const sessions = new Map<string, { key: CryptoKey; expires: number }>();
const ATTEMPTS_KEY = "lifesync_pin_attempts";

const toBase64 = (bytes: Uint8Array) => {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};
const fromBase64 = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));

async function deriveKey(pin: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encrypt(key: CryptoKey, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(text)));
  return `${PREFIX}${toBase64(iv)}:${toBase64(data)}`;
}

export async function decrypt(key: CryptoKey, value: string): Promise<string> {
  if (!value.startsWith(PREFIX)) return value;
  const [iv, data] = value.slice(PREFIX.length).split(":");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(iv) }, key, fromBase64(data));
  return new TextDecoder().decode(plain);
}

export async function encryptFile(key: CryptoKey, file: StoredFile): Promise<StoredFile> {
  if (file.iv) return file;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { ...file, iv, data: await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, file.data) };
}

export async function decryptFile(key: CryptoKey, file: StoredFile): Promise<StoredFile> {
  if (!file.iv) return file;
  const { iv, ...rest } = file;
  return { ...rest, data: await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, file.data) };
}

export function vaultKey(token: string | null): CryptoKey {
  if (!token) fail(403, "Vault access required");
  const session = sessions.get(token);
  if (!session || session.expires < Date.now()) fail(403, "Vault locked. Enter your PIN again.");
  return session.key;
}

function openSession(key: CryptoKey) {
  const token = uid();
  sessions.set(token, { key, expires: Date.now() + UNLOCK_MINUTES * 60_000 });
  return { success: true, has_vault: true, vault_token: token };
}

function checkPin(pin: string) {
  if (!/^\d{4,6}$/.test(pin)) fail(400, "The PIN must be 4 to 6 digits.");
}

async function newVault(pin: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(pin, salt);
  return { key, meta: { salt: toBase64(salt), check: await encrypt(key, "lifesync") } };
}

const vaultedDocuments = (db: Database) => db.documents.filter((d) => d.is_vaulted);

route("GET", "/api/vault/status", ({ db }) => ({ success: true, has_vault: Boolean(db.meta.vault) }));

route("POST", "/api/vault/setup", async ({ db, body }) => {
  if (db.meta.vault) fail(400, "A PIN is already set");
  const pin = String(body.pin ?? "");
  checkPin(pin);
  const { key, meta } = await newVault(pin);
  db.meta.vault = meta;
  localStorage.removeItem(ATTEMPTS_KEY);
  return openSession(key);
});

route("POST", "/api/vault/unlock", async ({ db, body }) => {
  if (!db.meta.vault) fail(400, "Set up a PIN first");
  // Kept in storage, so closing the app does not reset the count.
  const attempts = (JSON.parse(localStorage.getItem(ATTEMPTS_KEY) ?? "[]") as number[]).filter((at) => at > Date.now() - 60_000);
  if (attempts.length >= 5) fail(429, "Too many wrong tries. Wait a minute.");
  localStorage.setItem(ATTEMPTS_KEY, JSON.stringify([...attempts, Date.now()]));
  const key = await deriveKey(String(body.pin ?? ""), fromBase64(db.meta.vault.salt));
  try {
    await decrypt(key, db.meta.vault.check);
  } catch {
    fail(401, "Wrong PIN");
  }
  localStorage.removeItem(ATTEMPTS_KEY);
  return openSession(key);
});

/** New PIN: everything in the vault is encrypted again with the new key. */
route("POST", "/api/vault/change", async ({ db, body, vaultToken }) => {
  const old = vaultKey(vaultToken);
  const pin = String(body.pin ?? "");
  checkPin(pin);
  const { key, meta } = await newVault(pin);
  // Prepare everything first, so a failure leaves the old PIN working.
  const texts: Array<[Database["documents"][number], string]> = [];
  const stored: Array<[string, StoredFile]> = [];
  for (const document of vaultedDocuments(db)) {
    texts.push([document, await encrypt(key, await decrypt(old, document.raw_text))]);
    const file = await getFile(document.id);
    if (file) stored.push([document.id, await encryptFile(key, await decryptFile(old, file))]);
  }
  const changed = new Map(texts.map(([document, text]) => [document.id, text]));
  const next = { ...db, meta: { ...db.meta, vault: meta }, documents: db.documents.map((d) => (changed.has(d.id) ? { ...d, raw_text: changed.get(d.id) } : d)) };
  await commit(next, stored);
  // Change the live records, so anything saved meanwhile is kept.
  for (const [document, text] of texts) document.raw_text = text;
  db.meta.vault = meta;
  await save();
  sessions.clear();
  return openSession(key);
});

/** Forgotten PIN with no fingerprint: the encrypted files cannot be read by anyone, so they go. */
route("POST", "/api/vault/reset", async ({ db }) => {
  const ids = new Set(vaultedDocuments(db).map((d) => d.id));
  for (const id of ids) await deleteFile(id);
  db.documents = db.documents.filter((d) => !ids.has(d.id));
  db.items = db.items.filter((i) => !ids.has(i.document_id));
  delete db.meta.vault;
  sessions.clear();
  localStorage.removeItem(ATTEMPTS_KEY);
  return { success: true, removed: ids.size };
});

/** Forget every open vault key, for when the vault or app locks. */
export const lockVault = () => sessions.clear();
