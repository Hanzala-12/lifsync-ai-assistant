/** Dashboard, search, monthly report and the chat assistant. */
import { addDays, dateKey, nowIso, round2, sum, uid, USER_ID, type Database, type Row } from "./db";
import { fail, route } from "./router";
import { generate } from "./ai";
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
      .map((i) => ({ kind: "task", id: i.id, title: i.title, subtitle: i.entity_name ?? i.item_type, due_date: i.due_date, status: statusFor(i.due_date), amount_pkr: i.currency === "PKR" ? i.amount : null, path: `/documents/${i.document_id}` })),
    ...db.bills
      .filter((b) => accounts.has(b.utility_account_id) && b.bill_status !== "paid" && b.due_date)
      .map((b) => {
        const account = accounts.get(b.utility_account_id)!;
        return { kind: "bill", id: b.id, title: `${account.provider_id} bill due`, subtitle: account.nickname || account.provider_id, due_date: b.due_date, status: statusFor(b.due_date), amount_pkr: b.payable_amount, path: "/utility" };
      }),
    ...db.medications
      .filter((m) => m.is_active)
      .map((m) => medicationView(db, m))
      .filter((m) => m.next_refill_date)
      .map((m) => ({ kind: "medication", id: m.id, title: `Refill ${m.name}`, subtitle: m.dosage, due_date: m.next_refill_date, status: statusFor(m.next_refill_date), amount_pkr: m.cost_per_fill_pkr, path: "/medications" })),
  ];
  const rank = ["overdue", "due_soon", "upcoming"];
  rows.sort((a, b) => rank.indexOf(a.status) - rank.indexOf(b.status) || (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"));
  const count = (status: string) => rows.filter((r) => r.status === status).length;
  return { items: rows, counts: { overdue: count("overdue"), due_soon: count("due_soon"), upcoming: count("upcoming") }, last_synced_at: nowIso() };
});

route("GET", "/api/search", ({ db, query }) => {
  const q = (query.get("q") ?? "").trim();
  if (q.length < 2) fail(400, "Search query must be at least 2 characters.");
  const limit = Number(query.get("limit")) || 12;
  const has = (...values: unknown[]) => values.some((v) => String(v ?? "").toLowerCase().includes(q.toLowerCase()));
  const items = visibleItems(db).filter((i) => has(i.title, i.description, i.entity_name));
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
      .filter((a) => has(a.provider_id, a.reference_number, a.nickname, a.property_label))
      .slice(0, limit)
      .map((a) => ({ ...a, provider_name: providerName(a.provider_id) })),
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
    ai_summary: rows.length ? `${rows.length} amount(s) totalling PKR ${total.toLocaleString("en-PK")} this month; ${open} still open.` : "No amounts recorded this month.",
  };
}
route("GET", "/api/reports/latest", ({ db }) => report(db, new Date().getMonth() + 1, new Date().getFullYear()));
route("GET", "/api/reports", ({ db, query }) => report(db, Number(query.get("month")), Number(query.get("year"))));

route("POST", "/api/assistant/chat", async ({ db, body }) => {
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
  return { reply };
});

// Sample data, so someone new can look around.
const DEMO = "[Demo]";
const isDemo = (d: Row) => d.title.startsWith(DEMO);

function demoStatus(db: Database) {
  const documents = db.documents.filter(isDemo).length;
  return { active: documents > 0, counts: { documents } };
}

route("GET", "/api/demo/status", ({ db }) => demoStatus(db));
route("POST", "/api/demo/seed", async ({ db }) => {
  if (db.documents.some(isDemo)) return { ...demoStatus(db), seeded: false };
  const samples: Array<[string, string, number | null, number, string]> = [
    ["Pay IESCO electricity bill", "bill", 8450, 5, "IESCO"],
    ["Book follow-up with physician", "appointment", null, 10, "Chughtai Lab"],
    ["Review Netflix plan and renew", "subscription", 1100, 14, "Netflix"],
  ];
  for (const [title, item_type, amount, days, entity_name] of samples) {
    const document = {
      id: uid(), user_id: USER_ID, title: `${DEMO} ${entity_name}`, raw_text: `${title}. Sample data.`, source: "manual", document_type: "general",
      ai_processed: true, is_vaulted: false, extraction_status: "success", original_filename: null, deleted_at: null, created_at: nowIso(), updated_at: nowIso(),
    };
    const item = newItem({ document_id: document.id, title, item_type, amount, entity_name, due_date: addDays(dateKey(), days) });
    db.documents.push(document);
    db.items.push(item);
    addReminder(db, item);
  }
  return { ...demoStatus(db), seeded: true };
});
route("DELETE", "/api/demo/clear", ({ db }) => {
  const ids = new Set(db.documents.filter(isDemo).map((d) => d.id));
  const items = new Set(db.items.filter((i) => ids.has(i.document_id)).map((i) => i.id));
  db.reminders = db.reminders.filter((r) => !items.has(r.extracted_item_id));
  db.items = db.items.filter((i) => !items.has(i.id));
  db.documents = db.documents.filter((d) => !ids.has(d.id));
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
