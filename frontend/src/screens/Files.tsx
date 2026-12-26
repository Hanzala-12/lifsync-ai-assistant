import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { FileText, Image, Lock, LockOpen, MessageCircle, Plus, Receipt, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteDocument, DocumentItem, getDocument, getVaultStatus, listDocuments, restoreDocument, setupVault, toggleDocumentVault, unlockVault } from "@/lib/services";
import { dueTone, run, rupees, shortDate, useData, when } from "../ui/data";
import { Button, Confirm, Empty, Form, Group, IconButton, Loading, Row, Screen, Segments } from "../ui/kit";
import { vault } from "../ui/vaultToken";

const iconFor = (d: DocumentItem) => (d.source === "whatsapp" ? MessageCircle : /\.(png|jpe?g|webp)$/i.test(d.original_filename ?? "") ? Image : FileText);

export function PinSheet({ onUnlocked, onClose }: { onUnlocked: () => void; onClose: () => void }) {
  const { data } = useData(getVaultStatus);
  if (!data) return null;
  const creating = !data.has_vault;
  return (
    <Form
      title={creating ? "Create a vault PIN" : "Enter your vault PIN"}
      submit={creating ? "Create PIN" : "Unlock"}
      onClose={onClose}
      fields={[{ name: "pin", label: creating ? "New PIN (cannot be reset)" : "PIN", type: "password", numeric: true }]}
      onSubmit={(v) =>
        run(async () => {
          vault.token = (await (creating ? setupVault(v.pin) : unlockVault(v.pin))).vault_token;
          onUnlocked();
        })
      }
    />
  );
}

export function Files() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<"all" | "vault">(vault.viewing ? "vault" : "all");
  const [asking, setAsking] = useState(false);
  const locked = tab === "vault" && !vault.token;
  const { data } = useData(async () => (locked ? { items: [] as DocumentItem[] } : listDocuments(1, 200, tab === "vault", vault.token)), `${tab}-${locked}`);

  return (
    <Screen title="My files" back action={<IconButton icon={Plus} label="Add a file" onClick={() => navigate("/add/file")} />}>
      <Segments value={tab} onChange={(v) => { vault.viewing = v === "vault"; setTab(v); }} options={[["all", "Files"], ["vault", "Vault"]]} />
      {locked ? (
        <Empty icon={Lock} title="Vault is locked" hint="Vault files are encrypted on this phone and need your PIN.">
          <Button onClick={() => setAsking(true)}><LockOpen className="size-5" /> Unlock</Button>
        </Empty>
      ) : !data ? (
        <Loading />
      ) : !data.items.length ? (
        <Empty icon={FileText} title={tab === "vault" ? "Vault is empty" : "No files yet"} hint={tab === "vault" ? "Open a file and choose Move to vault." : "Photos, PDFs and messages you add show up here."} />
      ) : (
        <Group>
          {data.items.map((d) => (
            <Row key={d.id} icon={iconFor(d)} title={d.title} detail={d.raw_text.replace(/\s+/g, " ").slice(0, 80)} note={shortDate(d.created_at)} onClick={() => navigate(`/files/${d.id}`)} />
          ))}
        </Group>
      )}
      {asking ? <PinSheet onClose={() => setAsking(false)} onUnlocked={() => setTab("vault")} /> : null}
    </Screen>
  );
}

export function FileView() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [sheet, setSheet] = useState<"pin" | "delete" | null>(null);
  const { data, error, reload } = useData(() => getDocument(id, vault.token), id);
  const document = data?.document;

  async function move(vaulted: boolean) {
    if (!vault.token) return setSheet("pin");
    await run(() => toggleDocumentVault(id, vaulted, vault.token!), vaulted ? "Moved to vault." : "Moved out of vault.");
  }

  async function remove() {
    if (await run(() => deleteDocument(id))) {
      toast.success("File deleted.", { action: { label: "Undo", onClick: () => void run(() => restoreDocument(id)) } });
      navigate("/files", { replace: true });
    }
  }

  return (
    <Screen title={document?.title ?? "File"} back action={document ? <IconButton icon={Trash2} label="Delete file" onClick={() => setSheet("delete")} /> : null}>
      {error && !document ? (
        <Empty icon={Lock} title="Can't open this file" hint={error}>
          <Button onClick={() => setSheet("pin")}>Enter PIN</Button>
        </Empty>
      ) : !document ? (
        <Loading />
      ) : (
        <>
          {data.items.length ? (
            <Group title="Found in this file">
              {data.items.map((i) => (
                <Row key={i.id} icon={Receipt} title={i.title} detail={i.requires_confirmation ? "Needs your check" : i.entity_name} value={rupees(i.amount)} note={i.is_resolved ? "Done" : when(i.due_date)} noteTone={i.is_resolved ? "brand" : dueTone(i.due_date)} onClick={() => navigate(`/tasks?tab=${i.requires_confirmation ? "check" : i.is_resolved ? "done" : "open"}`)} />
              ))}
            </Group>
          ) : null}
          <Group title="Text">
            <p className="whitespace-pre-wrap break-words p-3 text-[15px] leading-relaxed">{document.raw_text}</p>
          </Group>
          <div className="mt-4">
            <Button kind="soft" onClick={() => void move(!document.is_vaulted)}>
              {document.is_vaulted ? <><LockOpen className="size-5" /> Move out of vault</> : <><Lock className="size-5" /> Move to vault</>}
            </Button>
          </div>
        </>
      )}
      {sheet === "pin" ? <PinSheet onClose={() => setSheet(null)} onUnlocked={() => void reload()} /> : null}
      {sheet === "delete" ? <Confirm title="Delete this file?" text="The tasks found in it are deleted too." action="Delete" onClose={() => setSheet(null)} onYes={() => void remove()} /> : null}
    </Screen>
  );
}
