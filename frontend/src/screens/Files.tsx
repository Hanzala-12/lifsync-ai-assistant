import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Download, FileText, Image, Lock, LockOpen, MessageCircle, Plus, ReceiptText, Trash2 } from "../ui/icons";
import { toast } from "sonner";
import { deleteDocument, DocumentItem, getDocument, listDocuments, restoreDocument, toggleDocumentVault } from "@/lib/services";
import { apiRequest } from "@/lib/api";
import { saveFile } from "@/lib/saveFile";
import { dueTone, run, rupees, shortDate, useData, when } from "../ui/data";
import { FilesExample, VaultExample } from "../ui/examples";
import { Button, Confirm, Empty, Group, IconButton, Loading, Row, Screen, Segments } from "../ui/kit";
import { PinScreen } from "../ui/Pin";
import { lockVaultNow } from "../ui/security";
import { vault } from "../ui/vaultToken";

const iconFor = (d: DocumentItem) => (d.source === "private" ? Lock : d.source === "whatsapp" ? MessageCircle : /\.(png|jpe?g|webp)$/i.test(d.original_filename ?? "") ? Image : FileText);

/** The photo or PDF itself. */
function Original({ id, name }: { id: string; name: string }) {
  const [file, setFile] = useState<{ blob: Blob; url: string }>();
  useEffect(() => {
    let url = "";
    let gone = false;
    const headers: Record<string, string> = vault.token ? { "x-vault-token": vault.token } : {};
    void apiRequest<Blob>(`/api/documents/${id}/file`, { headers }).then((blob) => {
      if (gone) return;
      url = URL.createObjectURL(blob);
      setFile({ blob, url });
    }).catch(() => {});
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);
  if (!file) return null;
  return (
    <div className="mt-3 space-y-2">
      {file.blob.type.startsWith("image/") ? <img src={file.url} alt={name} className="max-h-[60dvh] w-full rounded-control bg-surface object-contain" /> : null}
      <Button kind="soft" onClick={() => void run(() => saveFile(file.blob, name))}>
        <Download className="size-5" /> {file.blob.type === "application/pdf" ? "Open PDF" : "Share or save"}
      </Button>
    </div>
  );
}

export function Files() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<"all" | "vault">(vault.viewing ? "vault" : "all");
  const [asking, setAsking] = useState(tab === "vault" && !vault.token);
  const locked = tab === "vault" && !vault.token;
  const { data } = useData(async () => (locked ? { items: [] as DocumentItem[] } : listDocuments(1, 200, tab === "vault", vault.token)), `${tab}-${locked}`);

  return (
    <Screen title="My files" back action={locked || !data?.items.length ? null : <IconButton icon={Plus} label="Add a file" onClick={() => navigate(tab === "vault" ? "/add/private" : "/add/file")} />}>
      <Segments value={tab} onChange={(v) => { vault.viewing = v === "vault"; if (v === "all") lockVaultNow(); else setAsking(!vault.token); setTab(v); }} options={[["all", "Files"], ["vault", "Vault"]]} />
      {locked ? (
        <Empty title="Vault is locked" hint="Vault files are encrypted on this phone." example={<VaultExample />}>
          <Button onClick={() => setAsking(true)}><LockOpen className="size-5" /> Unlock</Button>
        </Empty>
      ) : !data ? (
        <Loading />
      ) : !data.items.length ? (
        <Empty title={tab === "vault" ? "Vault is empty" : "No files yet"} hint={tab === "vault" ? "Keep ID cards and certificates here. They are never sent to the AI." : "Keep bills, letters and warranties here."} example={tab === "vault" ? <VaultExample /> : <FilesExample />}>
          <Button onClick={() => navigate(tab === "vault" ? "/add/private" : "/add/file")}>Add a file</Button>
        </Empty>
      ) : (
        <Group>
          {data.items.map((d) => (
            <Row key={d.id} icon={iconFor(d)} title={d.title} detail={d.raw_text ? d.raw_text.replace(/\s+/g, " ").slice(0, 80) : "Private file"} note={shortDate(d.created_at)} onClick={() => navigate(`/files/${d.id}`)} />
          ))}
        </Group>
      )}
      {asking ? <PinScreen title="Open vault" enroll="once" onClose={() => setAsking(false)} onDone={() => setAsking(false)} /> : null}
    </Screen>
  );
}

export function FileView() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [sheet, setSheet] = useState<"pin" | "delete" | null>(null);
  const [moving, setMoving] = useState<boolean | null>(null);
  const { data, error, reload } = useData(() => getDocument(id, vault.token), id);
  const document = data?.document;

  async function move(vaulted: boolean) {
    // Asked every time a file goes in or out, unless the vault is open right now.
    if (!vault.token) {
      setMoving(vaulted);
      return setSheet("pin");
    }
    await run(() => toggleDocumentVault(id, vaulted, vault.token!), vaulted ? (data?.items.some((i) => !i.is_resolved) ? "Moved to vault. Its reminders are paused while it is there." : "Moved to vault.") : "Moved out of vault.");
  }

  async function remove() {
    if (await run(() => deleteDocument(id, vault.token))) {
      toast.success("File deleted.", { action: { label: "Undo", onClick: () => void run(() => restoreDocument(id)) } });
      navigate("/files", { replace: true });
    }
  }

  return (
    <Screen title={document?.title ?? "File"} back action={document && !(document.is_vaulted && !vault.token) ? <IconButton icon={Trash2} label="Delete file" onClick={() => setSheet("delete")} /> : null}>
      {(error && !document) || (document?.is_vaulted && !vault.token) ? (
        <Empty title="This file is locked" hint={error ?? "It is in your vault."}>
          <Button onClick={() => setSheet("pin")}>Enter PIN</Button>
        </Empty>
      ) : !document ? (
        <Loading />
      ) : (
        <>
          {data.items.length ? (
            <Group title="Found in this file">
              {data.items.map((i) => (
                <Row key={i.id} icon={ReceiptText} title={i.title} detail={i.requires_confirmation ? "Needs your check" : i.entity_name} value={rupees(i.amount)} note={i.is_resolved ? "Done" : when(i.due_date)} noteTone={i.is_resolved ? "brand" : dueTone(i.due_date)} onClick={() => navigate(`/tasks?tab=${i.requires_confirmation ? "check" : i.is_resolved ? "done" : "open"}`)} />
              ))}
            </Group>
          ) : null}
          {document.file_path ? <Original id={document.id} name={document.original_filename ?? document.title} /> : null}
          {document.raw_text ? (
            <Group title="Text">
              <p className="whitespace-pre-wrap break-words p-4 text-base leading-relaxed">{document.raw_text}</p>
            </Group>
          ) : null}
          <div className="mt-4">
            <Button kind="soft" onClick={() => void move(!document.is_vaulted)}>
              {document.is_vaulted ? <><LockOpen className="size-5" /> Move out of vault</> : <><Lock className="size-5" /> Move to vault</>}
            </Button>
          </div>
        </>
      )}
      {sheet === "pin" ? (
        <PinScreen
          title="Open vault"
          enroll="once"
          onClose={() => { setSheet(null); setMoving(null); }}
          onDone={() => {
            setSheet(null);
            if (moving === null) void reload();
            else void move(moving).then(() => setMoving(null));
          }}
        />
      ) : null}
      {sheet === "delete" ? <Confirm title="Delete this file?" text="The tasks found in it are deleted too." action="Delete" onClose={() => setSheet(null)} onYes={() => void remove()} /> : null}
    </Screen>
  );
}
