/** Shared pieces for showing bills. */
import { useEffect, useRef, useState } from "react";
import { Camera, RefreshCw } from "./icons";
import { toast } from "sonner";
import { addUtilityBill, fetchUtilityNow, readUtilityBill, UtilityAccount } from "@/lib/services";
import { message, run, rupees, tap, today } from "./data";
import { getApiKey } from "../../local/ai";
import { Button, Field, Segments, Sheet } from "./kit";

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
  const short = months.length <= 6;
  const [picked, setPicked] = useState(months.length - 1);
  const top = Math.max(...months.map((m) => m.units), 1);
  const m = months[Math.min(picked, months.length - 1)];
  return (
    <div className="mt-5 rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[1rem] font-bold">Units used</h2>
        <p className="text-sm font-medium text-dim" role="status">{monthName(m.month)}: {m.units} units, {rupees(m.amount)}</p>
      </div>
      <div className="mt-3 flex h-32 items-end gap-1">
        {months.map((x, i) => (
          <button key={x.month} type="button" aria-label={`${monthName(x.month, "long")}, ${x.units} units`} aria-pressed={i === picked} onClick={() => { tap(); setPicked(i); }} className="flex h-full min-w-0 flex-1 flex-col items-center gap-1">
            <span className="flex w-full flex-1 items-end justify-center">
              <span className={`bar-rise w-full max-w-5 rounded-t-[5px] ${i === picked ? "bg-brand" : "bg-brand/25"}`} style={{ height: `${Math.max(4, (x.units / top) * 100)}%`, animationDelay: `${i * 25}ms` }} />
            </span>
            <span className={`text-xs ${i === picked ? "font-bold" : "text-dim"}`}>{short ? monthName(x.month) : monthName(x.month)[0]}</span>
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
  const ptcl = account.provider_id.startsWith("PTCL");
  const [phone, setPhone] = useState(account.phone_number ?? "");
  const [accountId, setAccountId] = useState(account.reference_number.replace(/\D/g, ""));
  const ready = Boolean(code.trim() && (!ptcl || (phone.trim() && accountId.trim())));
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
      const result = await fetchUtilityNow(account.id, typed ? { code: typed, suffix, ...(ptcl ? { phone, account_id: accountId } : {}) } : undefined);
      if (result.success) {
        toast.success(result.new_bill ? "Your new bill is here." : "Your bill is up to date.");
        if (open.current) onClose();
        return;
      }
      setPicture(result.captcha);
      setCode("");
      if (result.wrong_code) setError(ptcl ? "PTCL did not accept that. Check the phone number, Account ID and letters, then try the new picture." : "Those digits did not match. Try the new picture.");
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
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (ready) void ask(code); }}>
        {picture ? (
          <>
            <p className="text-[1rem] text-dim">{account.provider_name} asks you to type the {ptcl ? "letters" : "digits"} in this picture.</p>
            {ptcl ? (
              <>
                <label className="block text-sm font-medium text-dim">Phone number with area code
                  <input inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0511234567" className="mt-1 min-h-12 w-full rounded-xl border-0 bg-fill px-3 text-base text-ink" />
                </label>
                <label className="block text-sm font-medium text-dim">Account ID
                  <input inputMode="numeric" value={accountId} onChange={(e) => setAccountId(e.target.value)} placeholder="Printed on your bill" className="mt-1 min-h-12 w-full rounded-xl border-0 bg-fill px-3 text-base text-ink" />
                </label>
              </>
            ) : null}
            <div className="flex items-center gap-2">
              <div className="grid min-h-20 flex-1 place-items-center rounded-xl border border-line bg-white p-2">
                <img src={picture} alt="Code from the bill website" className="h-16 max-w-full object-contain" />
              </div>
              <button type="button" aria-label="New picture" disabled={busy} onClick={() => void ask()} className="grid size-12 shrink-0 place-items-center rounded-xl bg-fill"><RefreshCw className="size-5" /></button>
            </div>
            <input aria-label={ptcl ? "Letters in the picture" : "Digits in the picture"} inputMode={ptcl ? "text" : "numeric"} autoCapitalize="characters" autoComplete="off" autoFocus={!ptcl} maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} placeholder={ptcl ? "Type the letters" : "Type the digits"} className="min-h-14 w-full rounded-xl border-0 bg-fill text-center text-2xl font-bold tracking-[0.3em] placeholder:text-base placeholder:font-medium placeholder:tracking-normal placeholder:text-dim" />
            {ptcl ? null : (
              <div>
                <p className="pb-1 text-sm font-medium text-dim">Letter after your reference number</p>
                <Segments value={suffix} onChange={setSuffix} options={[["U", "U (urban)"], ["R", "R (rural)"]]} />
              </div>
            )}
          </>
        ) : busy ? (
          <div className="h-40 animate-pulse rounded-xl bg-fill" role="status" aria-label="Opening the bill website" />
        ) : null}
        {error ? <p role="alert" className="rounded-xl bg-bad-tint p-3 text-sm text-bad">{error}</p> : null}
        {picture ? (
          <Button type="submit" disabled={busy || !ready}>{busy ? "Getting your bill…" : "Get bill"}</Button>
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

/** Puts a bill on this account by hand, or from a screenshot the AI reads first. */
export function AddBill({ account, onClose }: { account: UtilityAccount; onClose: () => void }) {
  const months = Array.from({ length: 6 }, (_, i): [string, string] => {
    const d = new Date(`${today().slice(0, 7)}-15T12:00:00`);
    d.setMonth(d.getMonth() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    return [key, monthName(key, "long")];
  });
  const [values, setValues] = useState({ amount: "", due_date: "", month: months[0][0], after_due_amount: "", units: "" });
  const [busy, setBusy] = useState<"read" | "save" | null>(null);
  const [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const set = (name: keyof typeof values) => (v: string) => setValues((old) => ({ ...old, [name]: v }));

  async function read(picked: File) {
    setBusy("read");
    setError("");
    try {
      const found = await readUtilityBill(account.id, picked);
      const text = (v: unknown) => (v == null ? "" : String(v));
      setValues((old) => ({
        amount: text(found.amount), due_date: text(found.due_date), after_due_amount: text(found.after_due_amount), units: text(found.units),
        month: months.some(([key]) => key === found.month) ? found.month! : old.month,
      }));
    } catch (e) {
      setError(message(e));
    }
    setBusy(null);
  }

  return (
    <Sheet title="Add this bill" onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy("save");
          const ok = await run(() => addUtilityBill(account.id, values), "Bill saved.");
          setBusy(null);
          if (ok) onClose();
        }}
      >
        {getApiKey() ? (
          <>
            <Button kind="soft" disabled={busy !== null} onClick={() => file.current!.click()}>
              <Camera className="size-5" /> {busy === "read" ? "Reading the bill…" : "Fill from screenshot or PDF"}
            </Button>
            <p className="px-1 text-xs text-dim">The picture goes to Google Gemini with your key. Check the figures before saving.</p>
            <input ref={file} type="file" hidden aria-label="Bill picture" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => { const picked = e.target.files?.[0]; e.target.value = ""; if (picked) void read(picked); }} />
          </>
        ) : null}
        {error ? <p role="alert" className="rounded-xl bg-bad-tint p-3 text-sm text-bad">{error}</p> : null}
        <Field spec={{ name: "amount", label: "Amount to pay (Rs)", type: "number" }} value={values.amount} onChange={set("amount")} />
        <Field spec={{ name: "due", label: "Due date", type: "date", optional: true }} value={values.due_date} onChange={set("due_date")} />
        <Field spec={{ name: "month", label: "Bill month", options: months }} value={values.month} onChange={set("month")} />
        <Field spec={{ name: "after", label: "Amount after due date (Rs)", type: "number", optional: true }} value={values.after_due_amount} onChange={set("after_due_amount")} />
        <Field spec={{ name: "units", label: "Units used", type: "number", optional: true }} value={values.units} onChange={set("units")} />
        <div className="pt-2"><Button type="submit" disabled={busy !== null}>{busy === "save" ? "Saving…" : "Save bill"}</Button></div>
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
