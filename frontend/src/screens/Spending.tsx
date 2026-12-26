import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChartColumn, Fuel, Pill, ReceiptText, Zap } from "lucide-react";
import { apiRequest } from "@/lib/api";
import type { Spend } from "@/local/insights";
import { rupees, tap, useData } from "../ui/data";
import { Empty, Group, Loading, Screen } from "../ui/kit";
import { monthName } from "../ui/bill";

type Month = { key: string; total: number; unpaid: number; rows: Spend[] };
const icons = { bill: Zap, fuel: Fuel, medicine: Pill, other: ReceiptText };
const kinds: Array<[Spend["kind"], string]> = [["bill", "Bills"], ["fuel", "Fuel"], ["medicine", "Medicines"], ["other", "Everything else"]];

export function Spending() {
  const navigate = useNavigate();
  const { data } = useData(() => apiRequest<{ months: Month[] }>("/api/insights"), "", "insights");
  const [picked, setPicked] = useState(5);
  if (!data) return <Screen title="Spending" back><Loading /></Screen>;
  const month = data.months[picked];
  const previous = data.months[picked - 1];
  const top = Math.max(...data.months.map((m) => m.total), 1);
  const change = previous?.total && month.total ? month.total - previous.total : 0;

  return (
    <Screen title="Spending" back>
      {!data.months.some((m) => m.total) ? (
        <Empty icon={ChartColumn} title="No spending yet" hint="Bills, fuel and medicines you add show up here month by month." />
      ) : (
        <>
          <section className="rounded-3xl bg-hero p-5 text-white">
            <p className="text-sm font-medium text-white/75">Bills and costs, {monthName(month.key, "long")}</p>
            <p className="mt-1 text-[44px] font-bold leading-none tracking-tight">{rupees(month.total)}</p>
            <p className="mt-2 text-sm text-white/75">
              {[month.unpaid ? `${rupees(month.unpaid)} still to pay` : month.total ? "All paid" : "Nothing recorded", change ? `${rupees(Math.abs(change))} ${change > 0 ? "more" : "less"} than ${monthName(previous.key)}` : ""].filter(Boolean).join(". ")}
            </p>
            <div className="mt-5 flex h-28 items-end gap-2">
              {data.months.map((m, i) => (
                <button key={m.key} type="button" aria-label={`${monthName(m.key, "long")}, ${rupees(m.total)}`} aria-pressed={i === picked} onClick={() => { tap(); setPicked(i); }} className="flex h-full min-w-0 flex-1 flex-col items-center gap-1.5">
                  <span className="flex w-full flex-1 items-end justify-center">
                    <span className={`bar-rise w-full max-w-7 rounded-t-md ${i === picked ? "bg-white" : "bg-white/30"}`} style={{ height: `${Math.max(3, (m.total / top) * 100)}%` }} />
                  </span>
                  <span className={`text-xs ${i === picked ? "font-bold" : "text-white/70"}`}>{monthName(m.key)}</span>
                </button>
              ))}
            </div>
          </section>
          <Group title="Where it goes">
            {kinds.flatMap(([kind, title]) => {
              const rows = month.rows.filter((r) => r.kind === kind);
              if (!rows.length) return [];
              const total = rows.reduce((sum, r) => sum + r.amount, 0);
              const unpaid = rows.filter((r) => !r.paid).reduce((sum, r) => sum + r.amount, 0);
              const Icon = icons[kind];
              return [
                <button key={kind} type="button" onClick={() => { tap(); navigate(rows[0].path); }} className="block w-full px-4 py-3 text-left active:bg-fill">
                  <span className="flex items-center gap-3">
                    <Icon aria-hidden className="size-5 shrink-0 text-dim" />
                    <span className="min-w-0 flex-1 font-semibold">{title}</span>
                    <span className="font-bold">{rupees(total)}</span>
                  </span>
                  <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-fill"><span className="block h-full rounded-full bg-brand" style={{ width: `${(total / month.total) * 100}%` }} /></span>
                  <span className="mt-1.5 block text-[13px] text-dim">{rows.map((r) => r.name).join(", ")}{unpaid ? `. ${rupees(unpaid)} unpaid` : ""}</span>
                </button>,
              ];
            })}
          </Group>
        </>
      )}
    </Screen>
  );
}
