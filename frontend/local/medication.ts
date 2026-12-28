/** Medicines and refills. */
import { addDays, dateKey, daysUntil, monthLabel, nowIso, recentMonths, round2, sum, uid, USER_ID, type Database, type Row } from "./db";
import { fail, find, paginate, route } from "./router";

const fillsOf = (db: Database, id: string) =>
  db.fills.filter((f) => f.medication_id === id).sort((a, b) => b.fill_date.localeCompare(a.fill_date) || b.created_at.localeCompare(a.created_at));

export function medicationView(db: Database, medication: Row): Row {
  const fills = fillsOf(db, medication.id);
  const next = fills[0]?.next_refill_date ?? null;
  const days = next ? daysUntil(next) : null;
  const costs = fills.filter((f) => f.cost_pkr != null).map((f) => f.cost_pkr);
  const times: string[] = medication.times ?? [];
  const taken: string[] = medication.taken?.[dateKey()] ?? [];
  const status = !medication.is_active ? "inactive" : days == null || days > 3 ? "ok" : days < 0 ? "overdue" : "due_soon";
  return {
    ...medication, times, taken_today: taken, next_refill_date: next, days_until_refill: days, refill_status: status,
    total_fills: fills.length, avg_cost_per_fill: costs.length ? round2(sum(costs) / costs.length) : null,
  };
}

export function medicationSummary(db: Database) {
  const [previous, current] = recentMonths(2);
  const spend = (key: string) => round2(sum(db.fills.filter((f) => f.fill_date.startsWith(key)).map((f) => f.cost_pkr ?? 0)));
  const views = db.medications.filter((m) => m.is_active).map((m) => medicationView(db, m));
  return {
    total_monthly_spend_pkr: spend(current),
    active_medications_count: views.length,
    due_for_refill_count: views.filter((m) => m.refill_status === "due_soon").length,
    overdue_count: views.filter((m) => m.refill_status === "overdue").length,
    spend_this_month_pkr: spend(current),
    spend_last_month_pkr: spend(previous),
  };
}

const ORDER = ["overdue", "due_soon", "ok", "inactive"];

function cleanTimes(value: unknown): string[] {
  return [...new Set((Array.isArray(value) ? value : []).filter((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(t))).map(String))].sort();
}

function checkAmounts(body: Row) {
  for (const [field, label, max] of [["quantity_per_fill", "Tablets", 10_000], ["quantity", "Tablets", 10_000], ["days_supply", "Days", 3650], ["cost_per_fill_pkr", "Price", 10_000_000], ["cost_pkr", "Price", 10_000_000]] as const) {
    if (body[field] != null && !(Number(body[field]) >= 0 && Number(body[field]) <= max)) fail(422, `${label} must be ${max.toLocaleString("en-PK")} or less`);
  }
  if (body.name != null && String(body.name).length > 60) fail(422, "Use a shorter name");
  for (const [field, label] of [["quantity_per_fill", "Quantity"], ["quantity", "Quantity"], ["days_supply", "Days supply"]]) {
    if (field in body && !(Number(body[field]) > 0)) fail(422, `${label} must be greater than 0`);
  }
}

route("GET", "/api/medications", ({ db, query }) => {
  const rows = db.medications
    .filter((m) => query.get("include_inactive") === "true" || m.is_active)
    .map((m) => medicationView(db, m))
    .sort((a, b) => ORDER.indexOf(a.refill_status) - ORDER.indexOf(b.refill_status) || (a.days_until_refill ?? 1e6) - (b.days_until_refill ?? 1e6) || a.name.localeCompare(b.name));
  const page = paginate(rows, query);
  return { data: page.rows, total: page.total, page: page.page, pages: page.pages };
});
route("POST", "/api/medications", ({ db, body }) => {
  if (!String(body.name ?? "").trim()) fail(422, "Enter the medicine name");
  checkAmounts(body);
  const now = nowIso();
  const medication = {
    cost_per_fill_pkr: null, pharmacy_name: null, notes: null, ...body,
    id: uid(), user_id: USER_ID, name: body.name.trim(), is_active: true, dosage: String(body.dosage ?? "").trim(), times: cleanTimes(body.times), person: String(body.person ?? "").trim() || null, created_at: now, updated_at: now,
  };
  db.medications.push(medication);
  return medicationView(db, medication);
});
route("GET", "/api/medications/summary", ({ db }) => medicationSummary(db));
route("GET", "/api/medications/chart", ({ db, query }) => {
  const keys = recentMonths(Number(query.get("months")) || 6);
  return {
    labels: keys.map(monthLabel),
    datasets: db.medications.map((m) => ({
      label: m.name,
      medication_id: m.id,
      data: keys.map((key) => round2(sum(fillsOf(db, m.id).filter((f) => f.fill_date.startsWith(key)).map((f) => f.cost_pkr ?? 0)))),
    })),
  };
});
route("GET", "/api/medications/due", ({ db, query }) => {
  const rows = db.medications
    .filter((m) => m.is_active)
    .map((m) => medicationView(db, m))
    .filter((m) => m.days_until_refill != null && m.days_until_refill <= 3)
    .map((m) => ({ medication_id: m.id, name: m.name, dosage: m.dosage, next_refill_date: m.next_refill_date, days_until_refill: m.days_until_refill }));
  const page = paginate(rows, query);
  return { data: page.rows, total: page.total, page: page.page, pages: page.pages };
});
route("PATCH", "/api/medications/:id", ({ db, params, body }) => {
  checkAmounts(body);
  const medication = find(db.medications, params.id, "Medication");
  if ("times" in body) body.times = cleanTimes(body.times);
  Object.assign(medication, body, { updated_at: nowIso() });
  return medicationView(db, medication);
});
route("POST", "/api/medications/:id/taken", ({ db, params, body }) => {
  const medication = find(db.medications, params.id, "Medication");
  const today = dateKey();
  const now = new Set<string>(medication.taken?.[today] ?? []);
  if (body.taken) now.add(String(body.time));
  else now.delete(String(body.time));
  // Only the last month is worth keeping.
  const from = addDays(today, -30);
  medication.taken = { ...Object.fromEntries(Object.entries(medication.taken ?? {}).filter(([day]) => day >= from)), [today]: [...now] };
  return medicationView(db, medication);
});
route("DELETE", "/api/medications/:id", ({ db, params }) => {
  const { name } = find(db.medications, params.id, "Medication");
  db.notifications = db.notifications.filter((n) => !(n.type === "medication_refill" && n.body.startsWith(`${name} needs`)));
  db.medications = db.medications.filter((m) => m.id !== params.id);
  db.fills = db.fills.filter((f) => f.medication_id !== params.id);
});
route("POST", "/api/medications/:id/fills", ({ db, params, body }) => {
  const medication = find(db.medications, params.id, "Medication");
  checkAmounts(body);
  const filled = body.fill_date || dateKey();
  const fill = {
    id: uid(), user_id: USER_ID, medication_id: params.id, fill_date: filled, cost_pkr: body.cost_pkr ?? null,
    quantity: Number(body.quantity), days_supply: Number(body.days_supply),
    next_refill_date: addDays(filled, Math.max(0, Number(body.days_supply) - 3)),
    pharmacy_name: body.pharmacy_name?.trim() || null, notes: body.notes?.trim() || null, reminder_sent: false, created_at: nowIso(),
  };
  db.fills.push(fill);
  if (fill.cost_pkr != null) medication.cost_per_fill_pkr = fill.cost_pkr;
  return fill;
});
route("GET", "/api/medications/:id/fills", ({ db, params, query }) => {
  const page = paginate(fillsOf(db, params.id), query);
  return { data: page.rows, total: page.total, page: page.page, pages: page.pages };
});
