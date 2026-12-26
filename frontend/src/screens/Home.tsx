import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, CalendarDays, Camera, Check, CircleAlert, Fuel, Lock, Pill, Receipt, ScanLine, Search, Sparkles, Zap } from "lucide-react";
import { getDashboardUpcoming, getDemoStatus, listItems, listNotifications, markItemDone, markUtilityBillPaid, seedDemoData, clearDemoData, DashboardUpcomingItem } from "@/lib/services";
import { daysFromNow, dueTone, run, rupees, shortDate, useData, when } from "../ui/data";
import { vault } from "../ui/vaultToken";
import { Button, Empty, Group, IconButton, Loading, Row, Screen, Sheet } from "../ui/kit";

const icons = { bill: Zap, task: Receipt, medication: Pill, alert: CircleAlert };

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

export function Home() {
  const navigate = useNavigate();
  const upcoming = useData(getDashboardUpcoming, "", "upcoming");
  const alerts = useData(() => listNotifications(1, 1), "", "unread");
  const review = useData(() => listItems({ requires_confirmation: true, limit: 1 }), "", "to-check");
  const demo = useData(getDemoStatus);
  const [open, setOpen] = useState<DashboardUpcomingItem | null>(null);

  const items = upcoming.data?.items ?? [];
  // "To pay" is what is late or due in the next 30 days.
  const payable = items.filter((i) => i.kind !== "medication" && i.amount_pkr && (!i.due_date || daysFromNow(i.due_date) <= 30));
  const total = payable.reduce((sum, i) => sum + (i.amount_pkr ?? 0), 0);
  const groups: Array<[string, DashboardUpcomingItem[]]> = [
    ["Late", items.filter((i) => i.status === "overdue")],
    ["This week", items.filter((i) => i.status === "due_soon")],
    ["Later", items.filter((i) => i.status === "upcoming")],
  ];
  const toCheck = review.data?.total ?? 0;

  return (
    <Screen
      title={greeting()}
      action={
        <>
          <IconButton icon={Search} label="Search" onClick={() => navigate("/search")} />
          <IconButton icon={Bell} label="Notifications" badge={alerts.data?.unread_count} onClick={() => navigate("/alerts")} />
        </>
      }
    >
      {!upcoming.data ? (
        <Loading />
      ) : (
        <>
          <div className="mt-1 rounded-[28px] bg-surface p-5 shadow-[0_8px_24px_rgb(16_20_32/0.06)]">
            <p className="text-sm font-semibold text-dim">To pay in the next 30 days</p>
            <p className="mt-1 text-[40px] font-extrabold leading-tight tracking-tight tabular-nums">{rupees(total)}</p>
            <p className="text-sm text-dim">
              {payable.length ? `${payable.length} payment${payable.length > 1 ? "s" : ""}${payable[0].due_date ? `, next on ${shortDate(payable[0].due_date)}` : ""}` : "You're all caught up."}
            </p>
          </div>

          <div className="mt-4 grid grid-cols-4 gap-2">
            {([
              ["Scan", ScanLine, () => navigate("/add/photo")],
              ["Vault", Lock, () => { vault.viewing = true; navigate("/files"); }],
              ["Fuel", Fuel, () => navigate("/vehicles")],
              ["Medicines", Pill, () => navigate("/medicines")],
            ] as const).map(([label, Icon, go]) => (
              <button key={label} type="button" onClick={go} className="flex flex-col items-center gap-1.5 rounded-2xl py-1 text-[13px] font-semibold active:scale-95">
                <span className="grid size-14 place-items-center rounded-[20px] bg-tint text-brand"><Icon className="size-6" /></span>
                {label}
              </button>
            ))}
          </div>

          {toCheck ? (
            <Group>
              <Row icon={CircleAlert} tone="warn" title={`Check ${toCheck} thing${toCheck > 1 ? "s" : ""} the AI found`} detail="Confirm before it reminds you" chevron onClick={() => navigate("/tasks?tab=check")} />
            </Group>
          ) : null}

          {groups.map(([title, rows]) =>
            rows.length ? (
              <Group key={title} title={title}>
                {rows.map((i) => (
                  <Row
                    key={`${i.kind}-${i.id}`}
                    icon={icons[i.kind]}
                    tone={i.status === "overdue" ? "bad" : i.status === "due_soon" ? "warn" : "plain"}
                    title={i.title}
                    detail={i.subtitle}
                    value={rupees(i.amount_pkr)}
                    note={when(i.due_date)}
                    noteTone={dueTone(i.due_date)}
                    onClick={() => setOpen(i)}
                  />
                ))}
              </Group>
            ) : null,
          )}

          {!items.length ? (
            <Empty icon={CalendarDays} title="Nothing due" hint="Take a photo of a bill and LifeSync will remind you before it is due.">
              <Button onClick={() => navigate("/add/photo")}><Camera className="size-5" /> Take a photo</Button>
              <Button kind="soft" onClick={() => void run(seedDemoData, "Sample data added.")}><Sparkles className="size-5" /> Try sample data</Button>
            </Empty>
          ) : null}


          {demo.data?.active ? (
            <div className="mt-4"><Button kind="soft" onClick={() => void run(clearDemoData, "Sample data removed.")}>Remove sample data</Button></div>
          ) : null}
        </>
      )}

      {open ? (
        <Sheet title={open.title} onClose={() => setOpen(null)}>
          <p className="pb-4 text-dim">
            {[open.subtitle, rupees(open.amount_pkr), open.due_date ? `due ${shortDate(open.due_date)}` : null].filter(Boolean).join(", ")}
          </p>
          <div className="space-y-2">
            {open.kind === "bill" ? (
              <Button onClick={() => void run(() => markUtilityBillPaid(open.id), "Marked as paid.").then(() => setOpen(null))}><Check className="size-5" /> Mark as paid</Button>
            ) : null}
            {open.kind === "task" ? (
              <Button onClick={() => void run(() => markItemDone(open.id), "Done.").then(() => setOpen(null))}><Check className="size-5" /> Mark as done</Button>
            ) : null}
            <Button kind="soft" onClick={() => { setOpen(null); navigate(open.kind === "bill" ? "/bills" : open.kind === "medication" ? "/medicines" : open.path); }}>
              {open.kind === "task" ? "Open the file" : "Show details"}
            </Button>
          </div>
        </Sheet>
      ) : null}
    </Screen>
  );
}
