import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PackagePlus, Pause, Pencil, Pill, Play, Plus, Trash2 } from "../ui/icons";
import { deleteMedication, getFills, getMedications, logFill, Medication, updateMedication } from "@/api/medication";
import { run, rupees, shortDate, today, useData, when } from "../ui/data";
import { Button, Confirm, Empty, Form, Group, IconButton, Loading, Row, Screen, Sheet } from "../ui/kit";
import { MedicinesExample } from "../ui/examples";
import { AddMedicine, doseTimes } from "../ui/forms";
import { clock, DosesToday } from "../ui/meds";

export function Medicines() {
  const { data } = useData(() => getMedications(1, 100, true), "", "medicines");
  // Home links straight to "I bought a new pack".
  const refill = useSearchParams()[0].get("refill");
  const [openId, setOpenId] = useState<string | null>(refill);
  const [sheet, setSheet] = useState<"add" | "refill" | "edit" | "remove" | null>(refill ? "refill" : null);
  const medicines = data?.data ?? [];
  const open = medicines.find((m) => m.id === openId);
  const history = useData(async () => (openId ? (await getFills(openId, 1, 10)).data : []), openId ?? "");
  const tone = (m: Medication) => (m.refill_status === "overdue" ? "bad" : m.refill_status === "due_soon" ? "warn" : "plain");

  return (
    <Screen title="Medicines" back action={medicines.length ? <IconButton icon={Plus} label="Add a medicine" onClick={() => setSheet("add")} /> : null}>
      {!data ? (
        <Loading />
      ) : !medicines.length ? (
        <Empty title="No medicines yet" hint="You are reminded to take it, and to buy it before it runs out." example={<MedicinesExample />}>
          <Button onClick={() => setSheet("add")}>Add a medicine</Button>
        </Empty>
      ) : (
        <>
        <DosesToday medicines={medicines} />
        <Group title="All medicines">
          {medicines.map((m) => (
            <Row key={m.id} icon={Pill} tone={m.is_active ? tone(m) : "plain"} title={m.name} detail={[m.person, m.dosage, m.times.map(clock).join(", ")].filter(Boolean).join(", ")} note={!m.is_active ? "Stopped" : m.next_refill_date ? `Buy ${when(m.next_refill_date).toLowerCase()}` : "Add a refill"} noteTone={tone(m)} onClick={() => setOpenId(m.id)} />
          ))}
        </Group>
        </>
      )}

      {open && !sheet ? (
        <Sheet title={open.name} onClose={() => setOpenId(null)}>
          <p className="text-dim">{[open.dosage, open.next_refill_date ? `buy again by ${shortDate(open.next_refill_date)}, a few days before it ends` : null].filter(Boolean).join(", ")}</p>
          <div className="mt-4"><Button onClick={() => setSheet("refill")}><PackagePlus className="size-5" /> I bought a new pack</Button></div>
          <Group>
            <Row icon={Pencil} title="Edit" onClick={() => setSheet("edit")} />
            <Row icon={open.is_active ? Pause : Play} title={open.is_active ? "Stop reminders" : "Start reminders again"} onClick={() => void run(() => updateMedication(open.id, { is_active: !open.is_active }))} />
            <Row icon={Trash2} title="Delete" onClick={() => setSheet("remove")} />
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
            { name: "times", label: "When to take it", checks: doseTimes, value: open.times.join(",") },
            { name: "dosage", label: "Dose", value: open.dosage, optional: true },
            { name: "person", label: "Who takes it", value: open.person ?? "", optional: true },
          ]}
          onSubmit={(v) => run(() => updateMedication(open.id, { name: v.name, dosage: v.dosage, person: v.person || null, times: v.times ? v.times.split(",") : [] } as Partial<Medication>), "Saved.")}
        />
      ) : null}
      {sheet === "remove" && open ? (
        <Confirm title={`Delete ${open.name}?`} text="Its purchase history is deleted too." action="Delete" onClose={() => setSheet(null)} onYes={() => { setOpenId(null); void run(() => deleteMedication(open.id), "Deleted."); }} />
      ) : null}
    </Screen>
  );
}
