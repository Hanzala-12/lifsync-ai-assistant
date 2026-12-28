/** Dashboard, search, monthly report and the chat assistant. */
import { addDays, dateKey, monthLabel, nowIso, recentMonths, round2, sum, uid, USER_ID, type Database, type Row } from "./db";
import { fail, route } from "./router";
import { generate, getApiKey } from "./ai";
import { answerHere, sourceOf } from "./answers";
import { addReminder, liveReminders, newItem, visibleItems } from "./items";
import { medicationView } from "./medication";
import { liveAccounts, providerName } from "./utility";

const statusFor = (due: string | null) => (!due ? "upcoming" : due < dateKey() ? "overdue" : due <= addDays(dateKey(), 7) ? "due_soon" : "upcoming");

route("GET", "/api/dashboard/upcoming", ({ db }) => {
  const billItems = new Set(db.bills.map((b) => b.extracted_item_id));
  const accounts = new Map(liveAccounts(db).map((a) => [a.id, a]));
  const rows: Row[] = [
    ...visibleItems(db)
      // Fetched bills are listed once, as bills.
      .filter((i) => !i.is_resolved && !i.is_duplicate && !i.requires_confirmation && !billItems.has(i.id))
      .map((i) => ({ kind: "task", id: i.id, title: i.title, subtitle: i.entity_name ?? i.item_type, due_date: i.due_date, status: statusFor(i.due_date), amount_pkr: i.currency === "PKR" ? i.amount : null, path: i.document_id ? `/files/${i.document_id}` : "/tasks" })),
    ...db.bills
      .filter((b) => accounts.has(b.utility_account_id) && !b.deleted_at && b.bill_status !== "paid" && b.due_date)
      .map((b) => {
        const account = accounts.get(b.utility_account_id)!;
        return { kind: "bill", id: b.id, title: `${account.provider_id} bill due`, subtitle: account.nickname || account.provider_id, due_date: b.due_date, status: statusFor(b.due_date), amount_pkr: b.payable_amount, path: `/bills/${account.id}` };
      }),
    ...db.medications
      .filter((m) => m.is_active)
      .map((m) => medicationView(db, m))
      .filter((m) => m.next_refill_date)
      .map((m) => ({ kind: "medication", id: m.id, title: `Refill ${m.name}`, subtitle: m.dosage, due_date: m.next_refill_date, status: statusFor(m.next_refill_date), amount_pkr: m.cost_per_fill_pkr, path: "/medicines" })),
  ];
  const rank = ["overdue", "due_soon", "upcoming"];
  rows.sort((a, b) => rank.indexOf(a.status) - rank.indexOf(b.status) || (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"));
  const count = (status: string) => rows.filter((r) => r.status === status).length;
  return { items: rows, counts: { overdue: count("overdue"), due_soon: count("due_soon"), upcoming: count("upcoming") }, last_synced_at: nowIso() };
});

/** Words people use for the same thing, in English, Roman Urdu and Urdu. */
const SAME: string[][] = [
  ["electricity", "bijli", "light", "meter", "بجلی", "iesco", "lesco", "fesco", "gepco", "mepco", "pesco", "hesco", "sepco", "qesco", "tesco", "k-electric"],
  ["gas", "گیس", "sngpl", "ssgc"],
  ["internet", "phone", "ptcl", "wifi", "انٹرنیٹ"],
  ["water", "pani", "paani", "پانی", "wasa"],
  ["medicine", "dawai", "dawa", "دوا", "tablet", "refill"],
  ["fuel", "petrol", "پیٹرول", "diesel", "vehicle", "car", "bike", "gari", "گاڑی"],
  ["bill", "بل"],
];

function matcher(q: string) {
  const words = [q.toLowerCase()];
  for (const group of SAME) if (group.includes(q.toLowerCase())) words.push(...group);
  return (...values: unknown[]) => {
    const text = values.map((v) => String(v ?? "").toLowerCase()).join(" ");
    return words.some((word) => text.includes(word));
  };
}

route("GET", "/api/search", ({ db, query }) => {
  const q = (query.get("q") ?? "").trim();
  if (q.length < 2) fail(400, "Search query must be at least 2 characters.");
  const limit = Number(query.get("limit")) || 12;
  const has = matcher(q);
  const items = visibleItems(db).filter((i) => has(i.title, i.description, i.entity_name, i.item_type));
  const ids = new Set(items.map((i) => i.id));
  return {
    query: q,
    documents: db.documents
      .filter((d) => !d.deleted_at && !d.is_vaulted && has(d.title, d.raw_text))
      .slice(-limit).reverse()
      .map((d) => {
        const plain = d.raw_text.replace(/\n/g, " ");
        const start = Math.max(0, plain.toLowerCase().indexOf(q.toLowerCase()) - 60);
        return { id: d.id, title: d.title, source: d.source, created_at: d.created_at, snippet: plain.slice(start, start + 120) };
      }),
    items: items.slice(0, limit),
    reminders: liveReminders(db).filter((r) => ids.has(r.extracted_item_id)).slice(0, limit),
    utility_accounts: liveAccounts(db)
      .filter((a) => has(a.provider_id, a.category, a.reference_number, a.nickname, a.property_label, "bill") || (/^[\d\s-]+$/.test(q) && a.reference_number.includes(q.replace(/[\s-]/g, ""))))
      .slice(0, limit)
      .map((a) => ({ ...a, provider_name: providerName(a.provider_id) })),
    medications: db.medications.filter((m) => has(m.name, m.dosage, m.person, "medicine")).slice(0, limit).map((m) => ({ id: m.id, name: m.name, dosage: m.dosage })),
    vehicles: db.vehicles.filter((v) => has(v.name, v.license_plate, v.fuel_type, "vehicle")).slice(0, limit).map((v) => ({ id: v.id, name: v.name, license_plate: v.license_plate })),
  };
});

/** Totals are worked out on the phone; nothing is sent to the AI for this. */
function report(db: Database, month: number, year: number): Row {
  const key = `${year}-${String(month).padStart(2, "0")}`;
  const rows = visibleItems(db).filter((i) => i.amount != null && dateKey(new Date(i.created_at)).startsWith(key));
  const spending: Record<string, number> = {};
  const counts: Record<string, number> = {};
  const entities = new Map<string, { entity_name: string; total_amount: number; count: number }>();
  for (const item of rows) {
    spending[item.item_type] = round2((spending[item.item_type] ?? 0) + item.amount);
    counts[item.item_type] = (counts[item.item_type] ?? 0) + 1;
    const name = item.entity_name || "Unknown";
    const entry = entities.get(name) ?? { entity_name: name, total_amount: 0, count: 0 };
    entry.total_amount = round2(entry.total_amount + item.amount);
    entry.count += 1;
    entities.set(name, entry);
  }
  const total = round2(sum(rows.map((i) => i.amount)));
  const open = rows.filter((i) => !i.is_resolved).length;
  return {
    id: `${USER_ID}-${key}`, month, year, total_amount: total, generated_at: nowIso(),
    report_data: {
      count_by_type: counts, spending_by_type: spending,
      top_entities: [...entities.values()].sort((a, b) => b.total_amount - a.total_amount).slice(0, 5),
      overdue_count: rows.filter((i) => i.final_urgency === "overdue" && !i.is_resolved).length,
      resolved_count: rows.length - open, unresolved_count: open,
    },
    ai_summary: rows.length ? `${rows.length} amount(s) totalling Rs ${total.toLocaleString("en-PK")} this month; ${open} still open.` : "No amounts recorded this month.",
  };
}
route("GET", "/api/reports/latest", ({ db }) => report(db, new Date().getMonth() + 1, new Date().getFullYear()));
route("GET", "/api/reports", ({ db, query }) => report(db, Number(query.get("month")), Number(query.get("year"))));

route("POST", "/api/assistant/chat", async ({ db, body }) => {
  // Without a key the common questions are still answered, from what is saved here.
  // So are the suggested ones, which never leave the phone.
  if (!getApiKey() || body.here) return answerHere(db, String(body.message ?? ""));
  const summary = visibleItems(db)
    .filter((i) => !i.is_resolved)
    .slice(0, 100)
    .map(({ title, item_type, due_date, amount, entity_name, final_urgency }) => ({ title, item_type, due_date, amount, entity_name, final_urgency }));
  const history = ((body.conversation_history ?? []) as Row[]).slice(-20).map((m) => ({
    role: m.role === "assistant" ? ("model" as const) : ("user" as const),
    parts: [{ text: m.content }],
  }));
  const reply = await generate([...history, { role: "user", parts: [{ text: String(body.message ?? "") }] }], {
    endpoint: "assistant.chat",
    system: `You are LifeSync, a personal life admin assistant. Today is ${dateKey()}. Answer only from the user's open items below, briefly and specifically. If the answer is not there, say so. Never invent items or amounts.\n\n${JSON.stringify(summary)}`,
  });
  // The saved things the answer names, so they can be opened and checked.
  const named = (text: string | null) => Boolean(text && text.length > 2 && reply.toLowerCase().includes(text.toLowerCase()));
  const open = visibleItems(db).filter((i) => !i.is_resolved);
  return { reply, sources: open.filter((i) => named(i.title) || named(i.entity_name)).slice(0, 5).map((i) => sourceOf(db, i)) };
});

// Sample data, so someone new can look around.
const isDemo = (d: Row) => Boolean(d.demo) || d.title.startsWith("[Demo]");

/** A meter, a bike and a medicine, so every screen has something to show. */
function seedExtras(db: Database) {
  const now = nowIso();
  const base = { user_id: USER_ID, demo: true, created_at: now, updated_at: now };
  const months = recentMonths(12);
  const units = [131, 118, 142, 196, 268, 342, 318, 251, 204, 166, 159, 100];
  const account = {
    ...base, id: uid(), category: "Electricity", provider_id: "IESCO", reference_number: "01234567890123", nickname: "Home meter", property_label: null,
    consumer_name: null, budget_limit: null, split_count: 1, suffix: "U", last_checked_at: now,
    cycle: { start: 5000, start_date: addDays(dateKey(), -21), readings: [{ date: addDays(dateKey(), -1), value: 5128 }] },
    history: months.map((month, i) => ({ month, units: units[i], amount: units[i] * 42, paid: units[i] * 42 })),
  };
  db.accounts.push(account);
  const due = addDays(dateKey(), 5);
  const item = newItem({ document_id: null, title: "IESCO electricity bill", item_type: "bill", amount: 4200, entity_name: "IESCO", due_date: due });
  db.items.push(item);
  db.bills.push({
    ...base, id: uid(), utility_account_id: account.id, extracted_item_id: item.id, billing_month_key: months[11], billing_month: monthLabel(months[11]),
    due_date: due, issue_date: null, payable_amount: 4200, after_due_amount: 4380, late_until: null, after_late_amount: null,
    units_consumed: 100, bill_status: "new", paid_at: null, anomaly_explanation: null,
  });
  addReminder(db, item);
  const vehicle = { ...base, id: uid(), name: "Honda CD 70", fuel_type: "petrol", license_plate: null, monthly_budget_pkr: null, expected_mileage_kmpl: null, expected_distance_km: null, is_active: true };
  db.vehicles.push(vehicle);
  for (const [ago, litres, odometer] of [[16, 8, 12040], [3, 7.5, 12385]]) {
    db.fuelLogs.push({ ...base, id: uid(), vehicle_id: vehicle.id, log_date: addDays(dateKey(), -ago), litres, amount_pkr: Math.round(litres * 265), odometer_km: odometer, price_per_litre: 265, notes: null, deleted_at: null });
  }
  const medicine = { ...base, id: uid(), name: "Panadol", dosage: "500 mg", quantity_per_fill: 20, days_supply: 10, cost_per_fill_pkr: 200, pharmacy_name: null, notes: null, is_active: true };
  db.medications.push(medicine);
  db.fills.push({ ...base, id: uid(), medication_id: medicine.id, fill_date: addDays(dateKey(), -5), cost_pkr: 200, quantity: 20, days_supply: 10, next_refill_date: addDays(dateKey(), 2), pharmacy_name: null, notes: null, reminder_sent: false });
}

function demoStatus(db: Database) {
  const documents = db.documents.filter(isDemo).length;
  return { active: documents > 0, counts: { documents } };
}

route("GET", "/api/demo/status", ({ db }) => demoStatus(db));
route("POST", "/api/demo/seed", async ({ db }) => {
  if (db.documents.some(isDemo)) return { ...demoStatus(db), seeded: false };
  const samples: Array<[string, string, number | null, number, string]> = [
    ["Book follow-up with physician", "appointment", null, 10, "Chughtai Lab"],
    ["Netflix renews", "subscription", 1100, 14, "Netflix"],
  ];
  for (const [title, item_type, amount, days, entity_name] of samples) {
    const document = {
      id: uid(), user_id: USER_ID, demo: true, title, raw_text: `${title}. An example to show how LifeSync works.`, source: "manual", document_type: "general",
      ai_processed: true, is_vaulted: false, extraction_status: "success", original_filename: null, deleted_at: null, created_at: nowIso(), updated_at: nowIso(),
    };
    const item = newItem({ document_id: document.id, title, item_type, amount, entity_name, due_date: addDays(dateKey(), days) });
    db.documents.push(document);
    db.items.push(item);
    addReminder(db, item);
  }
  seedExtras(db);
  return { ...demoStatus(db), seeded: true };
});
route("DELETE", "/api/demo/clear", ({ db }) => {
  const ids = new Set(db.documents.filter(isDemo).map((d) => d.id));
  const items = new Set(db.items.filter((i) => ids.has(i.document_id)).map((i) => i.id));
  db.reminders = db.reminders.filter((r) => !items.has(r.extracted_item_id));
  db.items = db.items.filter((i) => !items.has(i.id));
  db.documents = db.documents.filter((d) => !ids.has(d.id));
  const accounts = new Set(db.accounts.filter((a) => a.demo).map((a) => a.id));
  const billItems = new Set(db.bills.filter((b) => accounts.has(b.utility_account_id)).map((b) => b.extracted_item_id));
  db.items = db.items.filter((i) => !billItems.has(i.id));
  db.reminders = db.reminders.filter((r) => !billItems.has(r.extracted_item_id));
  db.bills = db.bills.filter((b) => !accounts.has(b.utility_account_id));
  db.accounts = db.accounts.filter((a) => !a.demo);
  // Fill-ups and packs the person logged themselves stay, and so does what they belong to.
  db.fuelLogs = db.fuelLogs.filter((l) => !l.demo);
  db.vehicles = db.vehicles.filter((v) => !v.demo || db.fuelLogs.some((l) => l.vehicle_id === v.id));
  db.fills = db.fills.filter((f) => !f.demo);
  db.medications = db.medications.filter((m) => !m.demo || db.fills.some((f) => f.medication_id === m.id));
  for (const kept of [...db.vehicles, ...db.medications]) delete kept.demo;
  return { ...demoStatus(db), deleted: { documents: ids.size, items: items.size } };
});

route("GET", "/api/usage/tokens", ({ db }) => {
  const months: Record<string, { month: string; tokens: number; requests: number }> = {};
  for (const row of db.usage) {
    const month = row.at.slice(0, 7);
    months[month] ??= { month, tokens: 0, requests: 0 };
    months[month].tokens += row.tokens;
    months[month].requests += 1;
  }
  return {
    current_month_tokens: months[dateKey().slice(0, 7)]?.tokens ?? 0,
    current_month_cost_pkr_estimate: 0,
    total_tokens_all_time: sum(db.usage.map((r) => r.tokens)),
    monthly_breakdown: Object.values(months),
  };
});
