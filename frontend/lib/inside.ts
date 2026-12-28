/**
 * Opens a company's website in a window inside LifeSync, for companies whose site wants a tick box or a login.
 * The person does everything there. LifeSync only reads a page when they press "Save this bill".
 */
import { Capacitor } from "@capacitor/core";
import { Filesystem } from "@capacitor/filesystem";
import { InAppBrowser, ToolBarType } from "@capgo/inappbrowser";
import { t } from "./i18n";

export type Caught = { html: string; url: string } | { pdf: ArrayBuffer };

/** Put on the page: a button to save it. Runs again after every page load, so it must not add a second one. */
const button = (label: string) => `(() => {
  if (!document.body || document.getElementById("lifesync-save")) return;
  const b = document.createElement("button");
  b.id = "lifesync-save"; b.type = "button"; b.textContent = ${JSON.stringify(label)};
  b.style.cssText = "position:fixed;left:16px;right:16px;bottom:16px;z-index:2147483647;min-height:52px;border:0;border-radius:12px;background:#c6f24e;color:#10130a;font:800 17px sans-serif";
  b.onclick = (e) => {
    e.preventDefault(); e.stopPropagation(); b.remove();
    // A bill shown inside a frame of the same site is the bill, not the page around it.
    let page = document;
    for (const f of document.querySelectorAll("iframe")) { try { if (/due\\s*date/i.test(f.contentDocument.body.innerText)) page = f.contentDocument; } catch (_) {} }
    window.mobileApp.postMessage({ detail: { lifesync: "bill", html: page.documentElement.outerHTML, url: page.location.href } });
  };
  document.body.appendChild(b);
})()`;

export async function openInside(url: string, title: string, onBill: (caught: Caught) => void): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    window.open(url, "_blank", "noopener");
    return;
  }
  await InAppBrowser.removeAllListeners();
  const caught = async (bill: Caught) => {
    await InAppBrowser.close().catch(() => {});
    await InAppBrowser.removeAllListeners();
    onBill(bill);
  };
  const add = (id?: string) => void InAppBrowser.executeScript({ code: button(t("Save this bill in LifeSync")), id }).catch(() => {});
  await InAppBrowser.addListener("browserPageLoaded", ({ id }) => add(id));
  await InAppBrowser.addListener("popupWindowOpened", ({ id }) => { for (const ms of [1500, 4000, 8000]) setTimeout(() => add(id), ms); });
  await InAppBrowser.addListener("messageFromWebview", ({ detail }) => {
    if (detail?.lifesync === "bill" && typeof detail.html === "string") void caught({ html: detail.html, url: String(detail.url ?? "") });
  });
  // Some companies answer with a PDF instead of a page.
  await InAppBrowser.addListener("downloadCompleted", ({ path, mimeType, fileName }) => {
    if (!/pdf/i.test(`${mimeType} ${fileName}`)) return;
    void Filesystem.readFile({ path: path.startsWith("file:") ? path : `file://${path}` }).then(({ data }) => {
      const bytes = Uint8Array.from(atob(String(data)), (c) => c.charCodeAt(0));
      return caught({ pdf: bytes.buffer });
    }).catch(console.error);
  });
  await InAppBrowser.openWebView({ url, title, toolbarType: ToolBarType.NAVIGATION, toolbarColor: "#0b0b10", toolbarTextColor: "#f5f4f7", handleDownloads: true, enableZoom: true, openBlankTargetInWebView: true, enabledSafeBottomMargin: true });
}
