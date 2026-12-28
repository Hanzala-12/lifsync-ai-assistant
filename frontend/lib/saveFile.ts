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

/** Removes copies made for other apps, so vault files do not linger, even after a restart. */
export async function clearShared(): Promise<void> {
  if (Capacitor.isNativePlatform()) await Filesystem.rmdir({ path: "share", directory: Directory.Cache, recursive: true }).catch(() => {});
}

/** Downloads in a browser; in the Android app, where download links do nothing, opens the share sheet. */
export async function saveFile(blob: Blob, filename: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const { uri } = await Filesystem.writeFile({
      path: `share/${filename}`,
      recursive: true,
      data: await toBase64(blob),
      directory: Directory.Cache,
    });
    await Share.share({ title: filename, files: [uri] }).catch(() => {});
    return;
  }

  // A Home Screen app on iPhone cannot download reliably; its share sheet has "Save to Files".
  if (/iPhone|iPad|iPod/.test(navigator.userAgent)) {
    const files = [new File([blob], filename, { type: blob.type || "application/octet-stream" })];
    if (navigator.canShare?.({ files })) {
      try {
        return await navigator.share({ files });
      } catch (error) {
        if ((error as Error).name === "AbortError") return;
      }
    }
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

/** Opens the phone's share sheet with a short message; copies it where there is none. */
export async function shareText(text: string): Promise<void> {
  if (Capacitor.isNativePlatform()) return void (await Share.share({ text }).catch(() => {}));
  if (navigator.share) return void (await navigator.share({ text }).catch(() => {}));
  await navigator.clipboard.writeText(text);
  throw new Error("Copied. Paste it into your chat.");
}

/** Puts a file in the phone's Downloads folder. True when it went there; otherwise the share sheet was offered. */
export async function downloadFile(blob: Blob, filename: string): Promise<boolean> {
  if (Capacitor.getPlatform() === "android") {
    try {
      await Filesystem.writeFile({ path: `Download/${filename}`, data: await toBase64(blob), directory: Directory.ExternalStorage, recursive: true });
      return true;
    } catch {
      // Older phones may refuse; the share sheet can save it too.
    }
  }
  await saveFile(blob, filename);
  return !Capacitor.isNativePlatform();
}
