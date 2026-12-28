import { Dot } from "../ui/dot";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Fuel, Pill, ReceiptText, Zap } from "../ui/icons";
import { apiRequest } from "@/lib/api";
import type { Spend } from "@/local/insights";
import { rupees, tap, useData } from "../ui/data";
import { SpendingExample } from "../ui/examples";
import { Button, Empty, Group, Loading, Screen } from "../ui/kit";
import { monthName } from "../ui/bill";

type Month = { key: string; total: number; unpaid: number; rows: Spend[] };
const icons = { bill: Zap, fuel: Fuel, medicine: Pill, other: ReceiptText };
const kinds: Array<[Spend["kind"], string]> = [["bill", "Bills"], ["fuel", "Fuel"], ["medicine", "Medicines"], ["other", "Everything else"]];

export function Spending() {
  const navigate = useNavigate();
  const { data } = useData(() => apiRequest<{ months: Month[] }>("/api/insights"), "", "insights");
  const [chosen, setPicked] = useState(5);
  if (!data) return <Screen title="Spending" back><Loading /></Screen>;
  // Months before the first cost are left out, so the chart has no empty stretch.
  const first = Math.max(0, data.months.findIndex((m) => m.total));
  const shown = data.months.slice(first);
  const picked = Math.max(chosen, first);
  const month = data.months[picked];
  const previous = data.months[picked - 1];
  const top = Math.max(...data.months.map((m) => m.total), 1);
  const change = previous?.total && month.total ? month.total - previous.total : 0;

  return (
    <Screen title="Spending" back>
      {!data.months.some((m) => m.total) ? (
        <Empty title="No spending yet" hint="Bills, fuel and medicines you add are totalled here each month." example={<SpendingExample />}>
          <Button onClick={() => navigate("/bills")}>Go to bills</Button>
        </Empty>
      ) : (
        <>
          <section className="border-b border-line pb-3">
            <p className="text-sm font-medium text-dim">Bills and costs, {monthName(month.key, "long")}</p>
            <p className="mt-1 text-figure font-bold leading-none tracking-tight">{rupees(month.total)}</p>
            <p className="mt-2 text-sm text-dim">
              {[month.unpaid ? `${rupees(month.unpaid)} still to pay` : month.total ? "All paid" : "Nothing recorded", change ? `${rupees(Math.abs(change))} ${change > 0 ? "more" : "less"} than ${monthName(previous.key)}` : ""].filter(Boolean).join(". ")}
            </p>
            {shown.length > 1 ? <div dir="ltr" ref={(row) => { if (row && !row.dataset.placed) { row.dataset.placed = "1"; row.scrollLeft = row.scrollWidth; } }} className="scrollbar-none -mx-2 mt-5 flex h-28 items-end overflow-x-auto">
              {shown.map((m, i) => (
                <button key={m.key} type="button" aria-label={`${monthName(m.key, "long")}, ${rupees(m.total)}`} aria-pressed={first + i === picked} onClick={() => { tap(); setPicked(first + i); }} className="flex h-full min-w-12 flex-1 flex-col items-center gap-1.5">
                  <span className="flex w-full flex-1 items-end justify-center">
                    <span className={`bar-rise w-full max-w-7 rounded-t-paper ${first + i === picked ? "bg-brand" : "bg-ink/25"}`} style={{ height: `${Math.max(3, (m.total / top) * 100)}%` }} />
                  </span>
                  <span className={`text-xs ${first + i === picked ? "font-bold" : "text-dim"}`}>{monthName(m.key)}</span>
                </button>
              ))}
            </div> : null}
          </section>
          <Group title="Where it goes">
            {kinds.flatMap(([kind, title]) => {
              const rows = month.rows.filter((r) => r.kind === kind);
              if (!rows.length) return [];
              const total = rows.reduce((sum, r) => sum + r.amount, 0);
              const unpaid = rows.filter((r) => !r.paid).reduce((sum, r) => sum + r.amount, 0);
              const Icon = icons[kind];
              return [
                <button key={kind} type="button" onClick={() => { tap(); navigate(rows[0].path); }} className="block w-full px-4 py-3 text-start active:bg-fill">
                  <span className="flex items-center gap-3">
                    <Dot icon={Icon} />
                    <span className="min-w-0 flex-1 font-semibold">{title}</span>
                    <span className="font-bold">{rupees(total)}</span>
                  </span>
                  <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-fill"><span className="block h-full rounded-full bg-dim" style={{ width: `${(total / month.total) * 100}%` }} /></span>
                  <span className="mt-1.5 block text-sm text-dim">{rows.map((r) => r.name).join(", ")}{unpaid ? `. ${rupees(unpaid)} unpaid` : ""}</span>
                </button>,
              ];
            })}
          </Group>
        </>
      )}
    </Screen>
  );
}
