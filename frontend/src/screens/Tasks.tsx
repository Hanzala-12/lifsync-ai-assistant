import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Check, CircleCheck, ListTodo } from "lucide-react";
import { toast } from "sonner";
import { confirmItem, deleteItem, Item, listItems, markItemDone, restoreItem, updateItem } from "@/lib/services";
import { dueTone, run, rupees, shortDate, useData, when } from "../ui/data";
import { Button, Empty, Group, Loading, Row, Screen, Segments, Sheet } from "../ui/kit";

type Tab = "open" | "check" | "done";

export function Tasks() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "open";
  const { data } = useData(() => listItems(tab === "check" ? { requires_confirmation: true, limit: 200 } : { requires_confirmation: false, resolved: tab === "done", limit: 200 }), tab, "tasks");
  const [open, setOpen] = useState<Item | null>(null);
  const items = [...(data?.items ?? [])].sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"));
  const toCheck = useData(() => listItems({ requires_confirmation: true, limit: 1 }), "", "to-check").data?.total ?? 0;

  async function remove(item: Item) {
    setOpen(null);
    if (await run(() => deleteItem(item.id))) {
      toast.success("Deleted.", { action: { label: "Undo", onClick: () => void run(() => restoreItem(item.id)) } });
    }
  }

  return (
    <Screen title="Tasks">
      <Segments value={tab} onChange={(v) => setParams({ tab: v }, { replace: true })} options={[["open", "To do"], ["check", toCheck ? `To check (${toCheck})` : "To check"], ["done", "Done"]]} />
      {!data ? (
        <Loading />
      ) : !items.length ? (
        <Empty
          icon={ListTodo}
          title={tab === "done" ? "Nothing done yet" : tab === "check" ? "Nothing to check" : "All clear"}
          hint={tab === "check" ? "Things the AI is unsure about wait here." : "Tasks appear when you add a bill, letter or message."}
        />
      ) : (
        <Group>
          {items.map((i) => (
            <Row
              key={i.id}
              lead={
                tab === "check" ? undefined : (
                  <button
                    type="button"
                    aria-label={i.is_resolved ? `Mark ${i.title} not done` : `Mark ${i.title} done`}
                    className="grid size-14 shrink-0 place-items-center"
                    onClick={() => void run(() => (i.is_resolved ? updateItem(i.id, { is_resolved: false }) : markItemDone(i.id)))}
                  >
                    <span className={`grid size-6 place-items-center rounded-full border-2 ${i.is_resolved ? "border-brand bg-brand text-on-brand" : "border-dim"}`}>
                      {i.is_resolved ? <Check className="size-4" /> : null}
                    </span>
                  </button>
                )
              }
              title={i.title}
              detail={i.entity_name ?? i.item_type}
              value={rupees(i.amount)}
              note={i.is_resolved ? undefined : when(i.due_date)}
              noteTone={dueTone(i.due_date)}
              onClick={() => setOpen(i)}
            />
          ))}
        </Group>
      )}

      {open ? (
        <Sheet title={open.title} onClose={() => setOpen(null)}>
          <p className="text-dim">{[open.entity_name, rupees(open.amount), open.due_date ? `due ${shortDate(open.due_date)}` : null].filter(Boolean).join(", ") || "No amount or date"}</p>
          {open.description ? <p className="pt-2">{open.description}</p> : null}
          {open.requires_confirmation && open.source_text ? <p className="mt-3 rounded-xl bg-fill p-3 text-sm text-dim">From your file: {open.source_text}</p> : null}
          <div className="mt-4 space-y-2">
            {open.requires_confirmation ? (
              <Button onClick={() => void run(() => confirmItem(open.id), "Added to your tasks.").then(() => setOpen(null))}><CircleCheck className="size-5" /> Looks right</Button>
            ) : !open.is_resolved ? (
              <Button onClick={() => void run(() => markItemDone(open.id), "Done.").then(() => setOpen(null))}><Check className="size-5" /> Mark as done</Button>
            ) : null}
            {open.document_id ? <Button kind="soft" onClick={() => { setOpen(null); navigate(`/files/${open.document_id}`); }}>Open the file</Button> : null}
            <Button kind="danger" onClick={() => void remove(open)}>Delete</Button>
          </div>
        </Sheet>
      ) : null}
    </Screen>
  );
}
