/**
 * Reading public websites (bills, fuel and grocery prices).
 * The Android app can do this directly; browsers block it (CORS), so the web version cannot.
 */
import { Capacitor, CapacitorHttp } from "@capacitor/core";

export const canReadWebsites = () => Capacitor.isNativePlatform();

export const WEB_ONLY_MESSAGE =
  "Live data from provider websites works in the Android app. Browsers (including iPhone) block it.";

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.5",
};

export type Page = { status: number; text: string; url: string };

export async function fetchPage(url: string, form?: Record<string, string>): Promise<Page> {
  const response = await CapacitorHttp.request({
    url,
    method: form ? "POST" : "GET",
    headers: form ? { ...HEADERS, "Content-Type": "application/x-www-form-urlencoded" } : HEADERS,
    data: form ? new URLSearchParams(form).toString() : undefined,
    responseType: "text",
    connectTimeout: 20_000,
    readTimeout: 25_000,
  });
  return { status: response.status, text: String(response.data ?? ""), url: response.url || url };
}

export async function fetchBytes(url: string): Promise<{ status: number; bytes: Uint8Array }> {
  const response = await CapacitorHttp.request({ url, method: "GET", headers: HEADERS, responseType: "arraybuffer", connectTimeout: 20_000, readTimeout: 40_000 });
  const data = String(response.data ?? "");
  return { status: response.status, bytes: response.status < 400 ? Uint8Array.from(atob(data.replace(/\s/g, "")), (c) => c.charCodeAt(0)) : new Uint8Array() };
}

export const parseHtml = (html: string) => new DOMParser().parseFromString(html, "text/html");

export const squash = (value: string | null | undefined) => (value ?? "").replace(/\s+/g, " ").trim();

/** Visible text of a page, with a line break between blocks. */
export function pageText(html: string, separator = " "): string {
  const document = parseHtml(html);
  document.querySelectorAll("script,style,noscript").forEach((node) => node.remove());
  const parts: string[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const value = squash(walker.currentNode.textContent);
    if (value) parts.push(value);
  }
  return parts.join(separator);
}
