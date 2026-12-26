import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

const shared = new Set<string>();

/** Removes copies made for other apps, so vault files do not linger. */
export async function clearShared(): Promise<void> {
  for (const path of shared) await Filesystem.deleteFile({ path, directory: Directory.Cache }).catch(() => {});
  shared.clear();
}

/** Downloads in a browser; in the Android app, where download links do nothing, opens the share sheet. */
export async function saveFile(blob: Blob, filename: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const { uri } = await Filesystem.writeFile({
      path: filename,
      data: await toBase64(blob),
      directory: Directory.Cache,
    });
    shared.add(filename);
    await Share.share({ title: filename, files: [uri] }).catch(() => {});
    return;
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
