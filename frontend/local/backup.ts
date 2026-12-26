/** Export and restore, so a lost or replaced phone does not mean lost data. The API key is left out. */
import { COLLECTIONS, dateKey, load, replaceAll, type Database } from "./db";
import { saveFile } from "@/lib/saveFile";

export async function exportBackup(): Promise<void> {
  const db = await load();
  const file = new Blob([JSON.stringify({ app: "lifesync", version: 1, data: db })], { type: "application/json" });
  await saveFile(file, `lifesync-backup-${dateKey()}.json`);
}

export async function restoreBackup(file: File): Promise<void> {
  let parsed: { app?: string; data?: Partial<Database> };
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error("That file is not a LifeSync backup.");
  }
  const data = parsed.data;
  if (parsed.app !== "lifesync" || !data || COLLECTIONS.some((name) => data[name] && !Array.isArray(data[name]))) {
    throw new Error("That file is not a LifeSync backup.");
  }
  await replaceAll(data);
}
