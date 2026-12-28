import { useState } from "react";
import { Calculator, Fuel, Plus, RefreshCw, Trash2 } from "../ui/icons";
import { toast } from "sonner";
import { deleteFuelLog, deleteVehicle, FuelLog, getFuelLogs, getFuelPricesCurrent, getFuelSummary, getVehicles, restoreFuelLog, runFuelPricesFetch } from "@/api/fuel";
import { canReadWebsites } from "@/local/http";
import { apiRequest } from "@/lib/api";
import { run, rupees, shortDate, useData } from "../ui/data";
import { Button, Confirm, Empty, Field, Form, Group, IconButton, Loading, Note, Row, Screen, Sheet } from "../ui/kit";
import { VehiclesExample } from "../ui/examples";
import { AddFuel, AddVehicle } from "../ui/forms";

export function Vehicles() {
  const vehicles = useData(() => getVehicles(1, 100), "", "vehicles");
  const [selected, setSelected] = useState("");
  const list = vehicles.data?.data ?? [];
  const current = list.find((v) => v.id === selected) ?? list[0];
  const id = current?.id ?? "";
  const logs = useData(async () => (id ? (await getFuelLogs(id, 1, 50)).data : []), id);
  const summary = useData(async () => (id ? getFuelSummary(id) : null), id);
  const prices = useData(() => getFuelPricesCurrent().catch(() => null));
  const [sheet, setSheet] = useState<"vehicle" | "fuel" | "remove" | "estimate" | null>(null);
  const [log, setLog] = useState<FuelLog | null>(null);
  const [editing, setEditing] = useState<FuelLog | null>(null);
  const [fetching, setFetching] = useState(false);

  async function updatePrices() {
    setFetching(true);
    await run(async () => {
      const result = await runFuelPricesFetch();
      if (result.status !== "saved") throw new Error(result.message);
      toast.success("Prices updated.");
    });
    setFetching(false);
  }

  async function removeLog(entry: FuelLog) {
    setLog(null);
    if (await run(() => deleteFuelLog(entry.vehicle_id, entry.id))) {
      toast.success("Fill-up deleted.", { action: { label: "Undo", onClick: () => void run(() => restoreFuelLog(entry.vehicle_id, entry.id)) } });
    }
  }

  const price = prices.data;

  return (
    <Screen title="Vehicles and fuel" back action={current ? <IconButton icon={Plus} label="Add a vehicle" onClick={() => setSheet("vehicle")} /> : null}>
      {!vehicles.data ? (
        <Loading />
      ) : !current ? (
        <Empty title="No vehicles yet" hint="Add your car or bike to see what fuel costs you." example={<VehiclesExample />}>
          <Button onClick={() => setSheet("vehicle")}>Add a vehicle</Button>
        </Empty>
      ) : (
        <>
          {list.length > 1 ? (
            <div className="scrollbar-none flex gap-2 overflow-x-auto py-1">
              {list.map((v) => (
                <button key={v.id} type="button" aria-pressed={v.id === id} onClick={() => setSelected(v.id)} className={`min-h-12 shrink-0 border-b-[3px] px-1 text-base font-bold ${v.id === id ? "border-brand" : "border-transparent text-dim"}`}>{v.name}</button>
              ))}
            </div>
          ) : null}
          <div className="mt-2 border-b border-line pb-4">
            <p className="text-sm font-medium text-dim">{current.name}, this month</p>
            <p className="mt-1 text-figure font-bold">{rupees(summary.data?.total_spend_this_month ?? 0)}</p>
            <p className="mt-1 text-sm text-dim">{summary.data?.total_litres_this_month ?? 0} litres</p>
            {summary.data?.anomaly_message ? <div className="mt-3"><Note>{summary.data.anomaly_message}</Note></div> : null}
            <div className="mt-4"><Button onClick={() => setSheet("fuel")}><Fuel className="size-5" /> Add fill-up</Button></div>
          </div>
          {logs.data?.length ? (
            <Group title="Fill-ups">
              {logs.data.map((l) => (
                <Row key={l.id} icon={Fuel} title={`${l.litres} litres`} detail={l.efficiency_km_per_litre ? `${l.efficiency_km_per_litre} km per litre` : `${rupees(l.price_per_litre)} per litre`} value={rupees(l.amount_pkr)} note={shortDate(l.log_date)} onClick={() => setLog(l)} />
              ))}
            </Group>
          ) : null}
        </>
      )}

      <Group title="Fuel prices">
        {price ? (
          <>
            {([["Petrol", price.petrol_price], ["Diesel", price.diesel_hsd_price], ["Light diesel", price.diesel_lsd_price], ["Kerosene", price.kerosene_price]] as const).map(([name, value]) =>
              value ? <Row key={name} title={name} value={`Rs ${Number.isInteger(value) ? value : value.toFixed(2)}`} /> : null,
            )}
            <p className="px-3 py-2 text-sm text-dim">{price.source_name} prices since {shortDate(price.revision_date)} {price.revision_date.slice(0, 4)}</p>
          </>
        ) : null}
        <Row icon={RefreshCw} title={fetching ? "Getting prices…" : "Get today's prices"} detail={canReadWebsites() ? undefined : "Works in the Android app"} onClick={() => void updatePrices()} />
        <Row icon={Calculator} title="Estimate monthly cost" onClick={() => setSheet("estimate")} />
      </Group>

      {current ? <Group><Row icon={Trash2} title={`Remove ${current.name}`} onClick={() => setSheet("remove")} /></Group> : null}

      {sheet === "vehicle" ? <AddVehicle onClose={() => setSheet(null)} /> : null}
      {sheet === "fuel" ? <AddFuel vehicleId={id} onClose={() => setSheet(null)} /> : null}
      {sheet === "estimate" ? <Estimate price={price?.petrol_price ?? undefined} onClose={() => setSheet(null)} /> : null}
      {sheet === "remove" && current ? (
        <Confirm title={`Remove ${current.name}?`} text="Its fill-ups are deleted too." action="Remove" onClose={() => setSheet(null)} onYes={() => void run(() => deleteVehicle(current.id), "Vehicle removed.")} />
      ) : null}
      {editing ? (
        <Form
          title="Edit fill-up"
          submit="Save"
          onClose={() => setEditing(null)}
          fields={[
            { name: "amount", label: "Amount (Rs)", type: "number", value: String(editing.amount_pkr) },
            { name: "litres", label: "Litres", type: "number", value: String(editing.litres) },
            { name: "odometer", label: "Meter reading (km)", type: "number", optional: true, value: String(editing.odometer_km ?? "") },
            { name: "date", label: "Date", type: "date", value: editing.log_date },
          ]}
          onSubmit={(v) => run(() => apiRequest(`/api/fuel/vehicles/${editing.vehicle_id}/logs/${editing.id}`, { method: "PATCH", body: { log_date: v.date, litres: Number(v.litres), amount_pkr: Number(v.amount), odometer_km: v.odometer ? Number(v.odometer) : null } }), "Saved.")}
        />
      ) : null}
      {log ? (
        <Sheet title={`${rupees(log.amount_pkr)} on ${shortDate(log.log_date)}`} onClose={() => setLog(null)}>
          <p className="pb-4 text-dim">{log.litres} litres at {rupees(log.price_per_litre)} per litre{log.odometer_km ? `, meter ${log.odometer_km} km` : ""}</p>
          <div className="space-y-2">
            <Button kind="soft" onClick={() => { setEditing(log); setLog(null); }}>Edit fill-up</Button>
            <Button kind="danger" onClick={() => void removeLog(log)}>Delete fill-up</Button>
          </div>
        </Sheet>
      ) : null}
    </Screen>
  );
}

function Estimate({ price, onClose }: { price?: number; onClose: () => void }) {
  const [km, setKm] = useState("");
  const [average, setAverage] = useState("");
  const [rate, setRate] = useState(price ? String(price) : "");
  const cost = Number(average) > 0 ? (Number(km) / Number(average)) * Number(rate) : 0;
  return (
    <Sheet title="Monthly fuel estimate" onClose={onClose}>
      <div className="space-y-3">
        <Field spec={{ name: "km", label: "Distance in a month (km)", type: "number" }} value={km} onChange={setKm} />
        <Field spec={{ name: "average", label: "Average (km per litre)", type: "number" }} value={average} onChange={setAverage} />
        <Field spec={{ name: "rate", label: "Price per litre (Rs)", type: "number" }} value={rate} onChange={setRate} />
        <p className="py-2 text-center text-amount font-bold">{rupees(cost)}</p>
      </div>
    </Sheet>
  );
}
