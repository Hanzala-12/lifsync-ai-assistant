/** Turning a photo, PDF, message or chat export into tasks. */
import { useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Camera, FileUp, KeyRound, Lock, MessageCircle, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { DocumentProcessingResult, streamTextDocument, streamUploadDocument, streamWhatsAppUpload, ExtractionProgressEvent } from "@/lib/services";
import { emitChange } from "../ui/events";
import { getApiKey } from "@/local/ai";
import { message } from "../ui/data";
import { Button, Empty, Field, Screen } from "../ui/kit";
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
  const [asking, setAsking] = useState(mode === "private" && !vault.token);
  const [progress, setProgress] = useState<string | null>(null);

  async function process(work: (onProgress: (e: ExtractionProgressEvent) => void, token?: string) => Promise<DocumentProcessingResult>) {
    setProgress("Reading…");
    try {
      const result = await work((e) => setProgress(e.stage === "review" ? "Saving…" : "The AI is reading it…"), toVault ? vault.token : undefined);
      emitChange();
      toast.success(result.items_extracted ? `Found ${result.items_extracted} thing${result.items_extracted > 1 ? "s" : ""} to act on.` : "Saved. Nothing to act on.");
      navigate(`/files/${result.document_id}`, { replace: true });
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
      navigate(`/files/${result.document_id}`, { replace: true });
    } catch (error) {
      toast.error(message(error));
      setProgress(null);
    }
  }

  function picked(file: File | undefined) {
    if (!file) return;
    if (mode === "private") return void keep(file);
    const send = mode === "whatsapp" ? streamWhatsAppUpload : streamUploadDocument;
    void process((onProgress, token) => send(file, onProgress, token, toVault));
  }

  return (
    <Screen title={titles[mode] ?? "Add"} back>
      {mode === "private" && !progress ? (
        <div className="space-y-4 pt-2">
          <p className="px-1 text-dim">Encrypted on this phone. Never sent to the AI.</p>
          <Field spec={{ name: "name", label: "Name", optional: true, placeholder: "CNIC, degree, contract" }} value={text} onChange={setText} />
          <Button disabled={!vault.token} onClick={() => { input.current!.setAttribute("capture", "environment"); input.current!.accept = "image/*"; input.current!.click(); }}><Camera className="size-5" /> Take photo</Button>
          <Button kind="soft" disabled={!vault.token} onClick={() => { input.current!.removeAttribute("capture"); input.current!.accept = "application/pdf,image/png,image/jpeg,image/webp"; input.current!.click(); }}><FileUp className="size-5" /> Choose photo or PDF</Button>
          {!vault.token ? <Button kind="soft" onClick={() => setAsking(true)}>Unlock vault</Button> : null}
          <input ref={input} type="file" hidden aria-label="File" onChange={(e) => { picked(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
      ) : !getApiKey() && !progress ? (
        <Empty icon={KeyRound} title="Add your AI key first" hint="LifeSync uses your own free Gemini key to read documents.">
          <Button onClick={() => navigate("/settings")}>Open settings</Button>
        </Empty>
      ) : progress ? (
        <div className="flex flex-col items-center py-24 text-center" role="status">
          <span className="grid size-20 animate-pulse place-items-center rounded-full bg-tint text-brand"><Sparkles className="size-9" /></span>
          <p className="mt-4 text-lg font-semibold">{progress}</p>
        </div>
      ) : (
        <div className="space-y-4 pt-2">
          {mode === "text" ? (
            <>
              <Field spec={{ name: "text", label: "Message, bill or notice", multiline: true, placeholder: "Paste it here" }} value={text} onChange={setText} />
              <Button disabled={!text.trim() || (toVault && !vault.token)} onClick={() => void process((onProgress, token) => streamTextDocument("Pasted text", text, onProgress, token, toVault))}>Read it</Button>
            </>
          ) : (
            <>
              <p className="px-1 text-dim">
                {mode === "photo" ? "Lay the paper flat in good light." : mode === "whatsapp" ? "In WhatsApp: open the chat, Export chat, Without media. Then pick the .txt file." : "A PDF or picture up to 10 MB."}
              </p>
              <Button disabled={toVault && !vault.token} onClick={() => input.current?.click()}>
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
          <label className="flex min-h-14 items-center gap-3 rounded-2xl bg-surface px-3">
            <Lock className="size-5 text-dim" />
            <span className="flex-1 font-medium">Move to vault after the AI reads it</span>
            <input type="checkbox" className="size-5 accent-[var(--brand)]" checked={toVault} onChange={(e) => { setToVault(e.target.checked); if (e.target.checked && !vault.token) setAsking(true); }} />
          </label>
        </div>
      )}
      {asking ? <PinScreen title="Open vault" enroll="once" onClose={() => { setAsking(false); if (!vault.token) setToVault(false); }} onDone={() => setAsking(false)} /> : null}
    </Screen>
  );
}
