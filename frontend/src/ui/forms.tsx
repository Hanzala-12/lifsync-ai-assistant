import { searchModels } from "@/lib/vehicleList";
import { readFamilyMessage } from "@/lib/family";
import { canReadWebsites } from "@/local/http";
import { toast } from "sonner";
/** The "add something" sheets, shared by the Add button and the screens. */
import { createMedication, logFill } from "@/api/medication";
import { addFuelLog, createVehicle, getVehicles } from "@/api/fuel";
import { addUtilityBill, createUtilityAccount, getUtilityTaxonomy } from "@/lib/services";
import { apiRequest } from "@/lib/api";
import { useRef, useState } from "react";
import { run, today, useData } from "./data";
import { Button, Field, Form, Sheet } from "./kit";

type Props = { onClose: () => void };

export function AddAccount({ onClose, onAdded }: Props & { onAdded?: (path: string) => void }) {
  const { data } = useData(getUtilityTaxonomy);
  const [type, setType] = useState("Electricity");
  const [provider, setProvider] = useState("IESCO");
  const [reference, setReference] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [amount, setAmount] = useState("");
  const [due, setDue] = useState("");
  const taxonomy = data?.taxonomy ?? {};
  const providers = taxonomy[type]?.providers ?? [];
  const fetches = canReadWebsites() && Boolean(providers.find((p) => p.id === provider)?.can_fetch);
  const paste = (text: string) => {
    setMessage(text);
    const shared = readFamilyMessage(text);
    const found = shared && Object.entries(taxonomy).find(([, v]) => v.providers.some((p) => p.id === shared.provider));
    if (!shared || !found) return;
    setType(found[0]);
    setProvider(shared.provider);
    setReference(shared.reference);
  };
  return (
    <Sheet title="Add a bill" onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          let next = "";
          const ok = await run(async () => {
            const account = await createUtilityAccount({ category: type, provider_id: provider, reference_number: reference.replace(/[\s-]/g, ""), nickname: name.trim() || null });
            if (amount) await addUtilityBill(account.id, { amount, due_date: due, month: today().slice(0, 7), after_due_amount: "", units: "" });
            next = `/bills/${account.id}${account.needs_code && !amount ? "?get=1" : ""}`;
          });
          // Picture-code companies go straight on to the picture code, so no message is in its way.
          if (next && !next.includes("get=1")) toast.success("Bill added.");
          setBusy(false);
          if (ok) { onClose(); onAdded?.(next); }
        }}
      >
        <Field spec={{ name: "type", label: "Type", options: Object.entries(taxonomy).map(([k, v]) => [k, v.label]) }} value={type} onChange={(v) => { setType(v); setProvider(taxonomy[v]?.providers[0]?.id ?? ""); }} />
        <Field spec={{ name: "provider", label: "Company", options: providers.map((p) => [p.id, `${p.name} (${p.region})`]) }} value={provider} onChange={setProvider} />
        <Field spec={{ name: "reference", label: provider.startsWith("PTCL") ? "Account ID" : provider === "SNGPL" ? "Consumer number (Account ID)" : "Reference number", numeric: true, placeholder: "Printed on your bill" }} value={reference} onChange={setReference} />
        {provider.startsWith("PTCL") && canReadWebsites() ? <p className="rounded-control bg-fill p-3 text-sm text-dim">Next, type your phone number and the letters in PTCL's picture.</p> : !fetches && canReadWebsites() ? <p className="rounded-control bg-fill p-3 text-sm text-dim">This company wants you on its own website. It opens inside LifeSync, and you save the bill from there.</p> : null}
        {!fetches ? (
          <>
            <Field spec={{ name: "amount", label: "Amount to pay (Rs)", type: "number", optional: true }} value={amount} onChange={setAmount} />
            <Field spec={{ name: "due", label: "Due date", type: "date", optional: true }} value={due} onChange={setDue} />
          </>
        ) : null}
        <Field spec={{ name: "name", label: "Name", optional: true, placeholder: "Home meter" }} value={name} onChange={setName} />
        <Field spec={{ name: "family", label: "Message from family", optional: true, multiline: true, placeholder: "Paste it here to fill the form" }} value={message} onChange={paste} />
        <div className="pt-2"><Button type="submit" disabled={busy || !provider}>{busy ? "Saving…" : "Add bill"}</Button></div>
      </form>
    </Sheet>
  );
}

export function AddVehicle({ onClose, onAdded }: Props & { onAdded?: () => void }) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<{ name: string; fuel: string } | null>(null);
  if (picked) {
    return (
      <Form
        title={picked.name}
        submit="Add vehicle"
        onClose={onClose}
        fields={[
          { name: "fuel_type", label: "Fuel", value: picked.fuel, options: [["petrol", "Petrol"], ["diesel", "Diesel"], ["cng", "CNG"], ["electric", "Electric"]] },
          { name: "license_plate", label: "Number plate", optional: true },
        ]}
        onSubmit={(v) => run(async () => { await createVehicle({ name: picked.name, fuel_type: v.fuel_type as "petrol", license_plate: v.license_plate || null }); onAdded?.(); }, "Vehicle added.")}
      />
    );
  }
  const typed = query.trim();
  return (
    <Sheet title="Add a vehicle" onClose={onClose}>
      <Field spec={{ name: "search", label: "Search car or bike", placeholder: "Alto, CD 70, Civic…" }} value={query} onChange={setQuery} />
      <ul className="mt-2 h-[50dvh] divide-y divide-line overflow-y-auto">
        {searchModels(typed, 100).map((m) => (
          <li key={m.name}>
            <button type="button" onClick={() => setPicked(m)} className="flex min-h-12 w-full items-center justify-between gap-3 text-start active:bg-fill">
              <span className="font-semibold">{m.name}</span>
              <span className="text-sm text-dim">{m.kind}</span>
            </button>
          </li>
        ))}
        {typed ? (
          <li>
            <button type="button" onClick={() => setPicked({ name: typed, fuel: "petrol" })} className="min-h-12 w-full text-start font-semibold underline">Use “{typed}”</button>
          </li>
        ) : null}
      </ul>
    </Sheet>
  );
}

export function AddFuel({ onClose, vehicleId }: Props & { vehicleId?: string }) {
  const { data } = useData(() => getVehicles(1, 100));
  const added = useRef(false);
  if (!data) return null;
  // With no vehicle yet, add one first and then carry on to the fill-up.
  if (!data.data.length) return <AddVehicle onClose={() => { if (!added.current) onClose(); }} onAdded={() => { added.current = true; }} />;
  return (
    <Form
      title="Add fill-up"
      submit="Save fill-up"
      onClose={onClose}
      fields={[
        { name: "vehicle", label: "Vehicle", value: vehicleId ?? data.data[0].id, options: data.data.map((v) => [v.id, v.name]) },
        { name: "amount", label: "Amount (Rs)", type: "number" },
        { name: "litres", label: "Litres", type: "number" },
        { name: "odometer", label: "Meter reading (km)", type: "number", optional: true },
        { name: "date", label: "Date", type: "date", value: today() },
      ]}
      onSubmit={(v) => run(() => addFuelLog(v.vehicle, { log_date: v.date, litres: Number(v.litres), amount_pkr: Number(v.amount), odometer_km: v.odometer ? Number(v.odometer) : null }), "Fill-up saved.")}
    />
  );
}

export const doseTimes: Array<[string, string]> = [["08:00", "Morning"], ["14:00", "Afternoon"], ["21:00", "Night"]];

export function AddMedicine({ onClose }: Props) {
  return (
    <Form
      title="Add a medicine"
      submit="Add medicine"
      onClose={onClose}
      fields={[
        { name: "name", label: "Medicine name" },
        { name: "times", label: "When to take it", checks: doseTimes, value: "08:00" },
        { name: "dosage", label: "Dose", placeholder: "500 mg", optional: true },
        { name: "person", label: "Who takes it", placeholder: "Ammi, Abbu, me", optional: true },
        { name: "days", label: "One pack lasts (days)", type: "number", value: "30" },
        { name: "quantity", label: "Tablets in a pack", type: "number", value: "30" },
        { name: "cost", label: "Price of a pack (Rs)", type: "number", optional: true },
      ]}
      onSubmit={(v) =>
        run(async () => {
          const medicine = await createMedication({ name: v.name, dosage: v.dosage, frequency: "daily", quantity_per_fill: Number(v.quantity), days_supply: Number(v.days), cost_per_fill_pkr: v.cost ? Number(v.cost) : null, pharmacy_name: null, notes: null, times: v.times ? v.times.split(",") : [], person: v.person || null } as Parameters<typeof createMedication>[0]);
          // Count the first pack from today, so the refill reminder works straight away.
          await logFill(medicine.id, { fill_date: today(), quantity: Number(v.quantity), days_supply: Number(v.days), cost_pkr: v.cost ? Number(v.cost) : null });
        }, "Medicine added.")
      }
    />
  );
}

export function AddTask({ onClose }: Props) {
  return (
    <Form
      title="New task"
      submit="Save task"
      onClose={onClose}
      fields={[
        { name: "title", label: "What do you need to do?", placeholder: "School fee" },
        { name: "due_date", label: "Date", type: "date", optional: true },
        { name: "amount", label: "Amount (Rs)", type: "number", optional: true },
      ]}
      onSubmit={(v) => run(() => apiRequest("/api/items", { method: "POST", body: v }), "Task saved.")}
    />
  );
}
