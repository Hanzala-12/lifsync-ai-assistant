import { useRef, useState } from "react";
import { Camera } from "./icons";
import { toast } from "sonner";
import { addMeterReading, startMeterCycle, UtilityAccount } from "@/lib/services";
import { LIMIT, meterStatus } from "@/lib/meter";
import { canReadPhotos, readPhoto } from "@/lib/readPhoto";
import { dateKey } from "@/local/db";
import { t } from "@/lib/i18n";
import { message, run, shortDate } from "./data";
import { Button, Field, Sheet } from "./kit";
import { accountName } from "./bill";

/** How much of the 200 is used, with what is left in the middle. */
function Ring({ used, level }: { used: number; level?: string }) {
  const r = 54;
  const round = 2 * Math.PI * r;
  const colour = level === "over" ? "var(--bad)" : level === "risk" ? "var(--warn)" : "var(--brand)";
  const left = LIMIT - used;
  const share = left < 0 ? 1 : left / LIMIT;
  return (
    <svg role="img" aria-label={`${used} units used`} viewBox="0 0 132 132" className="size-32 shrink-0">
      <circle cx="66" cy="66" r={r} fill="none" stroke="var(--fill)" strokeWidth="12" />
      {share > 0 ? <circle cx="66" cy="66" r={r} fill="none" stroke={colour} strokeWidth="12" strokeLinecap="round" strokeDasharray={`${round * share} ${round}`} transform="rotate(-90 66 66)" /> : null}
      <text x="66" y="68" textAnchor="middle" fontSize="34" fontWeight="800" fill="var(--ink)">{Math.abs(left)}</text>
      <text x="66" y="88" textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--dim)">{left < 0 ? "units over" : "units left"}</text>
    </svg>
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
        <Field spec={{ name: "value", label: start ? "Meter reading on that bill (units)" : "Meter reading now (units)", numeric: true }} value={value} onChange={setValue} />
        {start ? <Field spec={{ name: "date", label: "Day it was taken", type: "date" }} value={date} onChange={setDate} /> : null}
        <FromPhoto kind={start ? "bill" : "meter"} floor={start ? undefined : (account.cycle?.readings.at(-1)?.value ?? account.cycle?.start)} onRead={(n, when) => { setValue(n); if (when) setDate(when); }} />
        <div className="pt-2"><Button type="submit">Save reading</Button></div>
      </form>
    </Sheet>
  );
}

export function MeterPanel({ account, history = false }: { account: UtilityAccount; history?: boolean }) {
  const [sheet, setSheet] = useState<"start" | "read" | null>(null);
  const status = account.cycle ? meterStatus(account.cycle, dateKey()) : null;
  const live = status && !status.stale ? status : null;
  const months = (account.history ?? []).slice(-6);

  let headline = "Stay at 200 units or less";
  let detail = "If you use more than 200 units in any month, your rate goes up for six months.";
  if (live && !live.last) {
    headline = "Now read your meter";
    detail = `Counting from ${account.cycle!.start} on ${shortDate(account.cycle!.start_date)}.`;
  } else if (live) {
    if (live.level === "over") {
      headline = `${-live.left} over 200`;
      detail = "This month is past the limit.";
    } else {
      headline = live.level === "risk" ? `Heading for ${live.projected} units` : `${live.used} of ${LIMIT} used`;
      detail = live.daysLeft === 0 ? `Your reading day is due. ${live.left} units left.` : `Use ${live.perDay} a day or less for ${live.daysLeft} more days.${live.rate != null ? ` You are using ${Math.round(live.rate * 10) / 10}.` : ""}`;
    }
  }

  return (
    <section aria-label={`${accountName(account)} meter`} className="card mt-4 p-4">
      <p className="flex items-baseline justify-between gap-3 text-sm font-semibold text-dim">
        <span className="truncate">{accountName(account)}</span>
        <span className="shrink-0">{live?.last ? `Read ${shortDate(live.last.date)}` : t("200-unit check")}</span>
      </p>
      <div className="mt-3 flex items-center gap-4">
        {live ? <Ring used={live.used} level={live.level} /> : null}
        <div className="min-w-0">
          <p role="status" className="text-xl font-extrabold leading-tight">{headline}</p>
          <p className="mt-1.5 text-[0.875rem] leading-snug text-dim">{detail}</p>
        </div>
      </div>
      <div className="mt-3"><Button kind="soft" onClick={() => setSheet(live ? "read" : "start")}>{live ? <><Camera weight="fill" className="size-5" /> Add today's reading</> : "Enter the reading on your last bill"}</Button></div>
      {live ? <button type="button" onClick={() => setSheet("start")} className="min-h-11 w-full text-[0.875rem] font-semibold text-dim underline">New bill arrived? Start a new month</button> : null}
      {history && months.length ? (
        <div className="mt-3 border-t border-line pt-3">
          <p className="text-[0.875rem] font-semibold text-dim">{months.some((m) => m.units > LIMIT) ? `${months.filter((m) => m.units > LIMIT).length} of the last ${months.length} bills went over 200` : months.length === 1 ? "Last bill was not over 200" : `Last ${months.length} bills: none over 200`}</p>
          <ul className="mt-2 grid grid-cols-6 gap-1.5">
            {months.map((m) => (
              <li key={m.month} className={`rounded-lg py-1.5 text-center text-sm font-extrabold ${m.units > LIMIT ? "bg-bad-tint text-bad" : "bg-fill"}`}>
                {m.units}<span className="block text-[0.75rem] font-medium text-dim">{new Date(`${m.month}-15`).toLocaleDateString("en-GB", { month: "short" })}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {sheet ? <MeterSheet account={account} start={sheet === "start"} onClose={() => setSheet(null)} /> : null}
    </section>
  );
}
