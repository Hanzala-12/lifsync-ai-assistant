/** PIN vault: vaulted document text is encrypted with a key derived from the PIN, which is never stored. */
import { fail, route } from "./router";
import { uid } from "./db";

const PREFIX = "vault:v1:";
const ITERATIONS = 310_000;
const UNLOCK_MINUTES = 15;

const sessions = new Map<string, { key: CryptoKey; expires: number }>();
let attempts: number[] = [];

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

route("GET", "/api/vault/status", ({ db }) => ({ success: true, has_vault: Boolean(db.meta.vault) }));

route("POST", "/api/vault/setup", async ({ db, body }) => {
  if (db.meta.vault) fail(400, "Vault PIN is already set");
  const pin = String(body.pin ?? "");
  if (pin.length < 4) fail(400, "PIN must be at least 4 characters");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(pin, salt);
  db.meta.vault = { salt: toBase64(salt), check: await encrypt(key, "lifesync") };
  return openSession(key);
});

route("POST", "/api/vault/unlock", async ({ db, body }) => {
  if (!db.meta.vault) fail(400, "Set up a vault PIN first");
  attempts = attempts.filter((at) => at > Date.now() - 60_000);
  if (attempts.length >= 5) fail(429, "Too many attempts. Wait a minute and try again.");
  attempts.push(Date.now());
  const key = await deriveKey(String(body.pin ?? ""), fromBase64(db.meta.vault.salt));
  try {
    await decrypt(key, db.meta.vault.check);
  } catch {
    fail(401, "Incorrect PIN");
  }
  attempts = [];
  return openSession(key);
});
