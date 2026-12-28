import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, ChevronRight, Plus, Zap } from "lucide-react";
import { listUtilityAccounts, markUtilityBillPaid, UtilityAccount } from "@/lib/services";
import { dueTone, run, rupees, shortDate, tap, useData, when } from "../ui/data";
import { Button, Empty, IconButton, Loading, Screen } from "../ui/kit";
import { t } from "@/lib/i18n";
import { AddAccount } from "../ui/forms";
import { accountName, billIsOld, monthName, spaced } from "../ui/bill";

const chips = { bad: "bg-bad-tint text-bad", warn: "bg-warn-tint text-warn", brand: "bg-tint text-brand", plain: "bg-fill text-dim" };

function status(a: UtilityAccount): [string, keyof typeof chips] {
  const bill = a.latest_bill;
  if (!bill) return ["No bill yet", "plain"];
  if (bill.bill_status === "paid") return ["Paid", "brand"];
  return [bill.due_date ? when(bill.due_date) : "Unpaid", dueTone(bill.due_date)];
}

export function Bills() {
  const navigate = useNavigate();
  const { data } = useData(() => listUtilityAccounts(1, 100), "", "bills");
  const [adding, setAdding] = useState(false);
  const accounts = data?.items ?? [];

  return (
    <Screen title={t("Bills")} action={<IconButton icon={Plus} label="Add a bill" onClick={() => setAdding(true)} />}>
      {!data ? (
        <Loading />
      ) : !accounts.length ? (
        <Empty icon={Zap} title="Add your meter once" hint="Type the reference number from any old bill. LifeSync keeps the amounts and due dates.">
          <Button onClick={() => setAdding(true)}><Plus className="size-5" /> {t("Add a bill")}</Button>
        </Empty>
      ) : (
        <ul className="space-y-3 pt-1">
          {accounts.map((a) => {
            const [label, tone] = status(a);
            const bill = a.latest_bill;
            return (
              <li key={a.id}>
                <div className="overflow-hidden rounded-2xl border border-line bg-surface">
                <button type="button" onClick={() => { tap(); navigate(`/bills/${a.id}`); }} className="w-full p-4 text-left active:bg-fill">
                  <span className="flex items-center gap-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-bold">{accountName(a)}</span>
                      <span className="block truncate text-sm text-dim">{a.provider_name} {spaced(a.reference_number)}</span>
                    </span>
                    <ChevronRight aria-hidden className="size-5 shrink-0 text-dim" />
                  </span>
                  <span className="mt-3 flex items-end justify-between gap-3">
                    <span>
                      <span className="block text-[28px] font-bold leading-none tracking-tight">{bill ? rupees(bill.payable_amount) : "Rs --"}</span>
                      {bill ? <span className="mt-1 block text-[13px] text-dim">{monthName(bill.billing_month_key, "long")}</span> : null}
                    </span>
                    <span className={`rounded-full px-3 py-1 text-[13px] font-bold ${chips[tone]}`}>{t(label)}</span>
                  </span>
                  {a.history && a.history.length > 1 ? (
                    <span aria-hidden className="mt-4 flex h-10 items-end gap-1">
                      {a.history.slice(-12).map((m, i, all) => <span key={m.month} className={`min-w-0 flex-1 rounded-t-sm ${i === all.length - 1 ? "bg-brand" : "bg-brand/20"}`} style={{ height: `${Math.max(6, (m.units / Math.max(...all.map((x) => x.units), 1)) * 100)}%` }} />)}
                    </span>
                  ) : null}
                  {a.history && a.history.length > 1 ? <span className="mt-1 block text-xs text-dim">Units, last {Math.min(12, a.history.length)} months</span> : null}
                  {bill && bill.bill_status !== "paid" && bill.due_date && bill.after_due_amount != null ? <span className="mt-2 block text-sm text-dim">After {shortDate(bill.due_date)}: {rupees(bill.after_due_amount)}</span> : null}
                  {billIsOld(a) && bill ? <span className="mt-3 block border-t border-line pt-3 text-sm font-semibold text-brand">A newer bill may be out. Open to get it.</span> : null}
                </button>
                {bill && bill.bill_status !== "paid" ? (
                  <button type="button" onClick={() => void run(() => markUtilityBillPaid(bill.id), "Marked as paid.")} className="flex min-h-12 w-full items-center justify-center gap-2 border-t border-line text-[15px] font-bold text-brand active:bg-fill"><Check className="size-5" /> {t("Mark as paid")}</button>
                ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {adding ? <AddAccount onClose={() => setAdding(false)} onAdded={(path) => navigate(path)} /> : null}
    </Screen>
  );
}
