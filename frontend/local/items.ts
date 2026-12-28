/** Action items, reminders and notifications. */
import { addDays, dateKey, daysUntil, nowIso, uid, USER_ID, type Database, type Row } from "./db";
import { fail, find, paginate, route } from "./router";
import { fuelSummary } from "./fuel";
import { medicationSummary } from "./medication";

/** Items that are visible in normal lists: not deleted and not inside the vault. */
export function visibleItems(db: Database): Row[] {
  const vaulted = new Set(db.documents.filter((d) => d.is_vaulted).map((d) => d.id));
  return db.items.filter((item) => !item.deleted_at && !vaulted.has(item.document_id)).map(withUrgency);
}

export function computeUrgency(priority: string, due: string | null): string {
  if (priority === "critical" || (due && daysUntil(due) < 0)) return "overdue";
  if (!due) return "low";
  const days = daysUntil(due);
  if (priority === "high") return days <= 7 ? "high" : "medium";
  return days <= 3 ? "high" : days <= 7 ? "medium" : "low";
}

/** Urgency moves as the due date approaches, so it is worked out on every read. */
export function withUrgency(item: Row): Row {
  const urgency = computeUrgency(item.context_priority, item.due_date);
  return { ...item, urgency, final_urgency: urgency };
}

export function newItem(fields: Row): Row {
  const now = nowIso();
  return {
    id: uid(), user_id: USER_ID, item_type: "other", title: "Untitled Item", description: null, due_date: null,
    amount: null, currency: "PKR", entity_name: null, context_priority: "medium", priority_reason: null,
    confidence: 1, source_text: null, is_grounded: null, grounding_reason: null, requires_confirmation: false,
    confirmed_at: now, is_duplicate: false, duplicate_of: null, is_resolved: false, resolved_at: null,
    completed_at: null, deleted_at: null, created_at: now, updated_at: now,
    ...fields,
  };
}

/** A reminder two days before the due date at 9 AM, never in the past. */
export function addReminder(db: Database, item: Row): void {
  if (!item.due_date || db.reminders.some((r) => r.extracted_item_id === item.id)) return;
  let at = new Date(`${addDays(item.due_date, -2)}T09:00:00`);
  if (at.getTime() < Date.now()) at = new Date(Date.now() + 5 * 60_000);
  db.reminders.push({
    id: uid(), user_id: USER_ID, extracted_item_id: item.id, channel: "in_app", remind_at: at.toISOString(),
    snoozed_until: null, is_recurring: false, recurrence_pattern: null, recurrence_interval: 1,
    sent: false, sent_at: null, last_notified_at: null, created_at: nowIso(), updated_at: nowIso(),
  });
}

export function flagDuplicate(db: Database, item: Row): void {
  if (!item.entity_name || !item.due_date || item.amount == null) return;
  const original = db.items.find(
    (other) =>
      other.id !== item.id && !other.deleted_at && !other.is_resolved && other.item_type === item.item_type &&
      other.due_date === item.due_date && other.amount != null &&
      other.entity_name?.trim().toLowerCase() === item.entity_name.trim().toLowerCase() &&
      Math.abs(other.amount - item.amount) <= Math.max(Math.abs(other.amount) * 0.05, 0.01)
  );
  if (original) {
    item.is_duplicate = true;
    item.duplicate_of = original.duplicate_of ?? original.id;
  }
}

export function notify(db: Database, type: string, title: string, body: string): void {
  db.notifications.push({ id: uid(), user_id: USER_ID, type, title, body, read_at: null, created_at: nowIso() });
}

function update(item: Row, changes: Row): Row {
  Object.assign(item, changes, { updated_at: nowIso() });
  return withUrgency(item);
}

function resolve(item: Row, done: boolean): Row {
  if (done && item.requires_confirmation) fail(409, "Item requires manual confirmation before completion");
  const at = done ? item.resolved_at ?? nowIso() : null;
  return update(item, { is_resolved: done, resolved_at: at, completed_at: at });
}

route("GET", "/api/items", ({ db, query }) => {
  let rows = visibleItems(db);
  const type = query.get("type");
  const urgency = query.get("urgency");
  if (type) rows = rows.filter((i) => i.item_type === type);
  if (urgency) rows = rows.filter((i) => i.final_urgency === urgency);
  for (const flag of ["resolved", "requires_confirmation"]) {
    const wanted = query.get(flag);
    const field = flag === "resolved" ? "is_resolved" : flag;
    if (wanted !== null) rows = rows.filter((i) => String(i[field]) === wanted);
  }
  if (query.get("include_duplicates") !== "true") rows = rows.filter((i) => !i.is_duplicate);
  rows.sort((a, b) => a.confidence - b.confidence || (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"));
  const page = paginate(rows, query);
  return { items: page.rows, page: page.page, limit: page.limit, total: page.total, last_synced_at: nowIso() };
});

/** A task the person writes themselves: school fee, a birthday, anything. */
route("POST", "/api/items", ({ db, body }) => {
  const title = String(body.title ?? "").trim();
  if (!title) fail(422, "Write what you need to do.");
  const amount = body.amount === "" || body.amount == null ? null : Number(body.amount);
  if (amount != null && !(amount >= 0 && amount < 1e9)) fail(422, "That number is too large. Check it.");
  const item = newItem({ document_id: null, title: title.slice(0, 120), entity_name: "My task", amount, due_date: /^\d{4}-\d{2}-\d{2}$/.test(String(body.due_date)) ? body.due_date : null });
  db.items.push(item);
  addReminder(db, item);
  return withUrgency(item);
});

route("GET", "/api/items/summary", ({ db }) => {
  const rows = visibleItems(db);
  const open = rows.filter((i) => !i.is_resolved && !i.requires_confirmation);
  const by_category: Record<string, number> = {};
  for (const item of open) by_category[item.item_type] = (by_category[item.item_type] ?? 0) + 1;
  const fuel = fuelSummary(db);
  const meds = medicationSummary(db);
  return {
    total: rows.length,
    overdue: open.filter((i) => i.final_urgency === "overdue").length,
    high_urgency: open.filter((i) => i.final_urgency === "high").length,
    resolved: rows.filter((i) => i.is_resolved).length,
    duplicates_detected: rows.filter((i) => i.is_duplicate && !i.is_resolved).length,
    by_category,
    fuel: { total_spend_this_month: fuel.total_spend_this_month, anomaly_detected: fuel.anomaly_detected, anomaly_message: fuel.anomaly_message },
    medications: { active_count: meds.active_medications_count, due_for_refill_count: meds.due_for_refill_count, overdue_count: meds.overdue_count, spend_this_month_pkr: meds.spend_this_month_pkr },
  };
});

function bulk(apply: (db: Database, item: Row, body: Row) => void) {
  return ({ db, body }: { db: Database; body: Row }) => {
    const ids: string[] = [...new Set<string>(body.item_ids ?? [])];
    const rows = db.items.filter((i) => ids.includes(i.id) && !i.deleted_at && i.requires_confirmation);
    if (!ids.length || rows.length !== ids.length) fail(404, "One or more items were not found in review state");
    for (const item of rows) apply(db, item, body);
    return { updated: rows.length, item_ids: ids };
  };
}

function confirm(db: Database, item: Row): Row {
  const result = update(item, { requires_confirmation: false, confirmed_at: nowIso() });
  addReminder(db, item);
  return result;
}

route("PATCH", "/api/items/bulk/confirm", bulk((db, item) => void confirm(db, item)));
route("PATCH", "/api/items/bulk/reject", bulk((_db, item) => void update(item, { deleted_at: nowIso() })));
route("PATCH", "/api/items/bulk/due-date", bulk((_db, item, body) => void update(item, { due_date: body.due_date ?? null })));
route("PATCH", "/api/items/:id/confirm", ({ db, params }) => confirm(db, find(db.items, params.id, "Item")));
/** A fetched bill and its task are one thing seen twice. */
function syncBill(db: Database, item: Row, changes: Row): void {
  for (const bill of db.bills.filter((b) => b.extracted_item_id === item.id)) Object.assign(bill, changes);
}
const paidFields = (done: boolean) => ({ bill_status: done ? "paid" : "new", paid_at: done ? nowIso() : null });

route("PATCH", "/api/items/:id/mark-done", ({ db, params }) => {
  const item = find(db.items, params.id, "Item");
  const result = resolve(item, true);
  syncBill(db, item, paidFields(true));
  return result;
});

route("PATCH", "/api/items/:id", ({ db, params, body }) => {
  const item = find(db.items, params.id, "Item");
  const { is_resolved, ...changes } = body;
  if (changes.duplicate_of === item.id) fail(400, "An item cannot reference itself as original");
  if (changes.duplicate_of) changes.is_duplicate = true;
  if (changes.is_duplicate === false) changes.duplicate_of = null;
  if (is_resolved !== undefined) {
    resolve(item, Boolean(is_resolved));
    syncBill(db, item, paidFields(Boolean(is_resolved)));
  }
  return update(item, changes);
});

route("DELETE", "/api/items/:id", ({ db, params }) => {
  const item = find(db.items, params.id, "Item");
  update(item, { deleted_at: nowIso() });
  syncBill(db, item, { deleted_at: nowIso() });
});

route("PATCH", "/api/items/:id/restore", ({ db, params }) => {
  const item = db.items.find((i) => i.id === params.id && i.deleted_at) ?? fail(404, "Item not found");
  syncBill(db, item, { deleted_at: null });
  return update(item, { deleted_at: null });
});

const dueAt = (reminder: Row) => Date.parse(reminder.snoozed_until ?? reminder.remind_at);

export function liveReminders(db: Database): Row[] {
  const items = new Map(visibleItems(db).map((i) => [i.id, i]));
  return db.reminders
    .filter((r) => items.has(r.extracted_item_id) && !items.get(r.extracted_item_id)!.is_resolved)
    .map((r) => ({ ...r, item_title: items.get(r.extracted_item_id)!.title }))
    .sort((a, b) => dueAt(a) - dueAt(b));
}

route("GET", "/api/reminders", ({ db, query }) => {
  let rows = liveReminders(db);
  if (query.get("unread_only") === "true") rows = rows.filter((r) => !r.sent && dueAt(r) <= Date.now());
  if (query.get("upcoming") === "true") rows = rows.filter((r) => !r.sent && dueAt(r) > Date.now());
  const page = paginate(rows, query);
  return { items: page.rows, page: page.page, limit: page.limit, total: page.total, last_synced_at: nowIso() };
});

route("PUT", "/api/reminders/:id/read", ({ db, params }) => {
  const reminder = find(db.reminders, params.id, "Reminder");
  Object.assign(reminder, { sent: true, sent_at: nowIso() });
  return reminder;
});

/** Turns reminders that have come due into in-app notifications. */
export function deliverDueReminders(db: Database): boolean {
  let changed = false;
  for (const live of liveReminders(db)) {
    if (live.sent || live.last_notified_at || dueAt(live) > Date.now()) continue;
    const reminder = db.reminders.find((r) => r.id === live.id)!;
    reminder.last_notified_at = nowIso();
    notify(db, "reminder", "Reminder", `${live.item_title} is due soon.`);
    changed = true;
  }
  const today = dateKey();
  for (const medication of db.medications) {
    const latest = db.fills.filter((f) => f.medication_id === medication.id).sort((a, b) => b.fill_date.localeCompare(a.fill_date))[0];
    if (!medication.is_active || !latest || latest.reminder_sent || latest.next_refill_date > addDays(today, 3)) continue;
    latest.reminder_sent = true;
    notify(db, "medication_refill", "Medicine refill due", `${medication.name} needs a refill by ${new Date(`${latest.next_refill_date}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}.`);
    changed = true;
  }
  return changed;
}

route("GET", "/api/notifications", ({ db, query }) => {
  const rows = [...db.notifications].sort((a, b) => Number(Boolean(a.read_at)) - Number(Boolean(b.read_at)) || b.created_at.localeCompare(a.created_at));
  const page = paginate(rows, query);
  return { items: page.rows, total: page.total, page: page.page, limit: page.limit, unread_count: rows.filter((n) => !n.read_at).length };
});
route("PATCH", "/api/notifications/read-all", ({ db }) => {
  const unread = db.notifications.filter((n) => !n.read_at);
  for (const row of unread) row.read_at = nowIso();
  return { updated: unread.length };
});
route("PATCH", "/api/notifications/:id/read", ({ db, params }) => {
  const row = find(db.notifications, params.id, "Notification");
  row.read_at = nowIso();
  return row;
});
