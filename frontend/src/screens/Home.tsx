import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, ChartColumn, Check, CircleAlert, FileText, Fuel, Lock, Pill, ReceiptText, Search, Settings, type LucideIcon } from "../ui/icons";
import { clearDemoData, getDashboardUpcoming, getDemoStatus, listItems, listNotifications, listUtilityAccounts, seedDemoData } from "@/lib/services";
import { daysFromNow, run, rupees, tap, useData } from "../ui/data";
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
  const urgent = things[0]?.tone === "bad" || things[0]?.tone === "warn";
  // One lime button at a time: a reading that is needed, unless something is late or due now.
  const readFirst = says.needed && !urgent;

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
    ["Medicines", Pill, () => navigate("/medicines")],
    ["Fuel", Fuel, () => navigate("/vehicles")],
    ["Documents", FileText, () => { vault.viewing = false; navigate("/files"); }],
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

          {meters.length > 1 && meters.length < 4 ? <Segments value={meter!.id} options={meters.map((a) => [a.id, accountName(a)])} onChange={setPicked} /> : null}
          <MeterHero key={meter?.id} account={meter} primary={readFirst} onAdd={() => setAdding("meter")} onOpen={meter ? () => navigate(`/bills/${meter.id}`) : undefined} />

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
                {total ? <span className="text-sm text-dim">{rupees(total)} to pay in 30 days</span> : null}
              </div>
              <NextList things={things.slice(0, SHOWN)} lead={!readFirst} />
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

          <nav aria-label="Your home" className="places mt-7 grid gap-y-2">
            {places.map(([label, icon, open]) => (
              <button key={label} type="button" onClick={() => { tap(); open(); }} className="flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-control text-xs font-bold active:bg-fill"><Dot icon={icon} />{label}</button>
            ))}
          </nav>
        </>
      )}

      {adding === "meter" ? <AddAccount onClose={() => setAdding(null)} onAdded={(path) => navigate(path)} /> : null}
      {adding === "medicine" ? <AddMedicine onClose={() => setAdding(null)} /> : null}
      {adding === "task" ? <AddTask onClose={() => setAdding(null)} /> : null}
    </Screen>
  );
}
