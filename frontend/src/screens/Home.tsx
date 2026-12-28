import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, Camera, CaretRight, ChartColumn, Check, CircleAlert, CircleCheckBig, FileText, Fuel, Lock, Pill, ReceiptText, Search, Settings, Sparkles, Zap, type LucideIcon } from "../ui/icons";
import { getDashboardUpcoming, getDemoStatus, listItems, listNotifications, markItemDone, seedDemoData, clearDemoData, DashboardUpcomingItem } from "@/lib/services";
import { daysFromNow, dueTone, run, rupees, shortDate, tap, useData, when } from "../ui/data";
import { Dot, iconFor } from "../ui/dot";
import { listUtilityAccounts } from "@/lib/services";
import { accountName, billIsOld } from "../ui/bill";
import { canReadWebsites } from "@/local/http";
import { backupDue } from "@/lib/backupDue";
import { t } from "@/lib/i18n";
import { AddAccount } from "../ui/forms";
import { markPaid } from "../ui/paid";
import { DosesToday, useMedicines } from "../ui/meds";
import { meterStatus } from "@/lib/meter";
import { dateKey } from "@/local/db";
import { vault } from "../ui/vaultToken";
import { Button, Group, IconButton, Loading, Row, Screen, Sheet } from "../ui/kit";

/** One thing that is due: its picture, its name, the amount and the day. */
function Due({ item, onClick }: { item: DashboardUpcomingItem; onClick: () => void }) {
  const tone = item.status === "overdue" ? "bad" : dueTone(item.due_date) === "warn" ? "warn" : undefined;
  return (
    <button type="button" onClick={onClick} className="flex min-h-[72px] w-full items-center gap-3.5 border-b border-line py-3 text-left last:border-0 active:bg-fill">
      <Dot icon={iconFor(item.kind, `${item.title} ${item.subtitle ?? ""}`)} />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 break-words text-[1rem] font-bold leading-snug">{item.title}</span>
        <span className={`mt-0.5 block text-[0.875rem] ${tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : "text-dim"}`}>{when(item.due_date)}</span>
      </span>
      <span className="max-w-[40%] shrink-0 break-words text-right">
        {item.amount_pkr ? <span className="block text-[1rem] font-extrabold">{rupees(item.amount_pkr)}</span> : null}
        {item.due_date ? <span className="block text-[0.875rem] text-dim">{shortDate(item.due_date)}</span> : null}
      </span>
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
  const medicines = useMedicines();
  const [open, setOpen] = useState<DashboardUpcomingItem | null>(null);
  const meter = (accounts.data?.items ?? []).find((a) => a.category === "Electricity");
  const status = meter?.cycle ? meterStatus(meter.cycle, dateKey()) : null;
  const units = status && !status.stale ? status : null;
  const openVault = () => { vault.viewing = true; navigate("/files"); };
  const tiles: Array<[string, LucideIcon, () => void]> = [
    ["Bills", ReceiptText, () => navigate("/bills")],
    ["Meter", Zap, () => (meter ? navigate(`/bills/${meter.id}`) : setAdding(true))],
    ["Medicines", Pill, () => navigate("/medicines")],
    ["Fuel", Fuel, () => navigate("/vehicles")],
    ["Documents", FileText, () => navigate("/files")],
    ["Tasks", CircleCheckBig, () => navigate("/tasks")],
    ["Spending", ChartColumn, () => navigate("/spending")],
    ["Vault", Lock, openVault],
  ];
  const stale = canReadWebsites() ? (accounts.data?.items ?? []).filter(billIsOld) : [];

  const items = upcoming.data?.items ?? [];
  // "To pay" is what is late or due in the next 30 days.
  const payable = items.filter((i) => i.kind !== "medication" && i.amount_pkr && (!i.due_date || daysFromNow(i.due_date) <= 30));
  const total = payable.reduce((sum, i) => sum + (i.amount_pkr ?? 0), 0);
  const firstBill = payable.find((i) => i.kind === "bill");
  const groups: Array<[string, DashboardUpcomingItem[]]> = [
    ["Late", items.filter((i) => i.status === "overdue")],
    ["This week", items.filter((i) => i.status === "due_soon")],
    ["Later", items.filter((i) => i.status === "upcoming")],
  ];
  const toCheck = review.data?.total ?? 0;
  const needsBackup = backupDue(!demo.data?.active && Boolean(items.length || accounts.data?.items.length));

  return (
    <Screen
      title="LifeSync"
      action={
        <>
          <IconButton icon={Search} label="Search" onClick={() => navigate("/search")} />
          <IconButton icon={Bell} label="Notifications" badge={alerts.data?.unread_count} onClick={() => navigate("/alerts")} />
          <IconButton icon={Settings} label="Settings" onClick={() => navigate("/settings")} />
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
          <button type="button" onClick={() => { tap(); navigate("/chat"); }} className="card mt-2 flex min-h-14 w-full items-center gap-3 px-4 text-left active:bg-fill">
            <Sparkles aria-hidden weight="fill" className="size-5 shrink-0 text-brand" />
            <span className="min-w-0 flex-1 truncate text-[1rem] text-dim">{t("Ask about your home…")}</span>
            <CaretRight aria-hidden className="size-4 text-dim" />
          </button>

          {items.length ? (
            <section className="mt-5">
              <p className="text-sm font-medium text-dim">{t("To pay in the next 30 days")}</p>
              <div className="mt-1 flex items-end justify-between gap-3">
                <p className="text-[2.75rem] font-extrabold leading-none tracking-[-0.04em]">
                  <span className="mr-1.5 text-xl tracking-normal text-dim">Rs</span>{total.toLocaleString("en-PK")}
                </p>
                {firstBill ? <button type="button" onClick={() => { tap(); navigate(`${firstBill.path}?pay=1`); }} className="min-h-12 shrink-0 rounded-full bg-brand px-6 text-[1rem] font-extrabold text-on-brand active:scale-95">{t("Pay")}</button> : null}
              </div>
              <p className="mt-2 text-sm text-dim">
                {payable.length ? `${payable.length} payment${payable.length > 1 ? "s" : ""}${payable[0].due_date ? `, first ${when(payable[0].due_date).toLowerCase()}` : ""}` : "Nothing to pay right now."}
              </p>
            </section>
          ) : null}

          <nav aria-label="Your home" className="mt-6 grid grid-cols-4 gap-y-4">
            {tiles.map(([label, icon, open]) => (
              <button key={label} type="button" onClick={() => { tap(); open(); }} className="flex min-h-20 flex-col items-center gap-2 rounded-2xl text-xs font-bold active:bg-fill">
                <Dot icon={icon} />
                {t(label)}
              </button>
            ))}
          </nav>

          {meter && units ? (
            <button type="button" onClick={() => navigate(`/bills/${meter.id}`)} className="card mt-5 flex w-full items-center gap-3 px-4 py-3 text-left active:bg-fill">
              <span className="min-w-0 flex-1">
                <span className="block text-[1rem] font-bold">{units.left < 0 ? `${-units.left} units over 200` : `${units.left} of 200 units left`}</span>
                <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-fill"><span className={`block h-full rounded-full ${units.level === "over" ? "bg-bad" : units.level === "risk" ? "bg-warn" : "bg-brand"}`} style={{ width: `${Math.min(100, (units.used / 200) * 100)}%` }} /></span>
              </span>
              <CaretRight aria-hidden className="size-4 shrink-0 text-dim" />
            </button>
          ) : null}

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

          <DosesToday medicines={medicines} />

          {groups.map(([title, rows]) =>
            rows.length ? (
              <section key={title} className="mt-6">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="text-base font-extrabold">{t(title)}</h2>
                  <span className="text-[0.875rem] font-semibold text-dim">{rupees(rows.reduce((sum, i) => sum + (i.kind === "medication" ? 0 : i.amount_pkr ?? 0), 0) || null)}</span>
                </div>
                {rows.map((i) => <Due key={`${i.kind}-${i.id}`} item={i} onClick={() => setOpen(i)} />)}
              </section>
            ) : null,
          )}

          {!items.length && !medicines.length ? (
            <>
              <Group title="Set up your home">
                <Row icon={Zap} title="Add your electricity meter" detail="Bills and the 200-unit warning" chevron onClick={() => setAdding(true)} />
                <Row icon={Pill} title="Add a medicine" detail="Reminders to take it and to buy it" chevron onClick={() => navigate("/medicines")} />
                <Row icon={CircleCheckBig} title="Write a task" detail="School fee, birthday, anything" chevron onClick={() => navigate("/tasks")} />
                <Row icon={Camera} title={t("Take a photo")} detail="Of a bill or paper" chevron onClick={() => navigate("/add/photo")} />
              </Group>
              <div className="mt-4"><Button kind="soft" onClick={() => void run(seedDemoData, "Sample data added.")}><Sparkles className="size-5" /> Try sample data</Button></div>
            </>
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
              <Button onClick={() => void markPaid(open.id).then(() => setOpen(null))}><Check className="size-5" /> {t("Mark as paid")}</Button>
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
