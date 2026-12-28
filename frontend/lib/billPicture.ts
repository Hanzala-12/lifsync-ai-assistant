/** Turns the kept bill page into a one-page PDF, on the phone, without any website or library. */
import { imagePdf } from "@/local/pdf";

/** The page's real size, and a picture of it. The frame has no scripts and may load nothing. */
export async function pageToPdf(document: Document): Promise<Blob> {
  const { width, height } = pageSize(document);
  const copy = document.documentElement.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("meta").forEach((m) => m.remove());
  copy.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
  const markup = new XMLSerializer().serializeToString(copy).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%">${markup}</foreignObject></svg>`;
  const picture = new Image();
  await new Promise<void>((resolve, reject) => {
    picture.onload = () => resolve();
    picture.onerror = () => reject(new Error("The PDF could not be made from this bill."));
    picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
  // Pictures inside the page need a moment more after the page itself is ready.
  await new Promise((resolve) => setTimeout(resolve, 300));
  // Sharp enough to print, small enough for an older phone's memory.
  const scale = Math.min(2.5, Math.sqrt(12_000_000 / (width * height)));
  const canvas = window.document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const paint = canvas.getContext("2d")!;
  paint.fillStyle = "#fff";
  paint.fillRect(0, 0, canvas.width, canvas.height);
  paint.drawImage(picture, 0, 0, canvas.width, canvas.height);
  const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  if (!jpeg) throw new Error("The PDF could not be made from this bill.");
  return imagePdf(new Uint8Array(await jpeg.arrayBuffer()), canvas.width, canvas.height);
}

export function pageSize(document: Document): { width: number; height: number } {
  const root = document.documentElement;
  return { width: Math.max(root.scrollWidth, document.body?.scrollWidth ?? 0), height: Math.max(root.scrollHeight, document.body?.scrollHeight ?? 0) };
}
