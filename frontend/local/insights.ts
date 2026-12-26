/** Where the money went, month by month, worked out on the phone. */
import { dateKey, recentMonths, round2, type Database, type Row } from "./db";
import { route } from "./router";
import { visibleItems } from "./items";
import { liveAccounts, providerName } from "./utility";

export type Spend = { name: string; amount: number; kind: "bill" | "fuel" | "medicine" | "other"; paid: boolean; path: string };

function entries(db: Database, month: string): Spend[] {
  const rows: Spend[] = [];
  const billItems = new Set(db.bills.map((b) => b.extracted_item_id));
  for (const account of liveAccounts(db)) {
    const name = account.nickname || providerName(account.provider_id);
    const path = `/bills/${account.id}`;
    const bill = db.bills.find((b) => b.utility_account_id === account.id && !b.deleted_at && b.billing_month_key === month);
    const past = ((account.history ?? []) as Row[]).find((h) => h.month === month);
    const amount = bill?.payable_amount ?? past?.amount;
    // An older month without a saved bill was settled with the next one.
    if (amount) rows.push({ name, amount, kind: "bill", paid: bill ? bill.bill_status === "paid" : true, path });
  }
  for (const log of db.fuelLogs.filter((l) => !l.deleted_at && l.log_date.startsWith(month))) {
    rows.push({ name: db.vehicles.find((v) => v.id === log.vehicle_id)?.name ?? "Fuel", amount: log.amount_pkr, kind: "fuel", paid: true, path: "/vehicles" });
  }
  for (const fill of db.fills.filter((f) => f.cost_pkr && f.fill_date.startsWith(month))) {
    rows.push({ name: db.medications.find((m) => m.id === fill.medication_id)?.name ?? "Medicine", amount: fill.cost_pkr, kind: "medicine", paid: true, path: "/medicines" });
  }
  for (const item of visibleItems(db)) {
    if (billItems.has(item.id) || !item.amount || item.is_duplicate || item.requires_confirmation || item.currency !== "PKR") continue;
    if (!(item.due_date ?? dateKey(new Date(item.created_at))).startsWith(month)) continue;
    rows.push({ name: item.title, amount: item.amount, kind: "other", paid: Boolean(item.is_resolved), path: "/tasks" });
  }
  // Several fill-ups of one bike are one line.
  const merged = new Map<string, Spend>();
  for (const row of rows) {
    const key = `${row.kind} ${row.path} ${row.name} ${row.paid}`;
    const found = merged.get(key);
    if (found) found.amount = round2(found.amount + row.amount);
    else merged.set(key, { ...row });
  }
  return [...merged.values()].sort((a, b) => b.amount - a.amount);
}

route("GET", "/api/insights", ({ db }) => ({
  months: recentMonths(6).map((key) => {
    const rows = entries(db, key);
    const add = (test: (r: Spend) => boolean) => round2(rows.filter(test).reduce((total, r) => total + r.amount, 0));
    return { key, total: add(() => true), unpaid: add((r) => !r.paid), rows };
  }),
}));
