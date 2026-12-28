/** Everything waiting to be done, in one order: late, then today, then what comes next. */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import type { Medication } from "@/api/medication";
import { apiRequest } from "@/lib/api";
import { markItemDone, updateItem, type DashboardUpcomingItem } from "@/lib/services";
import { today, daysFromNow, dueTone, dueWords, run, rupees, tap, type Tone } from "./data";
import { Dot, iconFor } from "./dot";
import { Check, CircleAlert, Clock, Pill, Wallet, type LucideIcon } from "./icons";
import { Button, Sheet } from "./kit";
import { clock } from "./meds";
import { markPaid } from "./paid";

export type NextThing = {
  key: string;
  icon: LucideIcon;
  title: string;
  detail?: string;
  amount?: number | null;
  when: string;
  tone: Tone;
  /** Late things first, then by day, then by time of day. */
  order: string;
  action: string;
  act: () => void;
  item?: DashboardUpcomingItem;
};

const undoable = async (work: () => Promise<unknown>, done: string, back: () => Promise<unknown>) => {
  if (await run(work)) toast.success(done, { duration: 6000, action: { label: "Undo", onClick: () => void run(back) } });
};
const minutesNow = () => new Date().toTimeString().slice(0, 5);

export function useNext(items: DashboardUpcomingItem[], medicines: Medication[]): NextThing[] {
  const navigate = useNavigate();
  const now = minutesNow();
  const list: NextThing[] = items.map((item) => {
    const late = Boolean(item.due_date && daysFromNow(item.due_date) < 0);
    const base = {
      key: `${item.kind}-${item.id}`,
      icon: iconFor(item.kind, `${item.title} ${item.subtitle ?? ""}`),
      title: item.kind === "bill" ? item.title.replace(/ due$/, "") : item.kind === "medication" ? item.title.replace(/^Refill /, "Buy ") : item.title,
      amount: item.amount_pkr,
      when: dueWords(item.due_date),
      tone: dueTone(item.due_date),
      order: late ? `0${item.due_date}` : `1${item.due_date ?? "9999"}~`,
      item,
    };
    if (item.kind === "bill") return { ...base, detail: item.subtitle && !item.title.startsWith(item.subtitle) ? item.subtitle : undefined, action: "Paid", act: () => void markPaid(item.id) };
    if (item.kind === "medication") return { ...base, action: "Bought", act: () => navigate(`/medicines?refill=${item.id}`) };
    return { ...base, action: "Done", act: () => void undoable(() => markItemDone(item.id), "Done.", () => updateItem(item.id, { is_resolved: false })) };
  });
  // One line per medicine: the next dose not ticked today.
  for (const m of medicines) {
    const time = m.is_active ? [...m.times].sort().find((t) => !m.taken_today.includes(t)) : undefined;
    if (!time) continue;
    const taken = (value: boolean) => apiRequest(`/api/medications/${m.id}/taken`, { method: "POST", body: { time, taken: value } });
    list.push({
      key: `dose-${m.id}`, icon: Pill, title: m.name, detail: [m.person, m.dosage].filter(Boolean).join(", ") || undefined,
      when: time <= now ? `Since ${clock(time)}` : `Today, ${clock(time)}`, tone: time <= now ? "warn" : "plain",
      order: `1${today()}${time}`, action: "Taken", act: () => void undoable(() => taken(true), "Taken.", () => taken(false)),
    });
  }
  return list.sort((a, b) => a.order.localeCompare(b.order));
}

export function NextRow({ thing, main, onOpen }: { thing: NextThing; main: boolean; onOpen?: () => void }) {
  const tones: Record<Tone, string> = { bad: "font-bold text-bad", warn: "font-bold text-warn", plain: "text-dim", brand: "text-dim" };
  const words = (
    <>
      <Dot icon={thing.icon} />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 break-words font-bold leading-snug">{thing.title}</span>
        {thing.detail ? <span className="line-clamp-2 break-words text-sm text-dim">{thing.detail}</span> : null}
        <span className="flex flex-wrap items-center gap-x-2.5 text-sm">
          {thing.amount ? <span className="font-extrabold">{rupees(thing.amount)}</span> : null}
          <span className={`flex items-center gap-1 ${tones[thing.tone]}`}>{thing.tone === "bad" ? <CircleAlert aria-hidden weight="fill" className="size-4" /> : thing.tone === "warn" ? <Clock aria-hidden weight="fill" className="size-4" /> : null}<span>{thing.when}</span></span>
        </span>
      </span>
    </>
  );
  return (
    <li className="flex items-center gap-2 pe-4">
      {onOpen ? <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 py-3 ps-4 text-start active:bg-fill">{words}</button> : <div className="flex min-w-0 flex-1 items-center gap-3 py-3 ps-4">{words}</div>}
      <button type="button" aria-label={`${thing.action}: ${thing.title}`} onClick={thing.act} className={`min-h-12 min-w-16 shrink-0 rounded-control px-3 text-sm font-extrabold transition-transform active:scale-95 ${main ? "bg-brand text-on-brand" : "bg-raised"}`}>{thing.action}</button>
    </li>
  );
}

/** Pay, mark as paid or done, or open the thing itself. */
export function NextSheet({ item, onClose }: { item: DashboardUpcomingItem; onClose: () => void }) {
  const navigate = useNavigate();
  const go = (path: string) => { onClose(); navigate(path); };
  return (
    <Sheet title={item.title} onClose={onClose}>
      <p className="pb-4 text-dim">{[item.subtitle, rupees(item.amount_pkr), dueWords(item.due_date)].filter(Boolean).join(", ")}</p>
      <div className="space-y-2">
        {item.kind === "bill" ? <Button onClick={() => { tap(); go(`${item.path}?pay=1`); }}><Wallet className="size-5" /> Pay</Button> : null}
        {item.kind === "bill" ? <Button kind="soft" onClick={() => void markPaid(item.id).then(onClose)}><Check className="size-5" /> Mark as paid</Button> : null}
        {item.kind === "task" ? <Button onClick={() => void undoable(() => markItemDone(item.id), "Done.", () => updateItem(item.id, { is_resolved: false })).then(onClose)}><Check className="size-5" /> Mark as done</Button> : null}
        <Button kind="soft" onClick={() => go(item.path)}>{item.path.startsWith("/files/") ? "Open the file" : "Show details"}</Button>
      </div>
    </Sheet>
  );
}

export function NextList({ things, lead }: { things: NextThing[]; lead: boolean }) {
  const [open, setOpen] = useState<DashboardUpcomingItem | null>(null);
  return (
    <>
      <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
        {things.map((thing, i) => <NextRow key={thing.key} thing={thing} main={lead && i === 0} onOpen={thing.item ? () => setOpen(thing.item!) : undefined} />)}
      </ul>
      {open ? <NextSheet item={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
