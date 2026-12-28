import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, ChartColumn, Check, ChevronRight, CircleAlert, CircleCheckBig, FileText, Fuel, Lock, MessageCircle, Pill, ReceiptText, Search, Settings, Zap, type LucideIcon } from "../ui/icons";
import { clearDemoData, getDashboardUpcoming, getDemoStatus, listItems, listNotifications, listUtilityAccounts, seedDemoData } from "@/lib/services";
import { daysFromNow, run, tap, useData, when } from "../ui/data";
import { Dot } from "../ui/dot";
import { accountName, billIsOld } from "../ui/bill";
import { canReadWebsites } from "@/local/http";
import { backupDue } from "@/lib/backupDue";
import { AddAccount, AddMedicine, AddTask } from "../ui/forms";
import { useMedicines } from "../ui/meds";
import { MeterHero } from "../ui/meter";
import { NextList, useNext } from "../ui/next";
import { meterSays, meterStatus } from "@/lib/meter";
import { dateKey } from "@/local/db";
import { vault } from "../ui/vaultToken";
import { Button, Group, IconButton, Loading, Row, Screen, Segments } from "../ui/kit";

const SHOWN = 5;
const SETUP = "lifesync_setup";

export function Home() {
  const navigate = useNavigate();
  const upcoming = useData(getDashboardUpcoming, "", "upcoming");
  const alerts = useData(() => listNotifications(1, 1), "", "unread");
  const review = useData(() => listItems({ requires_confirmation: true, limit: 1 }), "", "to-check");
  const anyTask = useData(() => listItems({ limit: 50 }), "", "any-task");
  const demo = useData(getDemoStatus, "", "demo");
  const accounts = useData(() => listUtilityAccounts(1, 100), "", "bills");
  const medicines = useMedicines();
  const [adding, setAdding] = useState<"meter" | "medicine" | "task" | null>(null);
  const [picked, setPicked] = useState("");
  const [setup, setSetup] = useState(() => localStorage.getItem(SETUP));

  const items = upcoming.data?.items ?? [];
  const things = useNext(items, medicines);
  const saved = accounts.data?.items ?? [];
  const meters = saved.filter((a) => a.category === "Electricity");
  // With several meters, the one closest to its limit comes first.
  const used = (a: (typeof meters)[number]) => { const s = a.cycle ? meterStatus(a.cycle, dateKey()) : null; return s && !s.stale ? Math.max(s.used, s.projected ?? 0) : -1; };
  const meter = meters.find((a) => a.id === picked) ?? [...meters].sort((a, b) => used(b) - used(a))[0];
  const says = meterSays(meter?.cycle, Boolean(meter), dateKey(), (d) => d);

  const payable = items.filter((i) => i.kind !== "medication" && i.amount_pkr && (!i.due_date || daysFromNow(i.due_date) <= 30));
  const total = payable.reduce((sum, i) => sum + (i.amount_pkr ?? 0), 0);
  const late = payable.some((i) => i.status === "overdue");
  const firstBill = payable.find((i) => i.kind === "bill");
  // One lime button at a time: paying, else a reading that is needed, else the first thing in the list.
  const readFirst = says.needed && !firstBill;

  const ready = Boolean(upcoming.data && accounts.data && anyTask.data);
  const steps: Array<[string, boolean, () => void]> = [
    ["Add your electricity meter", meters.length > 0, () => setAdding("meter")],
    ["Add a medicine", medicines.length > 0, () => setAdding("medicine")],
    ["Write a task", (anyTask.data?.items ?? []).some((i) => i.item_type !== "bill"), () => setAdding("task")],
  ];
  const left = steps.filter(([, done]) => !done).length;
  const nothing = ready && left === steps.length;
  useEffect(() => {
    if (nothing && !localStorage.getItem(SETUP)) { localStorage.setItem(SETUP, "open"); setSetup("open"); }
    else if (setup === "open" && ready && !left) { localStorage.setItem(SETUP, "done"); setSetup("done"); }
  }, [nothing, ready, left, setup]);
  const showSetup = ready && setup === "open" && left > 0 && !demo.data?.active;

  const toCheck = review.data?.total ?? 0;
  const newer = canReadWebsites() ? saved.filter(billIsOld) : [];
  const needsBackup = backupDue(!demo.data?.active && Boolean(items.length || saved.length));
  const places: Array<[string, LucideIcon, () => void]> = [
    ["Bills", ReceiptText, () => navigate("/bills")],
    ["Meter", Zap, () => (meter ? navigate(`/bills/${meter.id}`) : setAdding("meter"))],
    ["Medicines", Pill, () => navigate("/medicines")],
    ["Fuel", Fuel, () => navigate("/vehicles")],
    ["Documents", FileText, () => { vault.viewing = false; navigate("/files"); }],
    ["Tasks", CircleCheckBig, () => navigate("/tasks")],
    ["Spending", ChartColumn, () => navigate("/spending")],
    ["Vault", Lock, () => { vault.viewing = true; navigate("/files"); }],
  ];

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
      {!ready ? (
        <Loading />
      ) : (
        <>
          {demo.data?.active ? (
            <p className="flex items-center justify-between gap-3 text-sm text-dim">Sample data<button type="button" className="min-h-12 min-w-12 px-2 font-bold text-ink underline" onClick={() => void run(clearDemoData, "Sample data removed.")}>Remove</button></p>
          ) : null}

          <button type="button" onClick={() => { tap(); navigate("/chat"); }} className="mt-2 flex min-h-14 w-full items-center gap-3 rounded-panel border border-line bg-surface px-4 text-start active:bg-fill">
            <MessageCircle aria-hidden weight="fill" className="size-5 shrink-0 text-dim" />
            <span className="min-w-0 flex-1 text-dim">Ask about your home…</span>
            <ChevronRight aria-hidden className="flip-rtl size-4 shrink-0 text-dim" />
          </button>

          {items.length ? (
            <section className="mt-5">
              <p className="text-sm font-medium text-dim">To pay in the next 30 days</p>
              <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
                <p dir="ltr" className="text-figure font-extrabold tracking-tight"><span className="me-1.5 text-title tracking-normal text-dim">Rs</span>{total.toLocaleString("en-PK")}</p>
                {firstBill ? <button type="button" onClick={() => { tap(); navigate(`${firstBill.path}?pay=1`); }} className="min-h-12 shrink-0 rounded-full bg-brand px-6 font-extrabold text-on-brand transition-transform active:scale-95">Pay</button> : null}
              </div>
              <p className={`mt-2 flex items-center gap-1.5 text-sm ${late ? "font-bold text-bad" : "text-dim"}`}>{late ? <CircleAlert aria-hidden weight="fill" className="size-4 shrink-0" /> : null}<span>{payable.length ? `${payable.length} payment${payable.length > 1 ? "s" : ""}${payable[0].due_date ? `, first ${when(payable[0].due_date).toLowerCase()}` : ""}` : "Nothing to pay right now."}</span></p>
            </section>
          ) : null}

          <nav aria-label="Your home" className="mt-5 grid grid-cols-4 gap-y-3">
            {places.map(([label, icon, open]) => (
              <button key={label} type="button" onClick={() => { tap(); open(); }} className="flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-control text-xs font-bold active:bg-fill"><Dot icon={icon} />{label}</button>
            ))}
          </nav>

          {meter ? (
            <section className="mt-6">
              {meters.length > 1 && meters.length < 4 ? <Segments value={meter.id} options={meters.map((a) => [a.id, accountName(a)])} onChange={setPicked} /> : null}
              <MeterHero compact key={meter.id} account={meter} primary={readFirst} onOpen={() => navigate(`/bills/${meter.id}`)} />
            </section>
          ) : null}

          {showSetup ? (
            <Group title="Set up your home" aside={<button type="button" className="-my-3 min-h-12 px-2 font-semibold underline" onClick={() => { localStorage.setItem(SETUP, "done"); setSetup("done"); }}>Hide</button>}>
              {steps.map(([title, done, start]) => (
                <Row key={title} title={title} note={done ? "Done" : undefined} chevron={!done} onClick={done ? undefined : start} lead={<span aria-hidden className={`me-2 ms-4 grid size-7 shrink-0 place-items-center rounded-full border-2 ${done ? "border-brand bg-brand text-on-brand" : "border-edge"}`}>{done ? <Check weight="bold" className="size-4" /> : null}</span>} />
              ))}
            </Group>
          ) : null}
          {nothing ? <div className="mt-4"><Button kind="soft" onClick={() => void run(seedDemoData, "Sample data added.")}>Try sample data</Button></div> : null}

          {things.length ? (
            <section className="mt-7">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 pb-2">
                <h2 className="text-title font-extrabold">Next</h2>
              </div>
              <NextList things={things.slice(0, SHOWN)} lead={!readFirst && !firstBill} />
              {things.length > SHOWN ? <button type="button" className="min-h-12 w-full text-start font-bold underline" onClick={() => { tap(); navigate("/tasks"); }}>See all {things.length}</button> : null}
            </section>
          ) : !nothing ? (
            <section className="mt-7">
              <h2 className="text-title font-extrabold">Next</h2>
              <p className="mt-1 text-dim">Nothing is due. You are up to date.</p>
            </section>
          ) : null}

          {newer.length || toCheck || needsBackup ? (
            <Group>
              {newer.map((a) => <Row key={a.id} icon={ReceiptText} title={`Get the new ${accountName(a)} bill`} detail={a.provider_id.startsWith("PTCL") ? "Type the letters from their picture" : "Takes one 4-digit code"} chevron onClick={() => navigate(`/bills/${a.id}?get=1`)} />)}
              {toCheck ? <Row icon={CircleAlert} title={`Check ${toCheck} thing${toCheck > 1 ? "s" : ""} the AI found`} detail="Confirm before it reminds you" chevron onClick={() => navigate("/tasks?tab=check")} /> : null}
              {needsBackup ? <Row icon={CircleAlert} title="Save a copy of your data" detail="Send it to Drive or WhatsApp, in case this phone is lost" chevron onClick={() => navigate("/settings")} /> : null}
            </Group>
          ) : null}

        </>
      )}

      {adding === "meter" ? <AddAccount onClose={() => setAdding(null)} onAdded={(path) => navigate(path)} /> : null}
      {adding === "medicine" ? <AddMedicine onClose={() => setAdding(null)} /> : null}
      {adding === "task" ? <AddTask onClose={() => setAdding(null)} /> : null}
    </Screen>
  );
}
