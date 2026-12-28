import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, CalendarDays, Camera, Check, CircleAlert, CircleCheckBig, Lock, Pill, Search, Sparkles, Zap } from "lucide-react";
import { getDashboardUpcoming, getDemoStatus, listItems, listNotifications, markItemDone, markUtilityBillPaid, seedDemoData, clearDemoData, DashboardUpcomingItem } from "@/lib/services";
import { daysFromNow, dueTone, run, rupees, shortDate, tap, today, useData, when } from "../ui/data";
import { listUtilityAccounts } from "@/lib/services";
import { accountName, billIsOld, monthName } from "../ui/bill";
import { canReadWebsites } from "@/local/http";
import { backupDue } from "@/lib/backupDue";
import { t } from "@/lib/i18n";
import { AddAccount } from "../ui/forms";
import { MeterPanel } from "../ui/meter";
import { vault } from "../ui/vaultToken";
import { Button, Empty, Group, IconButton, Loading, Row, Screen, Sheet } from "../ui/kit";

const icons = { bill: Zap, task: CircleCheckBig, medication: Pill, alert: CircleAlert };

const todayLabel = () => new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

/** The next 30 days: one stem for each day money is due, taller for bigger amounts. */
function Runway({ dues }: { dues: DashboardUpcomingItem[] }) {
  const [picked, setPicked] = useState<number | null>(null);
  const days = new Map<number, { amount: number; late: boolean; date: string }>();
  for (const item of dues) {
    if (!item.due_date) continue;
    const day = Math.max(0, Math.min(29, daysFromNow(item.due_date)));
    const mark = days.get(day) ?? { amount: 0, late: false, date: item.due_date };
    days.set(day, { ...mark, amount: mark.amount + (item.amount_pkr ?? 0), late: mark.late || item.status === "overdue" });
  }
  const top = Math.max(...[...days.values()].map((d) => d.amount), 1);
  const shown = (picked != null ? days.get(picked) : null) ?? [...days.values()].sort((a, b) => b.amount - a.amount)[0];
  const end = new Date(Date.parse(today()) + 29 * 86_400_000).toISOString().slice(0, 10);
  return (
    <div className="mt-4">
      {shown ? <p className="pb-1 text-[13px] font-bold" role="status">{shortDate(shown.date)}: {rupees(shown.amount)}</p> : null}
      <div className="flex h-12 items-end gap-[3px] border-b border-line">
        {Array.from({ length: 30 }, (_, day) => {
          const mark = days.get(day);
          if (!mark) return <span key={day} aria-hidden className="min-w-0 flex-1" />;
          return (
            <button key={day} type="button" aria-label={`${shortDate(mark.date)}, ${rupees(mark.amount)}`} onClick={() => { tap(); setPicked(day); }} className="flex h-full min-w-0 flex-1 items-end">
              <span className={`bar-rise w-full rounded-t-sm ${mark.late ? "bg-bad" : "bg-ink"}`} style={{ height: `${30 + (mark.amount / top) * 70}%` }} />
            </button>
          );
        })}
      </div>
      <div className="flex gap-[3px]" aria-hidden>{Array.from({ length: 30 }, (_, day) => <span key={day} className="flex h-1.5 min-w-0 flex-1 justify-center">{day % 7 === 0 ? <span className="w-px bg-dim" /> : null}</span>)}</div>
      <div className="mt-1 flex justify-between text-xs text-dim"><span>Today</span><span>{shortDate(end)}</span></div>
    </div>
  );
}

/** One line of the agenda: the date on the left, what is due, and how much. */
function Due({ item, onClick }: { item: DashboardUpcomingItem; onClick: () => void }) {
  const tone = item.status === "overdue" ? "text-bad" : dueTone(item.due_date) === "warn" ? "text-warn" : "";
  const Icon = icons[item.kind];
  return (
    <button type="button" onClick={onClick} className="flex min-h-[72px] w-full items-center gap-3 border-b border-line px-1 py-3 text-left last:border-0 active:bg-fill">
      <span className={`w-11 shrink-0 text-center ${tone}`}>
        {item.due_date ? (
          <>
            <span className="block text-2xl font-bold leading-none">{Number(item.due_date.slice(8, 10))}</span>
            <span className="mt-0.5 block text-xs font-semibold">{monthName(item.due_date.slice(0, 7))}</span>
          </>
        ) : <Icon aria-hidden className="mx-auto size-6 text-dim" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 break-words text-base font-semibold leading-snug">{item.title}</span>
        <span className="mt-0.5 flex items-center gap-1.5 text-sm text-dim">
          <Icon aria-hidden className="size-3.5 shrink-0" />
          <span className={`shrink-0 ${tone}`}>{when(item.due_date)}</span>
        </span>
      </span>
      <span className="max-w-[40%] shrink-0 break-words text-right text-[17px] font-bold">{rupees(item.amount_pkr)}</span>
    </button>
  );
}

export function Home() {
  const navigate = useNavigate();
  const upcoming = useData(getDashboardUpcoming, "", "upcoming");
  const alerts = useData(() => listNotifications(1, 1), "", "unread");
  const review = useData(() => listItems({ requires_confirmation: true, limit: 1 }), "", "to-check");
  const demo = useData(getDemoStatus);
  const accounts = useData(() => listUtilityAccounts(1, 100), "", "bills");
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<DashboardUpcomingItem | null>(null);
  const meters = (accounts.data?.items ?? []).filter((a) => a.category === "Electricity");
  const [meterId, setMeterId] = useState("");
  const meter = meters.find((a) => a.id === meterId) ?? meters[0];
  const stale = canReadWebsites() ? (accounts.data?.items ?? []).filter(billIsOld) : [];

  const items = upcoming.data?.items ?? [];
  // "To pay" is what is late or due in the next 30 days.
  const payable = items.filter((i) => i.amount_pkr && (!i.due_date || daysFromNow(i.due_date) <= 30));
  const total = payable.reduce((sum, i) => sum + (i.amount_pkr ?? 0), 0);
  const groups: Array<[string, DashboardUpcomingItem[]]> = [
    ["Late", items.filter((i) => i.status === "overdue")],
    ["This week", items.filter((i) => i.status === "due_soon")],
    ["Later", items.filter((i) => i.status === "upcoming")],
  ];
  const toCheck = review.data?.total ?? 0;
  const needsBackup = backupDue(!demo.data?.active && Boolean(items.length || accounts.data?.items.length));

  return (
    <Screen
      title={todayLabel()}
      action={
        <>
          <IconButton icon={Lock} label="Vault" onClick={() => { vault.viewing = true; navigate("/files"); }} />
          <IconButton icon={Search} label="Search" onClick={() => navigate("/search")} />
          <IconButton icon={Bell} label="Notifications" badge={alerts.data?.unread_count} onClick={() => navigate("/alerts")} />
        </>
      }
    >
      {!upcoming.data ? (
        <Loading />
      ) : (
        <>
          {demo.data?.active ? (
            <p className="flex items-center justify-between gap-3 px-1 text-sm text-dim">Sample data<button type="button" className="min-h-10 px-2 font-semibold text-brand" onClick={() => void run(clearDemoData, "Sample data removed.")}>Remove</button></p>
          ) : null}
          {meters.length > 1 ? (
            <div className="scrollbar-none -mx-4 flex gap-4 overflow-x-auto px-4">
              {meters.map((a) => <button key={a.id} type="button" aria-pressed={a.id === meter?.id} onClick={() => setMeterId(a.id)} className={`min-h-11 shrink-0 border-b-[3px] text-[15px] font-bold ${a.id === meter?.id ? "border-ink" : "border-transparent text-dim"}`}>{accountName(a)}</button>)}
            </div>
          ) : null}
          {meter ? <MeterPanel key={meter.id} account={meter} /> : accounts.data ? (
            <section className="-mx-4 bg-panel px-4 py-5 text-on-panel">
              <p className="wide text-[26px] font-extrabold leading-tight">Stay under 200 units</p>
              <p className="mt-1 text-[15px]">Add your electricity meter. LifeSync counts the units and warns you before the rate goes up.</p>
              <button type="button" onClick={() => setAdding(true)} className="mt-4 min-h-12 w-full rounded-md bg-black font-bold text-white">Add my meter</button>
            </section>
          ) : null}
          {items.length ? <section className="mt-5 border-b border-line pb-3">
            <p className="text-sm font-medium text-dim">{t("To pay in the next 30 days")}</p>
            <p className="mt-1 text-[44px] font-bold leading-none tracking-tight">{rupees(total)}</p>
            <p className="mt-2 text-sm text-dim">
              {payable.length ? `${payable.length} payment${payable.length > 1 ? "s" : ""}${payable[0].due_date ? `, first ${when(payable[0].due_date).toLowerCase()}` : ""}` : "Nothing to pay right now."}
            </p>
            <Runway dues={payable} />
          </section> : null}

          {stale.length ? (
            <Group>
              {stale.map((a) => <Row key={a.id} icon={Zap} tone="brand" title={`Get the new ${accountName(a)} bill`} detail="Takes one 4-digit code" chevron onClick={() => navigate(`/bills/${a.id}?get=1`)} />)}
            </Group>
          ) : null}

          {needsBackup ? (
            <Group>
              <Row icon={CircleAlert} tone="warn" title={t("Save a copy of your data")} detail="Send it to Drive or WhatsApp, in case this phone is lost" chevron onClick={() => navigate("/settings")} />
            </Group>
          ) : null}

          {toCheck ? (
            <Group>
              <Row icon={CircleAlert} tone="warn" title={`Check ${toCheck} thing${toCheck > 1 ? "s" : ""} the AI found`} detail="Confirm before it reminds you" chevron onClick={() => navigate("/tasks?tab=check")} />
            </Group>
          ) : null}

          {groups.map(([title, rows]) =>
            rows.length ? (
              <section key={title} className="mt-6">
                <div className="flex items-baseline justify-between gap-3 border-b border-line px-1 pb-1.5">
                  <h2 className="text-[15px] font-bold">{t(title)}</h2>
                  <span className="text-sm font-semibold text-dim">{rupees(rows.reduce((sum, i) => sum + (i.amount_pkr ?? 0), 0) || null)}</span>
                </div>
                {rows.map((i) => <Due key={`${i.kind}-${i.id}`} item={i} onClick={() => setOpen(i)} />)}
              </section>
            ) : null,
          )}

          {!items.length ? (
            <Empty icon={CalendarDays} title={t("Nothing due")} hint="Add your meter or take a photo of a bill. LifeSync reminds you before it is due.">
              <Button onClick={() => navigate("/add/photo")}><Camera className="size-5" /> {t("Take a photo")}</Button>
              <Button kind="soft" onClick={() => void run(seedDemoData, "Sample data added.")}><Sparkles className="size-5" /> Try sample data</Button>
            </Empty>
          ) : null}


        </>
      )}

      {adding ? <AddAccount onClose={() => setAdding(false)} onAdded={(path) => navigate(path)} /> : null}

      {open ? (
        <Sheet title={open.title} onClose={() => setOpen(null)}>
          <p className="pb-4 text-dim">
            {[open.subtitle, rupees(open.amount_pkr), open.due_date ? `due ${shortDate(open.due_date)}` : null].filter(Boolean).join(", ")}
          </p>
          <div className="space-y-2">
            {open.kind === "bill" ? (
              <Button onClick={() => void run(() => markUtilityBillPaid(open.id), "Marked as paid.").then(() => setOpen(null))}><Check className="size-5" /> {t("Mark as paid")}</Button>
            ) : null}
            {open.kind === "task" ? (
              <Button onClick={() => void run(() => markItemDone(open.id), "Done.").then(() => setOpen(null))}><Check className="size-5" /> Mark as done</Button>
            ) : null}
            <Button kind="soft" onClick={() => { setOpen(null); navigate(open.path); }}>
              {open.path.startsWith("/files/") ? "Open the file" : "Show details"}
            </Button>
          </div>
        </Sheet>
      ) : null}
    </Screen>
  );
}
