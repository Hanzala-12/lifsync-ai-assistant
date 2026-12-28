import { useRef, useState, type ReactNode } from "react";
import { Camera, CircleAlert, CircleCheck, Clock } from "./icons";
import { toast } from "sonner";
import { addMeterReading, startMeterCycle, UtilityAccount } from "@/lib/services";
import { LIMIT, meterSays, meterStatus } from "@/lib/meter";
import { canReadPhotos, readPhoto } from "@/lib/readPhoto";
import { dateKey } from "@/local/db";
import { t } from "@/lib/i18n";
import { message, run, shortDate } from "./data";
import { Button, Field, Sheet } from "./kit";
import { accountName } from "./bill";

const cells = (value: number | null) => (value == null ? ["", "", ""] : String(value).padStart(3, "0").split(""));

/** The reading in counter windows, as on the meter by the door, and a 0 to 200 scale under it. */
export function MeterFace({ used, projected, level }: { used: number | null; projected?: number | null; level?: "over" | "risk" | "ok" }) {
  const digits = cells(used);
  const lead = used == null ? 0 : digits.length - String(used).length;
  const end = Math.max(LIMIT * 1.15, (projected ?? 0) * 1.05, (used ?? 0) * 1.05);
  const at = (n: number) => `${(n / end) * 100}%`;
  const fill = level === "over" ? "bg-bad" : level === "risk" ? "bg-warn" : "bg-ink";
  return (
    <div role="img" aria-label={used == null ? "No reading yet" : `${used} of ${LIMIT} units`}>
      <div aria-hidden className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span dir="ltr" className="flex gap-1 rounded-control bg-well p-1.5">
          {digits.map((d, i) => (
            <span key={digits.length - i} className={`grid h-[1.5em] w-[1em] place-items-center overflow-hidden rounded-paper bg-fill text-counter font-extrabold ${level === "over" ? "text-bad" : i < lead ? "text-edge" : "text-ink"}`}>
              <span key={d} className="roll">{d || "–"}</span>
            </span>
          ))}
        </span>
        <span className="font-extrabold leading-tight"><span className="block text-title">of {LIMIT}</span><span className="block text-dim">units</span></span>
      </div>
      <div aria-hidden dir="ltr" className="relative mt-4 h-3 rounded-paper bg-fill">
        {projected != null && used != null && projected > used ? <span className="absolute inset-y-0 border-y border-e border-dashed border-dim" style={{ left: at(used), width: at(projected - used) }} /> : null}
        {used ? <span className={`absolute inset-y-0 left-0 rounded-paper ${fill}`} style={{ width: at(used) }} /> : null}
        <span className="absolute -inset-y-1.5 w-0.5 bg-ink" style={{ left: at(LIMIT) }} />
      </div>
      <div aria-hidden dir="ltr" className="relative mt-2.5 h-5 text-xs font-semibold text-dim">
        <span className="absolute left-0">0</span>
        <span className="absolute -translate-x-1/2" style={{ left: at(100) }}>100</span>
        <span className="absolute -translate-x-1/2 font-extrabold text-ink" style={{ left: at(LIMIT) }}>200</span>
      </div>
    </div>
  );
}

const stateIcon = { over: CircleAlert, close: CircleAlert, old: Clock, ended: Clock, first: Clock, few: Clock, start: Clock, none: Clock, ok: CircleCheck };

/** The electricity month: the reading, where it is heading, and the one thing to do. */
export function MeterHero({ account, onAdd, onOpen, primary = false, compact, children }: { account?: UtilityAccount; onAdd?: () => void; onOpen?: () => void; primary?: boolean; compact?: boolean; children?: ReactNode }) {
  const [sheet, setSheet] = useState<"start" | "read" | null>(null);
  const status = account?.cycle ? meterStatus(account.cycle, dateKey()) : null;
  const live = status && !status.stale ? status : null;
  const says = meterSays(account?.cycle, Boolean(account), dateKey(), shortDate);
  const Icon = stateIcon[says.state];
  const tone = says.state === "over" ? "text-bad" : says.state === "close" ? "text-warn" : "text-ink";
  const known = live?.last ? live : null;
  const act = () => (says.action === "add" ? onAdd?.() : setSheet(says.action));
  const face = <MeterFace used={known ? known.used : null} projected={says.state === "ok" || says.state === "close" ? known?.projected : null} level={known?.level} />;
  return (
    <section aria-label="Electricity units" className="mt-2 rounded-panel border border-line bg-surface p-4">
      <p className="flex items-baseline justify-between gap-3 pb-2.5 text-sm font-semibold text-dim">
        <span className="line-clamp-2 min-w-0 break-words">{account ? accountName(account) : "Electricity"}</span>
        {live && !live.ended ? <span className="shrink-0">{live.daysLeft} days left</span> : null}
      </p>
      {onOpen ? <button type="button" aria-label={known ? `${known.used} of ${LIMIT} units. Open meter` : "Open meter"} onClick={onOpen} className="block w-full text-start">{face}</button> : face}
      <p role="status" className="mt-3 leading-snug">
        <span className={`flex items-center gap-1.5 font-extrabold ${tone}`}><Icon aria-hidden weight="fill" className="size-5 shrink-0" /><span>{says.title}</span></span>
        <span className="mt-0.5 block">{says.text}</span>
      </p>
      {compact && !says.needed ? null : <div className="mt-3"><Button kind={says.needed && primary ? "main" : "soft"} onClick={act}>{{ add: "Add your meter", start: "Enter the reading on your last bill", read: "Add reading" }[says.action]}</Button></div>}
      {children}
      {sheet && account ? <MeterSheet account={account} start={sheet === "start"} onClose={() => setSheet(null)} /> : null}
    </section>
  );
}

/** Takes a picture and offers the numbers found in it. */
function FromPhoto({ kind, floor, onRead }: { kind: "meter" | "bill"; floor?: number; onRead: (value: string, date?: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<string[]>([]);
  if (!canReadPhotos()) return <p className="rounded-control bg-fill p-3 text-sm text-dim">The Android app can read the number from a photo.</p>;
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
          {found.length > 1 ? <div className="flex flex-wrap gap-2">{found.map((n) => <button key={n} type="button" onClick={() => onRead(n)} className="min-h-12 rounded-control bg-fill px-4 font-bold">{n}</button>)}</div> : null}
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

/** The meter on a bill's own page, with the last months under it. */
export function MeterPanel({ account }: { account: UtilityAccount }) {
  const [starting, setStarting] = useState(false);
  const months = (account.history ?? []).slice(-6);
  const over = months.filter((m) => m.units > LIMIT).length;
  return (
    <MeterHero account={account}>
      {account.cycle ? <button type="button" onClick={() => setStarting(true)} className="mt-1 min-h-12 w-full text-sm font-semibold text-dim underline">New bill arrived? Start a new month</button> : null}
      {months.length ? (
        <div className="mt-3 border-t border-line pt-3">
          <p className="text-sm font-semibold text-dim">{over ? `${over} of the last ${months.length} bills went over 200` : months.length === 1 ? "Last bill was not over 200" : `Last ${months.length} bills: none over 200`}</p>
          <ul className="mt-2 grid grid-cols-3 gap-x-4 gap-y-1 text-sm min-[400px]:grid-cols-6">
            {months.map((m) => (
              <li key={m.month}><span className="block text-dim">{new Date(`${m.month}-15`).toLocaleDateString("en-GB", { month: "short" })}</span><span className={`font-extrabold ${m.units > LIMIT ? "text-bad" : ""}`}>{m.units}{m.units > LIMIT ? " over" : ""}</span></li>
            ))}
          </ul>
        </div>
      ) : null}
      {starting ? <MeterSheet account={account} start onClose={() => setStarting(false)} /> : null}
    </MeterHero>
  );
}
