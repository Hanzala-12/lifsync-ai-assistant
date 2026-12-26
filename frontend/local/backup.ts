/** Export and restore, so a lost or replaced phone does not mean lost data. The API key is left out. */
import { clearFiles, COLLECTIONS, dateKey, getFile, load, putFile, replaceAll, type Database } from "./db";
import { saveFile } from "@/lib/saveFile";

type SavedFile = { id: string; name: string; type: string; iv?: string; data: string };

const encode = (bytes: Uint8Array) => {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};
const decode = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));

export async function exportBackup(): Promise<void> {
  const db = await load();
  const files: SavedFile[] = [];
  for (const document of db.documents.filter((d) => d.file_path)) {
    const file = await getFile(document.id);
    // Vault files stay encrypted inside the backup.
    if (file) files.push({ id: document.id, name: file.name, type: file.type, iv: file.iv && encode(file.iv), data: encode(new Uint8Array(file.data)) });
  }
  const backup = new Blob([JSON.stringify({ app: "lifesync", version: 2, data: db, files })], { type: "application/json" });
  await saveFile(backup, `lifesync-backup-${dateKey()}.json`);
}

export async function restoreBackup(file: File): Promise<void> {
  let parsed: { app?: string; data?: Partial<Database>; files?: SavedFile[] };
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error("That file is not a LifeSync backup.");
  }
  const data = parsed.data;
  if (parsed.app !== "lifesync" || !data || COLLECTIONS.some((name) => data[name] && !Array.isArray(data[name]))) {
    throw new Error("That file is not a LifeSync backup.");
  }
  // Decode everything before touching what is on the phone.
  const files = (parsed.files ?? []).map((f) => ({ id: f.id, value: { name: f.name, type: f.type, iv: f.iv ? decode(f.iv) : undefined, data: decode(f.data).buffer } }));
  await clearFiles();
  for (const f of files) await putFile(f.id, f.value);
  await replaceAll(data);
}
