/** The "add something" sheets, shared by the Add button and the screens. */
import { createMedication, logFill } from "@/api/medication";
import { addFuelLog, createVehicle, getVehicles } from "@/api/fuel";
import { createUtilityAccount, getUtilityTaxonomy } from "@/lib/services";
import { useState } from "react";
import { toast } from "sonner";
import { run, today, useData } from "./data";
import { Button, Field, Form, Sheet } from "./kit";

type Props = { onClose: () => void };

export function AddAccount({ onClose }: Props) {
  const { data } = useData(getUtilityTaxonomy);
  const [type, setType] = useState("Electricity");
  const [provider, setProvider] = useState("IESCO");
  const [reference, setReference] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const taxonomy = data?.taxonomy ?? {};
  const providers = taxonomy[type]?.providers ?? [];
  return (
    <Sheet title="Add a bill" onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const ok = await run(async () => {
            const result = await createUtilityAccount({ category: type, provider_id: provider, reference_number: reference.trim(), nickname: name.trim() || null });
            toast.success("message" in result ? result.message : "Bill added.");
          });
          setBusy(false);
          if (ok) onClose();
        }}
      >
        <Field spec={{ name: "type", label: "Type", options: Object.entries(taxonomy).map(([k, v]) => [k, v.label]) }} value={type} onChange={(v) => { setType(v); setProvider(taxonomy[v]?.providers[0]?.id ?? ""); }} />
        <Field spec={{ name: "provider", label: "Company", options: providers.map((p) => [p.id, `${p.name} (${p.region})`]) }} value={provider} onChange={setProvider} />
        <Field spec={{ name: "reference", label: "Reference number", numeric: true, placeholder: "Printed on your bill" }} value={reference} onChange={setReference} />
        <Field spec={{ name: "name", label: "Name", optional: true, placeholder: "Home meter" }} value={name} onChange={setName} />
        <div className="pt-2"><Button type="submit" disabled={busy || !provider}>{busy ? "Checking for your bill…" : "Add bill"}</Button></div>
      </form>
    </Sheet>
  );
}

export function AddVehicle({ onClose }: Props) {
  return (
    <Form
      title="Add a vehicle"
      submit="Add vehicle"
      onClose={onClose}
      fields={[
        { name: "name", label: "Name", placeholder: "Honda CD 70" },
        { name: "fuel_type", label: "Fuel", options: [["petrol", "Petrol"], ["diesel", "Diesel"], ["cng", "CNG"], ["electric", "Electric"]] },
        { name: "license_plate", label: "Number plate", optional: true },
      ]}
      onSubmit={(v) => run(() => createVehicle({ name: v.name, fuel_type: v.fuel_type as "petrol", license_plate: v.license_plate || null }), "Vehicle added.")}
    />
  );
}

export function AddFuel({ onClose, vehicleId }: Props & { vehicleId?: string }) {
  const { data } = useData(() => getVehicles(1, 100));
  if (!data) return null;
  if (!data.data.length) return <AddVehicle onClose={onClose} />;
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

export function AddMedicine({ onClose }: Props) {
  return (
    <Form
      title="Add a medicine"
      submit="Add medicine"
      onClose={onClose}
      fields={[
        { name: "name", label: "Medicine name" },
        { name: "dosage", label: "Dose", placeholder: "500 mg" },
        { name: "days", label: "One pack lasts (days)", type: "number", value: "30" },
        { name: "quantity", label: "Tablets in a pack", type: "number", value: "30" },
        { name: "cost", label: "Price of a pack (Rs)", type: "number", optional: true },
      ]}
      onSubmit={(v) =>
        run(async () => {
          const medicine = await createMedication({ name: v.name, dosage: v.dosage, frequency: "daily", quantity_per_fill: Number(v.quantity), days_supply: Number(v.days), cost_per_fill_pkr: v.cost ? Number(v.cost) : null, pharmacy_name: null, notes: null });
          // Count the first pack from today, so the refill reminder works straight away.
          await logFill(medicine.id, { fill_date: today(), quantity: Number(v.quantity), days_supply: Number(v.days), cost_pkr: v.cost ? Number(v.cost) : null });
        }, "Medicine added. You'll be reminded before it runs out.")
      }
    />
  );
}
