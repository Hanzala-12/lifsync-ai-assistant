/** Shared pieces for showing bills. */
import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { fetchUtilityNow, UtilityAccount } from "@/lib/services";
import { message, rupees, tap, today } from "./data";
import { Button, Segments, Sheet } from "./kit";

export const accountName = (a: UtilityAccount) => a.nickname || a.provider_name;

/** A reference printed the way the bill prints it: 2, 5 and 7 digits. */
export const spaced = (ref: string) => (/^\d{14}$/.test(ref) ? `${ref.slice(0, 2)} ${ref.slice(2, 7)} ${ref.slice(7)}` : ref);

/** Opens the company's own bill page, with the number copied so it can be pasted there. */
export function openOfficial(a: UtilityAccount) {
  void navigator.clipboard?.writeText(a.reference_number).then(() => toast.success("Number copied. Paste it on their page."), () => {});
  window.open(a.official_url!, "_blank", "noopener");
}

/** Electricity bills come monthly; true once the saved one is from an earlier month. */
export const billIsOld = (a: UtilityAccount) => a.needs_code && (!a.latest_bill || a.latest_bill.billing_month_key < today().slice(0, 7));

export const monthName = (key: string, style: "short" | "long" = "short") =>
  new Date(`${key}-15T12:00:00`).toLocaleDateString("en-GB", { month: style, ...(style === "long" ? { year: "numeric" } : {}) });

/** Units used in the last months, as printed on the bill. Tap a bar to read it. */
export function UsageChart({ history }: { history: NonNullable<UtilityAccount["history"]> }) {
  const months = history.slice(-12);
  const [picked, setPicked] = useState(months.length - 1);
  const top = Math.max(...months.map((m) => m.units), 1);
  const m = months[Math.min(picked, months.length - 1)];
  return (
    <div className="mt-5 rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[15px] font-bold">Units used</h2>
        <p className="text-sm font-medium text-dim" role="status">{monthName(m.month)}: {m.units} units, {rupees(m.amount)}</p>
      </div>
      <div className="mt-3 flex h-32 items-end gap-1">
        {months.map((x, i) => (
          <button key={x.month} type="button" aria-label={`${monthName(x.month, "long")}, ${x.units} units`} aria-pressed={i === picked} onClick={() => { tap(); setPicked(i); }} className="flex h-full min-w-0 flex-1 flex-col items-center gap-1">
            <span className="flex w-full flex-1 items-end justify-center">
              <span className={`bar-rise w-full max-w-5 rounded-t-[5px] ${i === picked ? "bg-brand" : "bg-brand/25"}`} style={{ height: `${Math.max(4, (x.units / top) * 100)}%`, animationDelay: `${i * 25}ms` }} />
            </span>
            <span className={`text-xs ${i === picked ? "font-bold" : "text-dim"}`}>{monthName(x.month)[0]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Fetches a bill: shows the website's picture code and sends what the person types. */
export function GetBill({ account, onClose }: { account: UtilityAccount; onClose: () => void }) {
  const [picture, setPicture] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [suffix, setSuffix] = useState<"U" | "R">(account.suffix ?? "U");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const started = useRef(false);
  // A closed sheet must not act when a slow answer arrives.
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => { open.current = false; };
  }, []);

  async function ask(typed?: string) {
    setBusy(true);
    setError("");
    try {
      const result = await fetchUtilityNow(account.id, typed ? { code: typed, suffix } : undefined);
      if (result.success) {
        toast.success(result.new_bill ? "Your new bill is here." : "Your bill is up to date.");
        if (open.current) onClose();
        return;
      }
      setPicture(result.captcha);
      setCode("");
      if (result.wrong_code) setError("Those digits did not match. Try the new picture.");
    } catch (e) {
      setPicture(null);
      setError(message(e));
    }
    setBusy(false);
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void ask();
  }, []);

  return (
    <Sheet title="Get your bill" onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (code.trim()) void ask(code); }}>
        {picture ? (
          <>
            <p className="text-[15px] text-dim">{account.provider_name} asks you to type the digits in this picture.</p>
            <div className="flex items-center gap-2">
              <div className="grid min-h-20 flex-1 place-items-center rounded-xl border border-line bg-white p-2">
                <img src={picture} alt="Code from the bill website" className="h-16 max-w-full object-contain" />
              </div>
              <button type="button" aria-label="New picture" disabled={busy} onClick={() => void ask()} className="grid size-12 shrink-0 place-items-center rounded-xl bg-fill"><RefreshCw className="size-5" /></button>
            </div>
            <input aria-label="Digits in the picture" inputMode="numeric" autoComplete="off" autoFocus maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} placeholder="Type the digits" className="min-h-14 w-full rounded-xl border-0 bg-fill text-center text-2xl font-bold tracking-[0.3em] placeholder:text-base placeholder:font-medium placeholder:tracking-normal placeholder:text-dim" />
            <div>
              <p className="pb-1 text-sm font-medium text-dim">Letter after your reference number</p>
              <Segments value={suffix} onChange={setSuffix} options={[["U", "U (urban)"], ["R", "R (rural)"]]} />
            </div>
          </>
        ) : busy ? (
          <div className="h-40 animate-pulse rounded-xl bg-fill" role="status" aria-label="Opening the bill website" />
        ) : null}
        {error ? <p role="alert" className="rounded-xl bg-bad-tint p-3 text-sm text-bad">{error}</p> : null}
        {picture ? (
          <Button type="submit" disabled={busy || !code.trim()}>{busy ? "Getting your bill…" : "Get bill"}</Button>
        ) : !busy ? (
          <>
            <Button onClick={() => void ask()}>Try again</Button>
            {account.official_url ? <Button kind="soft" onClick={() => openOfficial(account)}>Open official website</Button> : null}
          </>
        ) : null}
      </form>
    </Sheet>
  );
}

/** How this month's units compare, from the bill's own history. */
export function usageNote(history: NonNullable<UtilityAccount["history"]>, month: string): string | null {
  const now = history.find((h) => h.month === month);
  const before = history.filter((h) => h.month < month).at(-1);
  if (!now || !before || !before.units) return null;
  const change = Math.round(((now.units - before.units) / before.units) * 100);
  const yearAgo = history.find((h) => h.month === `${Number(month.slice(0, 4)) - 1}${month.slice(4)}`);
  const first = change === 0 ? `Same units as ${monthName(before.month, "long")}.` : `${Math.abs(change)}% ${change > 0 ? "more" : "fewer"} units than ${monthName(before.month, "long")}.`;
  return yearAgo ? `${first} A year ago it was ${yearAgo.units} units.` : first;
}
