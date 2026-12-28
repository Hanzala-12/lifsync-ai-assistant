/** A bill drawn as the paper one: company, amount, printed lines, and a payment slip that tears off. */
import type { ReactNode } from "react";
import type { UtilityAccount } from "@/lib/services";
import { dueTone, dueWords, rupees, shortDate, type Tone } from "./data";
import { CircleAlert, Clock } from "./icons";
import { accountName, monthName, spaced } from "./bill";

type PaperProps = {
  company: string;
  name?: string;
  reference?: string;
  month?: string;
  amount: string;
  lines: Array<[string, string]>;
  status?: string;
  tone?: Tone;
  paidOn?: string;
  /** Just marked as paid on this screen, so the stamp lands. */
  landing?: boolean;
  months?: Array<{ month: string; units: number }>;
  onOpen?: () => void;
  children?: ReactNode;
};

/** Units month by month, with this bill's month lit. */
function Months({ months }: { months: Array<{ month: string; units: number }> }) {
  const top = Math.max(...months.map((m) => m.units), 1);
  const [before, now] = months.slice(-2);
  const change = now.units - before.units;
  return (
    <span className="mt-4 block border-t border-edge pt-3">
      <span aria-hidden dir="ltr" className="flex h-12 items-end gap-1">
        {months.map((m, i) => <span key={m.month} className={`min-w-0 flex-1 rounded-t-paper ${i === months.length - 1 ? "bg-brand" : "bg-ink/25"}`} style={{ height: `${Math.max(6, (m.units / top) * 100)}%` }} />)}
      </span>
      <span className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-sm">
        <span className="text-dim">Units, last {months.length} months</span>
        <span className="font-bold">{change === 0 ? `Same as ${monthName(before.month)}` : `${Math.abs(change)} ${change > 0 ? "more" : "fewer"} than ${monthName(before.month)}`}</span>
      </span>
    </span>
  );
}

export function Paper({ company, name, reference, month, amount, lines, status, tone = "plain", paidOn, landing, months, onOpen, children }: PaperProps) {
  const paid = paidOn !== undefined;
  const body = (
    <>
      <span className="flex items-start justify-between gap-3 border-b border-edge pb-2.5">
        <span className="min-w-0">
          <span className="block break-words text-title font-extrabold">{company}</span>
          {name && name !== company ? <span className="block truncate text-sm text-dim">{name}</span> : null}
        </span>
        {month ? <span className="shrink-0 pt-1 text-sm font-semibold text-dim">{month}</span> : null}
      </span>
      {reference ? <span className="block pt-2 text-sm text-dim">Reference number <bdi dir="ltr" className="font-semibold">{reference}</bdi></span> : null}
      <span className="relative block pt-3">
        <span className={`block break-words text-figure font-extrabold tracking-tight ${paid ? "text-dim" : ""}`}>{amount}</span>
        {paid ? (
          <span className={`stamp absolute end-0 top-1 rounded-paper border-[3px] border-double border-ink bg-paper px-3 py-1 text-center font-extrabold leading-tight ${landing ? "stamp-land" : ""}`}>
            <span className="block text-title uppercase tracking-widest">Paid</span>
            {paidOn ? <span className="block text-xs">{paidOn}</span> : null}
          </span>
        ) : null}
      </span>
      {lines.length ? (
        <span className="mt-3 block">
          {lines.map(([label, value]) => <span key={label} className="flex justify-between gap-3 py-0.5 text-sm"><span className="text-dim">{label}</span><span className="text-end font-bold">{value}</span></span>)}
        </span>
      ) : null}
      {months && months.length > 1 ? <Months months={months} /> : null}
    </>
  );
  return (
    <article className="rounded-paper bg-paper">
      {onOpen ? <button type="button" onClick={onOpen} className="block w-full p-4 text-start active:bg-fill">{body}</button> : <div className="p-4">{body}</div>}
      {status || children ? (
        <div className="tear px-4 pb-4 pt-3">
          {status ? (
            <p className={`flex items-center gap-1.5 font-bold ${tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : ""}`}>
              {tone === "bad" ? <CircleAlert aria-hidden weight="fill" className="size-5" /> : tone === "warn" ? <Clock aria-hidden weight="fill" className="size-5" /> : null}<span>{status}</span>
            </p>
          ) : null}
          {children}
        </div>
      ) : null}
    </article>
  );
}

/** The latest bill of one account, on paper. */
export function BillPaper({ account, full, landing, onOpen, children }: { account: UtilityAccount; full?: boolean; landing?: boolean; onOpen?: () => void; children?: ReactNode }) {
  const bill = account.latest_bill;
  const paid = bill?.bill_status === "paid";
  const lines: Array<[string, string]> = [];
  if (bill?.units_consumed != null) lines.push(["Units", String(bill.units_consumed)]);
  if (bill?.due_date) lines.push(["Due date", shortDate(bill.due_date)]);
  if (bill && !paid && bill.due_date && bill.after_due_amount != null && !full) lines.push(["After due date", rupees(bill.after_due_amount)]);
  if (bill?.split_share) lines.push(["Your share", rupees(bill.split_share)]);
  return (
    <Paper
      company={account.provider_name}
      name={accountName(account)}
      reference={full ? undefined : spaced(account.reference_number)}
      month={bill ? monthName(bill.billing_month_key, "long") : undefined}
      amount={bill ? rupees(bill.payable_amount) : "No bill yet"}
      lines={lines}
      status={bill && !paid ? (bill.due_date ? dueWords(bill.due_date) : "Not paid yet") : undefined}
      tone={bill && !paid ? dueTone(bill.due_date) : "plain"}
      paidOn={paid ? (bill.paid_at ? shortDate(bill.paid_at) : "") : undefined}
      landing={landing}
      months={full ? undefined : account.history?.slice(-12)}
      onOpen={onOpen}
    >
      {children}
    </Paper>
  );
}
