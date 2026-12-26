import { useState } from "react";
import { PackagePlus, Pause, Pencil, Pill, Play, Plus, Trash2 } from "lucide-react";
import { deleteMedication, getFills, getMedications, logFill, Medication, updateMedication } from "@/api/medication";
import { run, rupees, shortDate, today, useData, when } from "../ui/data";
import { Button, Confirm, Empty, Form, Group, IconButton, Loading, Row, Screen, Sheet } from "../ui/kit";
import { AddMedicine } from "../ui/forms";

export function Medicines() {
  const { data } = useData(() => getMedications(1, 100, true));
  const [openId, setOpenId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"add" | "refill" | "edit" | "remove" | null>(null);
  const medicines = data?.data ?? [];
  const open = medicines.find((m) => m.id === openId);
  const history = useData(async () => (openId ? (await getFills(openId, 1, 10)).data : []), openId ?? "");
  const tone = (m: Medication) => (m.refill_status === "overdue" ? "bad" : m.refill_status === "due_soon" ? "warn" : "plain");

  return (
    <Screen title="Medicines" back action={<IconButton icon={Plus} label="Add a medicine" onClick={() => setSheet("add")} />}>
      {!data ? (
        <Loading />
      ) : !medicines.length ? (
        <Empty icon={Pill} title="No medicines yet" hint="Add one and you'll be reminded before it runs out.">
          <Button onClick={() => setSheet("add")}><Plus className="size-5" /> Add a medicine</Button>
        </Empty>
      ) : (
        <Group>
          {medicines.map((m) => (
            <Row key={m.id} icon={Pill} tone={m.is_active ? (tone(m) === "plain" ? "brand" : tone(m)) : "plain"} title={m.name} detail={m.dosage} note={!m.is_active ? "Stopped" : m.next_refill_date ? `Refill ${when(m.next_refill_date).toLowerCase()}` : "Add a refill"} noteTone={tone(m)} onClick={() => setOpenId(m.id)} />
          ))}
        </Group>
      )}

      {open && !sheet ? (
        <Sheet title={open.name} onClose={() => setOpenId(null)}>
          <p className="text-dim">{[open.dosage, open.next_refill_date ? `refill by ${shortDate(open.next_refill_date)}` : null].filter(Boolean).join(", ")}</p>
          <div className="mt-4"><Button onClick={() => setSheet("refill")}><PackagePlus className="size-5" /> I bought a new pack</Button></div>
          <Group>
            <Row icon={Pencil} title="Edit" onClick={() => setSheet("edit")} />
            <Row icon={open.is_active ? Pause : Play} title={open.is_active ? "Stop reminders" : "Start reminders again"} onClick={() => void run(() => updateMedication(open.id, { is_active: !open.is_active }))} />
            <Row icon={Trash2} tone="bad" title="Delete" onClick={() => setSheet("remove")} />
          </Group>
          {history.data?.length ? (
            <Group title="Bought">
              {history.data.map((f) => <Row key={f.id} title={shortDate(f.fill_date)} detail={`${f.quantity} tablets`} value={rupees(f.cost_pkr)} />)}
            </Group>
          ) : null}
        </Sheet>
      ) : null}

      {sheet === "add" ? <AddMedicine onClose={() => setSheet(null)} /> : null}
      {sheet === "refill" && open ? (
        <Form
          title="New pack"
          submit="Save"
          onClose={() => setSheet(null)}
          fields={[
            { name: "date", label: "Bought on", type: "date", value: today() },
            { name: "quantity", label: "Tablets", type: "number", value: String(open.quantity_per_fill) },
            { name: "days", label: "Lasts (days)", type: "number", value: String(open.days_supply) },
            { name: "cost", label: "Price (Rs)", type: "number", value: String(open.cost_per_fill_pkr ?? ""), optional: true },
          ]}
          onSubmit={(v) => run(() => logFill(open.id, { fill_date: v.date, quantity: Number(v.quantity), days_supply: Number(v.days), cost_pkr: v.cost ? Number(v.cost) : null }), "Saved.")}
        />
      ) : null}
      {sheet === "edit" && open ? (
        <Form
          title="Edit medicine"
          submit="Save"
          onClose={() => setSheet(null)}
          fields={[
            { name: "name", label: "Medicine name", value: open.name },
            { name: "dosage", label: "Dose", value: open.dosage },
          ]}
          onSubmit={(v) => run(() => updateMedication(open.id, { name: v.name, dosage: v.dosage }), "Saved.")}
        />
      ) : null}
      {sheet === "remove" && open ? (
        <Confirm title={`Delete ${open.name}?`} text="Its purchase history is deleted too." action="Delete" onClose={() => setSheet(null)} onYes={() => { setOpenId(null); void run(() => deleteMedication(open.id), "Deleted."); }} />
      ) : null}
    </Screen>
  );
}
