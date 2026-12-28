import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, CalendarDays, Camera, Check, CircleAlert, Lock, Scan, Search, Sparkles, Wallet, Zap } from "../ui/icons";
import { getDashboardUpcoming, getDemoStatus, listItems, listNotifications, markItemDone, markUtilityBillPaid, seedDemoData, clearDemoData, DashboardUpcomingItem } from "@/lib/services";
import { daysFromNow, dueTone, run, rupees, shortDate, useData, when } from "../ui/data";
import { Dot, iconFor } from "../ui/dot";
import { listUtilityAccounts } from "@/lib/services";
import { accountName, billIsOld } from "../ui/bill";
import { canReadWebsites } from "@/local/http";
import { backupDue } from "@/lib/backupDue";
import { t } from "@/lib/i18n";
import { AddAccount } from "../ui/forms";
import { MeterPanel } from "../ui/meter";
import { vault } from "../ui/vaultToken";
import { Button, Empty, Group, IconButton, Loading, Row, Screen, Sheet } from "../ui/kit";

/** One thing that is due: its picture, its name, the amount and the day. */
function Due({ item, onClick }: { item: DashboardUpcomingItem; onClick: () => void }) {
  const tone = item.status === "overdue" ? "bad" : dueTone(item.due_date) === "warn" ? "warn" : undefined;
  return (
    <button type="button" onClick={onClick} className="flex min-h-[72px] w-full items-center gap-3.5 border-b border-line py-3 text-left last:border-0 active:bg-fill">
      <Dot icon={iconFor(item.kind, `${item.title} ${item.subtitle ?? ""}`)} />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 break-words text-[15px] font-bold leading-snug">{item.title}</span>
        <span className={`mt-0.5 block text-[13px] ${tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : "text-dim"}`}>{when(item.due_date)}</span>
      </span>
      <span className="max-w-[40%] shrink-0 break-words text-right">
        {item.amount_pkr ? <span className="block text-[15px] font-extrabold">{rupees(item.amount_pkr)}</span> : null}
        {item.due_date ? <span className="block text-[13px] text-dim">{shortDate(item.due_date)}</span> : null}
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
      title="LifeSync"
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
          {items.length ? (
            <section className="pt-3">
              <p className="text-sm font-medium text-dim">{t("To pay in the next 30 days")}</p>
              <p className="mt-1 text-[52px] font-extrabold leading-none tracking-[-0.04em]">
                <span className="mr-1.5 text-2xl tracking-normal text-dim">Rs</span>{total.toLocaleString("en-PK")}
              </p>
              <p className="mt-2 text-sm text-dim">
                {payable.length ? `${payable.length} payment${payable.length > 1 ? "s" : ""}${payable[0].due_date ? `, first ${when(payable[0].due_date).toLowerCase()}` : ""}` : "Nothing to pay right now."}
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <Button onClick={() => navigate("/bills")}><Wallet weight="bold" className="size-5" /> {t("Pay bills")}</Button>
                <Button kind="soft" onClick={() => navigate("/add/photo")}><Scan weight="bold" className="size-5" /> {t("Scan a bill")}</Button>
              </div>
            </section>
          ) : null}

          {meters.length > 1 ? (
            <div className="scrollbar-none -mx-4 mt-4 flex gap-2 overflow-x-auto px-4">
              {meters.map((a) => <button key={a.id} type="button" aria-pressed={a.id === meter?.id} onClick={() => setMeterId(a.id)} className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-bold ${a.id === meter?.id ? "bg-ink text-bg" : "bg-surface text-dim"}`}>{accountName(a)}</button>)}
            </div>
          ) : null}
          {meter ? <MeterPanel key={meter.id} account={meter} /> : accounts.data ? (
            <section className="card mt-4 p-5">
              <p className="text-[22px] font-extrabold leading-tight">Stay under 200 units</p>
              <p className="mt-1.5 text-sm leading-snug text-dim">Add your electricity meter. LifeSync counts the units and warns you before the rate goes up.</p>
              <div className="mt-4"><Button kind="soft" onClick={() => setAdding(true)}><Zap weight="fill" className="size-5" /> Add my meter</Button></div>
            </section>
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

          {groups.map(([title, rows]) =>
            rows.length ? (
              <section key={title} className="mt-6">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="text-base font-extrabold">{t(title)}</h2>
                  <span className="text-[13px] font-semibold text-dim">{rupees(rows.reduce((sum, i) => sum + (i.amount_pkr ?? 0), 0) || null)}</span>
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
