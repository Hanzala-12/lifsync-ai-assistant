/** Turning a photo, PDF, message or chat export into tasks. */
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Camera, FileUp, Lock, MessageCircle } from "../ui/icons";
import { toast } from "sonner";
import { DocumentProcessingResult, streamTextDocument, streamUploadDocument, streamWhatsAppUpload, ExtractionProgressEvent } from "@/lib/services";
import { emitChange } from "../ui/events";
import { getApiKey } from "@/local/ai";
import { message } from "../ui/data";
import { Button, Field, Screen } from "../ui/kit";
import { PinScreen } from "../ui/Pin";
import { apiRequest } from "@/lib/api";
import { vault } from "../ui/vaultToken";

const titles = { photo: "Take a photo", file: "Add a file", text: "Paste a message", whatsapp: "WhatsApp chat", private: "Add to vault" };
type Mode = keyof typeof titles;

export function Add() {
  const mode = (useParams().mode ?? "file") as Mode;
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [toVault, setToVault] = useState(false);
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [amount, setAmount] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const own = !getApiKey() && mode !== "private";
  const [asking, setAsking] = useState(mode === "private" && !vault.token);
  const [progress, setProgress] = useState<string | null>(null);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => { here.current = false; vault.picking = 0; };
  }, []);
  const pick = () => { vault.picking = Date.now(); input.current?.click(); };

  async function process(work: (onProgress: (e: ExtractionProgressEvent) => void, token?: string) => Promise<DocumentProcessingResult>) {
    setProgress("Reading…");
    try {
      const result = await work((e) => setProgress(e.stage === "review" ? "Saving…" : "The AI is reading it…"), toVault ? vault.token : undefined);
      emitChange();
      toast.success(result.items_extracted ? `Found ${result.items_extracted} thing${result.items_extracted > 1 ? "s" : ""} to act on.` : "Saved. Nothing to act on.");
      if (here.current) navigate(`/files/${result.document_id}`, { replace: true });
    } catch (error) {
      toast.error(message(error));
      setProgress(null);
    }
  }

  async function keep(file: File) {
    setProgress("Encrypting…");
    const form = new FormData();
    form.append("file", file);
    form.append("title", text);
    try {
      const result = await apiRequest<{ document_id: string }>("/api/documents/private", { method: "POST", body: form, headers: { "x-vault-token": vault.token ?? "" } });
      toast.success("Saved in your vault.");
      if (here.current) navigate(`/files/${result.document_id}`, { replace: true });
    } catch (error) {
      toast.error(message(error));
      setProgress(null);
    }
  }

  function picked(file: File | undefined) {
    vault.picking = 0;
    if (!file) return;
    if (mode === "private") return void keep(file);
    if (own) {
      setFile(file);
      setName((old) => old || file.name.replace(/\.[^.]+$/, ""));
      return;
    }
    const send = mode === "whatsapp" ? streamWhatsAppUpload : streamUploadDocument;
    void process((onProgress, token) => send(file, onProgress, token, toVault));
  }

  /** Kept as it is, with a name and, if wanted, a date to be reminded. */
  async function saveOwn() {
    const form = new FormData();
    if (file) form.append("file", file);
    form.append("title", name);
    form.append("text", text);
    form.append("due_date", date);
    form.append("amount", amount);
    try {
      const result = await apiRequest<{ document_id: string }>("/api/documents/manual", { method: "POST", body: form });
      toast.success("Saved.");
      if (here.current) navigate(`/files/${result.document_id}`, { replace: true });
    } catch (error) {
      toast.error(message(error));
    }
  }

  return (
    <Screen title={own ? "Save a paper" : titles[mode] ?? "Add"} back>
      {mode === "private" && !progress ? (
        <div className="space-y-4 pt-2">
          <p className="px-1 text-dim">Encrypted on this phone. Never sent to the AI.</p>
          <Field spec={{ name: "name", label: "Name", optional: true, placeholder: "CNIC, degree, contract" }} value={text} onChange={setText} />
          <Button disabled={!vault.token} onClick={() => { input.current!.setAttribute("capture", "environment"); input.current!.accept = "image/*"; pick(); }}><Camera className="size-5" /> Take photo</Button>
          <Button kind="soft" disabled={!vault.token} onClick={() => { input.current!.removeAttribute("capture"); input.current!.accept = "application/pdf,image/png,image/jpeg,image/webp"; pick(); }}><FileUp className="size-5" /> Choose photo or PDF</Button>
          {!vault.token ? <Button kind="soft" onClick={() => setAsking(true)}>Unlock vault</Button> : null}
          <input ref={input} type="file" hidden aria-label="File" onChange={(e) => { picked(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
      ) : own ? (
        <form className="space-y-4 pt-2" onSubmit={(e) => { e.preventDefault(); void saveOwn(); }}>
          {mode === "text" || mode === "whatsapp" ? (
            <Field spec={{ name: "text", label: "Message or note", multiline: true, placeholder: "Paste it here" }} value={text} onChange={setText} />
          ) : (
            <>
              <Button kind="soft" onClick={() => { input.current!.setAttribute("capture", "environment"); input.current!.accept = "image/*"; pick(); }}><Camera className="size-5" /> Take photo</Button>
              <Button kind="soft" onClick={() => { input.current!.removeAttribute("capture"); input.current!.accept = "application/pdf,image/png,image/jpeg,image/webp"; pick(); }}><FileUp className="size-5" /> Choose photo or PDF</Button>
              {file ? <p className="px-1 text-sm text-brand">{file.name}</p> : null}
              <input ref={input} type="file" hidden aria-label="File" onChange={(e) => { picked(e.target.files?.[0]); e.target.value = ""; }} />
            </>
          )}
          <Field spec={{ name: "title", label: "Name", placeholder: "School letter, warranty", optional: true }} value={name} onChange={setName} />
          <Field spec={{ name: "date", label: "Remind me on", type: "date", optional: true }} value={date} onChange={setDate} />
          <Field spec={{ name: "amount", label: "Amount (Rs)", type: "number", optional: true }} value={amount} onChange={setAmount} />
          <Button type="submit" disabled={!file && !text.trim() && !name.trim()}>Save</Button>
          <button type="button" className="min-h-12 w-full text-sm font-semibold text-dim" onClick={() => navigate("/settings")}>With a free AI key the app can read papers for you</button>
        </form>
      ) : progress ? (
        <div className="px-6 py-24 text-center" role="status">
          <p className="text-xl font-bold">{progress}</p>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-fill"><div className="slide h-full w-1/3 rounded-full bg-brand" /></div>
          <p className="mt-3 text-sm text-dim">This usually takes a few seconds.</p>
        </div>
      ) : (
        <div className="space-y-4 pt-2">
          {mode === "text" ? (
            <>
              <Field spec={{ name: "text", label: "Message, bill or notice", multiline: true, placeholder: "Paste it here" }} value={text} onChange={setText} />
          <button type="button" role="switch" aria-checked={toVault} onClick={() => { setToVault(!toVault); if (!toVault && !vault.token) setAsking(true); }} className="flex min-h-14 w-full items-center gap-3 px-1 text-left">
            <Lock aria-hidden className="size-5 text-dim" />
            <span className="flex-1 font-semibold">Keep in vault</span>
            <span aria-hidden className={`flex h-7 w-12 items-center rounded-full p-1 ${toVault ? "justify-end bg-brand" : "justify-start bg-fill"}`}><span className="size-5 rounded-full bg-white shadow" /></span>
          </button>
              <Button disabled={!text.trim() || (toVault && !vault.token)} onClick={() => void process((onProgress, token) => streamTextDocument("Pasted text", text, onProgress, token, toVault))}>Read it</Button>
            </>
          ) : (
            <>
              <p className="px-1 text-dim">
                {mode === "photo" ? "Lay the paper flat in good light." : mode === "whatsapp" ? "In WhatsApp: open the chat, Export chat, Without media. Then pick the .txt file." : "A PDF or picture up to 10 MB."}
              </p>
          <button type="button" role="switch" aria-checked={toVault} onClick={() => { setToVault(!toVault); if (!toVault && !vault.token) setAsking(true); }} className="flex min-h-14 w-full items-center gap-3 px-1 text-left">
            <Lock aria-hidden className="size-5 text-dim" />
            <span className="flex-1 font-semibold">Keep in vault</span>
            <span aria-hidden className={`flex h-7 w-12 items-center rounded-full p-1 ${toVault ? "justify-end bg-brand" : "justify-start bg-fill"}`}><span className="size-5 rounded-full bg-white shadow" /></span>
          </button>
              <Button disabled={toVault && !vault.token} onClick={pick}>
                {mode === "photo" ? <><Camera className="size-5" /> Open camera</> : mode === "whatsapp" ? <><MessageCircle className="size-5" /> Choose chat file</> : <><FileUp className="size-5" /> Choose file</>}
              </Button>
              <input
                ref={input}
                type="file"
                hidden
                aria-label="File"
                accept={mode === "photo" ? "image/*" : mode === "whatsapp" ? ".txt,text/plain" : "application/pdf,image/png,image/jpeg,image/webp"}
                capture={mode === "photo" ? "environment" : undefined}
                onChange={(e) => { picked(e.target.files?.[0]); e.target.value = ""; }}
              />
            </>
          )}
        </div>
      )}
      {asking ? <PinScreen title="Open vault" enroll="once" onClose={() => { setAsking(false); if (!vault.token) setToVault(false); }} onDone={() => setAsking(false)} /> : null}
    </Screen>
  );
}
