import { useRef, useState } from "react";
import { Camera } from "lucide-react";
import { toast } from "sonner";
import { addMeterReading, startMeterCycle, UtilityAccount } from "@/lib/services";
import { LIMIT, meterStatus } from "@/lib/meter";
import { canReadPhotos, readPhoto } from "@/lib/readPhoto";
import { dateKey } from "@/local/db";
import { t } from "@/lib/i18n";
import { message, run, shortDate } from "./data";
import { Button, Field, Sheet } from "./kit";
import { accountName } from "./bill";

/** The number drums on a mechanical meter. */
function Register({ value }: { value: number }) {
  const digits = String(Math.max(0, value)).padStart(4, "0").split("");
  return (
    <span role="img" aria-label={`${value} units used`} className="register inline-flex gap-1 rounded-md bg-black p-1.5">
      {digits.map((d, i) => <span key={i} className="drum grid h-[68px] w-11 place-items-center text-[52px] font-bold leading-none text-white">{d}</span>)}
    </span>
  );
}

/** Takes a picture and offers the numbers found in it. */
function FromPhoto({ kind, floor, onRead }: { kind: "meter" | "bill"; floor?: number; onRead: (value: string, date?: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<string[]>([]);
  if (!canReadPhotos()) return <p className="rounded-xl bg-fill p-3 text-sm text-dim">The Android app can read the number from a photo.</p>;
  async function read(file: File) {
    setBusy(true);
    try {
      const { numbers, date } = await readPhoto(file, kind, floor);
      setFound(numbers);
      if (numbers.length) onRead(numbers[0], date);
      else toast.error("No number found. Take it closer, or type it.");
    } catch (error) {
      toast.error(message(error));
    }
    setBusy(false);
  }
  return (
    <>
      <Button kind="soft" disabled={busy} onClick={() => input.current?.click()}><Camera className="size-5" /> {busy ? "Reading…" : kind === "meter" ? "Take a photo of the meter" : "Take a photo of the bill"}</Button>
      <input ref={input} type="file" accept="image/*" capture="environment" hidden aria-label="Meter photo" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void read(file); }} />
      {found.length ? (
        <div>
          <p className="pb-1 text-sm text-dim">Check it against the meter before saving.</p>
          {found.length > 1 ? <div className="flex flex-wrap gap-2">{found.map((n) => <button key={n} type="button" onClick={() => onRead(n)} className="min-h-11 rounded-md bg-fill px-4 font-bold">{n}</button>)}</div> : null}
        </div>
      ) : null}
    </>
  );
}

function MeterSheet({ account, start, onClose }: { account: UtilityAccount; start: boolean; onClose: () => void }) {
  const [value, setValue] = useState("");
  const [date, setDate] = useState(dateKey());
  return (
    <Sheet title={t(start ? "Reading on your last bill" : "Meter reading today")} onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run(() => (start ? startMeterCycle(account.id, value, date) : addMeterReading(account.id, value)))) onClose();
        }}
      >
        {start ? <p className="text-sm text-dim">Your bill prints a present reading and the day it was taken. LifeSync counts from there.</p> : null}
        <Field spec={{ name: "value", label: "Meter number", numeric: true }} value={value} onChange={setValue} />
        {start ? <Field spec={{ name: "date", label: "Day it was taken", type: "date" }} value={date} onChange={setDate} /> : null}
        <FromPhoto kind={start ? "bill" : "meter"} floor={start ? undefined : (account.cycle?.readings.at(-1)?.value ?? account.cycle?.start)} onRead={(n, when) => { setValue(n); if (when) setDate(when); }} />
        <div className="pt-2"><Button type="submit">Save reading</Button></div>
      </form>
    </Sheet>
  );
}

export function MeterPanel({ account }: { account: UtilityAccount }) {
  const [sheet, setSheet] = useState<"start" | "read" | null>(null);
  const status = account.cycle ? meterStatus(account.cycle, dateKey()) : null;
  const live = status && !status.stale ? status : null;
  const months = (account.history ?? []).slice(-6);

  let headline = "Stay at 200 units or less";
  let detail = "Going over, even once, can cost you the cheaper rate for six months. Count this month as it happens.";
  if (live && !live.last) {
    headline = "Now read your meter";
    detail = `Counting from ${account.cycle!.start} on ${shortDate(account.cycle!.start_date)}.`;
  } else if (live) {
    if (live.level === "over") {
      headline = `${-live.left} over 200`;
      detail = "This month is past the limit.";
    } else {
      headline = live.level === "risk" ? `Heading for ${live.projected} units` : `${live.left} units left`;
      detail = live.daysLeft === 0 ? `Your reading day is due. ${live.left} units left.` : `Use ${live.perDay} a day or less for ${live.daysLeft} more days.${live.rate != null ? ` You are using ${Math.round(live.rate * 10) / 10}.` : ""}`;
    }
  }

  return (
    <section aria-label={`${accountName(account)} meter`} className="-mx-4 bg-panel px-4 pb-4 pt-3 text-on-panel">
      <p className="flex items-baseline justify-between gap-3 text-sm font-semibold">
        <span className="truncate">{accountName(account)}</span>
        <span className="shrink-0">{live?.last ? `Read ${shortDate(live.last.date)}` : t("200-unit check")}</span>
      </p>
      <div className="mt-3 flex items-end gap-3">
        <Register value={live?.used ?? 0} />
        <span className="pb-1 text-[15px] font-bold leading-tight">units<br />of {LIMIT}</span>
      </div>
      <div className="relative mt-3 h-3 bg-black/15" aria-hidden>
        <span className={`absolute inset-y-0 left-0 ${live?.level === "over" ? "bg-[#a3140c]" : "bg-black"}`} style={{ width: `${Math.min(100, ((live?.used ?? 0) / LIMIT) * 100)}%` }} />
        {live?.projected != null && live.level !== "over" ? <span className="absolute -inset-y-1 w-[3px] bg-[#a3140c]" style={{ left: `${Math.min(99, (live.projected / LIMIT) * 100)}%` }} /> : null}
      </div>
      <p role="status" className="wide mt-3 text-[22px] font-extrabold leading-tight">{headline}</p>
      <p className="mt-1 text-[15px] leading-snug">{detail}</p>
      <button type="button" onClick={() => setSheet(live ? "read" : "start")} className="mt-3 min-h-12 w-full rounded-md bg-black text-base font-bold text-white active:opacity-80">
        {live ? "Add today's reading" : "Enter the reading on your last bill"}
      </button>
      {live ? <button type="button" onClick={() => setSheet("start")} className="min-h-11 w-full text-sm font-semibold underline">New bill arrived? Start a new month</button> : null}
      {months.length ? (
        <div className="mt-2 border-t border-black/25 pt-2">
          <p className="text-sm font-semibold">{months.some((m) => m.units > LIMIT) ? `${months.filter((m) => m.units > LIMIT).length} of the last ${months.length} bills went over 200` : `Last ${months.length} bills: none over 200`}</p>
          <ul className="mt-1.5 grid grid-cols-6 gap-1">
            {months.map((m) => (
              <li key={m.month} className={`rounded-sm py-1 text-center text-sm font-bold ${m.units > LIMIT ? "bg-[#a3140c] text-white" : "bg-black/10"}`}>
                {m.units}<span className="block text-[11px] font-medium">{new Date(`${m.month}-15`).toLocaleDateString("en-GB", { month: "short" })}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {sheet ? <MeterSheet account={account} start={sheet === "start"} onClose={() => setSheet(null)} /> : null}
    </section>
  );
}
