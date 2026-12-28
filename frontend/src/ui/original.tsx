/** The company's own bill, on screen, with a button to keep it as a PDF. */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { downloadUtilityOriginalBill, type UtilityAccount, type UtilityBill } from "@/lib/services";
import { pageSize, pageToPdf } from "@/lib/billPicture";
import { downloadFile, saveFile } from "@/lib/saveFile";
import { accountName } from "./bill";
import { message } from "./data";
import { ArrowLeft, Download, Share2 } from "./icons";
import { Button, IconButton, Loading, Note, useSheetEntry } from "./kit";

export function OriginalBill({ account, bill, onClose }: { account: UtilityAccount; bill: UtilityBill; onClose: () => void }) {
  const [page, setPage] = useState("");
  const [pdf, setPdf] = useState<Blob | null>(null);
  const [error, setError] = useState("");
  const [size, setSize] = useState({ width: 820, height: 1160 });
  const [big, setBig] = useState(false);
  const [busy, setBusy] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  useSheetEntry(onClose);
  useEffect(() => {
    void downloadUtilityOriginalBill(bill.id).then(async (blob) => (blob.type === "application/pdf" ? setPdf(blob) : setPage(await blob.text())), (e) => setError(message(e)));
  }, [bill.id]);

  const name = `${account.provider_id}-${bill.billing_month_key}.pdf`;
  const make = async () => pdf ?? pageToPdf(frame.current!.contentDocument!);
  async function keep(how: "download" | "share") {
    setBusy(true);
    try {
      const file = await make();
      if (how === "share") await saveFile(file, name);
      else if (await downloadFile(file, name)) toast.success("Saved in Downloads.");
    } catch (e) {
      toast.error(message(e));
    }
    setBusy(false);
  }

  const room = Math.min(window.innerWidth, 720);
  const scale = big ? 1 : Math.min(1, room / size.width);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Original bill" className="dim-in fixed inset-0 z-50 flex flex-col bg-bg" style={{ paddingTop: "var(--safe-t)" }}>
      <header className="flex min-h-14 shrink-0 items-center gap-1 px-2">
        <IconButton flip icon={ArrowLeft} label="Back" onClick={onClose} />
        <h2 className="min-w-0 flex-1 truncate px-2 text-title font-bold">Original bill</h2>
        {page ? <button type="button" aria-pressed={big} onClick={() => setBig(!big)} className="min-h-12 px-3 font-bold underline">{big ? "Smaller" : "Bigger"}</button> : null}
      </header>
      <div dir="ltr" className="min-h-0 flex-1 overflow-auto bg-raised">
        {error ? <div className="p-4"><Note alert>{error}</Note></div> : pdf ? <p className="p-4">{accountName(account)}: this company gives the bill as a PDF. Download or share it below.</p> : !page ? <div className="px-4"><Loading /></div> : (
          <div className="mx-auto overflow-hidden bg-white" style={{ width: size.width * scale, height: size.height * scale }}>
            {/* No scripts run in here, and the page may load nothing: see local/original.ts. */}
            <iframe ref={frame} title="Original bill" sandbox="allow-same-origin" srcDoc={page} onLoad={() => setSize(pageSize(frame.current!.contentDocument!))} style={{ width: size.width, height: size.height, transform: `scale(${scale})`, transformOrigin: "0 0", border: 0 }} />
          </div>
        )}
      </div>
      {page || pdf ? (
        <div className="flex shrink-0 gap-2 px-4 pt-3" style={{ paddingBottom: "calc(var(--safe-b) + 12px)" }}>
          <Button disabled={busy} onClick={() => void keep("download")}><Download className="size-5" /> {busy ? "Please wait…" : "Save PDF"}</Button>
          <Button kind="soft" disabled={busy} onClick={() => void keep("share")}><Share2 className="size-5" /> Share</Button>
        </div>
      ) : null}
    </div>,
    document.body,
  );
}
