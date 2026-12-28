/**
 * The company's own bill page, kept as it came so it can be seen and saved as a PDF later.
 * It is treated as untrusted: scripts are removed, and pictures are copied in so nothing is loaded when it is shown.
 */
import { getFile, putFile } from "./db";
import { fetchImage, fetchPage, parseHtml } from "./http";

export type Page = { html: string; url: string };

const key = (billId: string) => `bill:${billId}`;
export const originalKey = key;

const REMOVE = "script,noscript,iframe,frame,object,embed,link:not([rel~='stylesheet']),meta[http-equiv],base,input[type='hidden'],audio,video";

const withTimeout = <T,>(work: Promise<T>, ms: number): Promise<T> =>
  Promise.race([work, new Promise<T>((_, reject) => setTimeout(() => reject(new Error("Too slow")), ms))]);

export async function selfContained(page: Page): Promise<string> {
  const document = parseHtml(page.html);
  // A bill shown in a new window has no address of its own; its pictures are then absolute or already inside.
  const base = /^https:/.test(page.url) ? page.url : null;
  const host = base ? new URL(base).host : null;
  const own = (raw: string | null) => {
    if (!raw || raw.startsWith("data:")) return null;
    try {
      const url = new URL(raw, base ?? undefined);
      // Only ever ask the bill website itself.
      return url.protocol === "https:" && (!host || url.host === host) ? url.href : null;
    } catch {
      return null;
    }
  };
  document.querySelectorAll(REMOVE).forEach((node) => node.remove());
  document.querySelectorAll("*").forEach((node) => {
    for (const { name, value } of [...node.attributes]) if (/^on|^srcset$/i.test(name) || /^\s*javascript:/i.test(value)) node.removeAttribute(name);
  });

  const pictures = new Map<string, Promise<string>>();
  const picture = (url: string) => {
    if (!pictures.has(url)) pictures.set(url, pictures.size < 25 ? withTimeout(fetchImage(url), 12_000).catch(() => "") : Promise.resolve(""));
    return pictures.get(url)!;
  };
  const inlineCss = async (css: string, from: string | null) => {
    let out = css.replace(/@import[^;]+;/g, "");
    for (const [whole, raw] of [...css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map((m) => [m[0], m[1]])) {
      if (raw.startsWith("data:")) continue;
      let url: string | null = null;
      try { url = own(new URL(raw, from ?? undefined).href); } catch { /* Not an address. */ }
      const isPicture = url && /\.(png|jpe?g|gif|webp|svg|bmp)(\?|$)/i.test(url);
      out = out.split(whole).join(isPicture ? `url("${await picture(url!)}")` : "none");
    }
    return out;
  };

  await Promise.all([
    ...[...document.querySelectorAll("img")].map(async (img) => {
      if (img.getAttribute("src")?.startsWith("data:")) return;
      const url = own(img.getAttribute("src"));
      const data = url ? await picture(url) : "";
      if (data) img.setAttribute("src", data);
      else img.remove();
    }),
    ...[...document.querySelectorAll('link[rel~="stylesheet"]')].map(async (link) => {
      const url = own(link.getAttribute("href"));
      const sheet = url ? await withTimeout(fetchPage(url), 12_000).catch(() => null) : null;
      const style = document.createElement("style");
      if (link.getAttribute("media")) style.setAttribute("media", link.getAttribute("media")!);
      style.textContent = sheet && sheet.status < 400 ? await inlineCss(sheet.text, url) : "";
      link.replaceWith(style);
    }),
    ...[...document.querySelectorAll("style")].map(async (style) => { style.textContent = await inlineCss(style.textContent ?? "", base); }),
    ...[...document.querySelectorAll<HTMLElement>("[style*='url(']")].map(async (node) => { node.setAttribute("style", await inlineCss(node.getAttribute("style")!, base)); }),
  ]);
  const policy = document.createElement("meta");
  policy.setAttribute("http-equiv", "Content-Security-Policy");
  policy.setAttribute("content", "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:");
  document.head.prepend(policy);
  return `<!DOCTYPE html>${document.documentElement.outerHTML}`;
}

/** Keeps the page beside the bill. The bill itself is already saved, so a failure here is not an error for the person. */
export async function keepPage(billId: string, page: Page): Promise<boolean> {
  try {
    const html = await selfContained(page);
    await putFile(key(billId), { name: "bill.html", type: "text/html", data: new TextEncoder().encode(html).buffer as ArrayBuffer });
    return true;
  } catch (error) {
    console.warn("The original bill was not kept", error);
    return false;
  }
}

export async function keepPdf(billId: string, data: ArrayBuffer): Promise<void> {
  await putFile(key(billId), { name: "bill.pdf", type: "application/pdf", data });
}

export async function readOriginal(billId: string): Promise<Blob | null> {
  const file = await getFile(key(billId));
  return file ? new Blob([file.data], { type: file.type }) : null;
}
