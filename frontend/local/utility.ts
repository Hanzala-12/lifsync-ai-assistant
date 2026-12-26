/** Utility accounts and bills. */
import { addDays, dateKey, daysUntil, nowIso, recentMonths, round2, sum, uid, USER_ID, type Database, type Row } from "./db";
import { fail, find, paginate, route } from "./router";
import { fetchBill, officialBillUrl, type Bill } from "./billProviders";
import { canReadWebsites, WEB_ONLY_MESSAGE } from "./http";
import { addReminder, newItem, notify } from "./items";
import { textPdf } from "./pdf";

const CATEGORIES: Array<[string, string, string, Array<[string, string, string]>]> = [
  ["Electricity", "Electricity", "zap", [["LESCO", "LESCO", "Lahore"], ["IESCO", "IESCO", "Islamabad"], ["FESCO", "FESCO", "Faisalabad"], ["GEPCO", "GEPCO", "Gujranwala"], ["MEPCO", "MEPCO", "Multan"], ["HESCO", "HESCO", "Hyderabad"], ["PESCO", "PESCO", "Peshawar"], ["QESCO", "QESCO", "Quetta"], ["SEPCO", "SEPCO", "Sukkur"], ["TESCO", "TESCO", "Tribal Areas"]]],
  ["Gas", "Gas", "flame", [["SNGPL", "SNGPL", "North Pakistan"], ["SSGC", "SSGC", "South Pakistan"]]],
  ["Internet", "Internet & Telecom", "wifi", [["PTCL_BB", "PTCL Broadband", "Nationwide"], ["PTCL_LANDLINE", "PTCL Landline", "Nationwide"], ["STORMFIBER", "StormFiber", "Karachi/Lahore"], ["NAYATEL", "Nayatel", "Islamabad"]]],
  ["Water", "Water", "droplets", [["WASA_LHR", "WASA Lahore", "Lahore"], ["KWSB", "KW&SB", "Karachi"]]],
];

export const TAXONOMY = Object.fromEntries(
  CATEGORIES.map(([key, label, icon, providers]) => [key, { label, icon, providers: providers.map(([id, name, region]) => ({ id, name, region })) }])
);
const PROVIDERS = new Map(CATEGORIES.flatMap(([category, , , list]) => list.map(([id, name, region]) => [id, { id, name, region, category }])));

export const providerName = (id: string) => PROVIDERS.get(id)?.name ?? id;

export const liveAccounts = (db: Database) => db.accounts.filter((a) => !a.deleted_at);

const billsOf = (db: Database, accountId: string) =>
  db.bills.filter((b) => b.utility_account_id === accountId).sort((a, b) => b.billing_month_key.localeCompare(a.billing_month_key) || b.fetched_at.localeCompare(a.fetched_at));

function billView(account: Row, bill: Row, isNew = false): Row {
  return {
    ...bill,
    bill_source_url: officialBillUrl(account.provider_id, account.reference_number),
    new_bill: isNew,
    split_share: bill.payable_amount != null && account.split_count > 1 ? round2(bill.payable_amount / account.split_count) : null,
    anomaly_detected: Boolean(bill.anomaly_explanation),
  };
}

function accountView(db: Database, account: Row): Row {
  const latest = billsOf(db, account.id)[0];
  const provider = PROVIDERS.get(account.provider_id);
  return {
    ...account,
    provider_name: provider?.name ?? account.provider_id,
    provider_region: provider?.region ?? "Unknown",
    latest_bill: latest ? billView(account, latest, Date.now() - Date.parse(latest.created_at) < 86_400_000) : null,
  };
}

function anomaly(db: Database, account: Row, month: string, amount: number | null): string | null {
  const history = billsOf(db, account.id).filter((b) => b.billing_month_key < month && b.payable_amount != null).slice(0, 3);
  if (amount == null || history.length < 2) return null;
  const average = sum(history.map((b) => b.payable_amount)) / history.length;
  return amount > average * 1.25 ? `This bill is well above your recent average of PKR ${Math.round(average).toLocaleString("en-PK")}.` : null;
}

/** Saves a fetched bill; one per account per month. */
export function saveBill(db: Database, account: Row, bill: Bill): { bill: Row; isNew: boolean } {
  const existing = db.bills.find((b) => b.utility_account_id === account.id && b.billing_month_key === bill.billing_month_key);
  if (existing) {
    for (const [key, value] of Object.entries(bill)) if (value != null) existing[key] = value;
    existing.fetched_at = nowIso();
    return { bill: existing, isNew: false };
  }

  const amountText = bill.payable_amount != null ? `PKR ${bill.payable_amount.toLocaleString("en-PK")}` : "amount in app";
  const document = {
    id: uid(), user_id: USER_ID, title: `${account.provider_id} Utility Bill`, source: "manual", document_type: "utility_bill",
    raw_text: `Provider: ${account.provider_id}\nReference: ${account.reference_number}\nBilling Month: ${bill.billing_month}\nPayable: ${bill.payable_amount}\nDue Date: ${bill.due_date}`,
    ai_processed: true, is_vaulted: false, extraction_status: "success", original_filename: null, deleted_at: null, created_at: nowIso(), updated_at: nowIso(),
  };
  const item = newItem({
    document_id: document.id, item_type: "bill", title: `${account.provider_id} ${account.category} Bill - ${bill.billing_month}`,
    description: `Ref: ${account.reference_number}`, due_date: bill.due_date, amount: bill.payable_amount, entity_name: account.provider_id,
    context_priority: "high", priority_reason: "Utility bill tracking",
  });
  const row: Row = {
    ...bill, id: uid(), user_id: USER_ID, utility_account_id: account.id, extracted_item_id: item.id, bill_status: "new",
    anomaly_explanation: anomaly(db, account, bill.billing_month_key, bill.payable_amount),
    paid_at: null, paid_amount_pkr: null, fetched_at: nowIso(), created_at: nowIso(),
  };
  db.documents.push(document);
  db.items.push(item);
  db.bills.push(row);
  addReminder(db, item);
  notify(db, "utility_new_bill", "New utility bill arrived", `${account.provider_id} ${bill.billing_month} bill is available (${amountText}). Due: ${bill.due_date ?? "no due date"}.`);
  if (account.budget_limit && (bill.payable_amount ?? 0) > account.budget_limit) {
    notify(db, "budget_alert", "Budget alert", `${account.provider_id} bill (${amountText}) is over your limit of PKR ${account.budget_limit.toLocaleString("en-PK")}.`);
  }
  return { bill: row, isNew: true };
}

export async function refreshAccount(db: Database, account: Row) {
  const result = await fetchBill(account.provider_id, account.reference_number);
  account.last_checked_at = nowIso();
  return "bill" in result ? { ...saveBill(db, account, result.bill), error: null } : { bill: null, isNew: false, error: result.error };
}

function checkSettings(body: Row) {
  if (body.budget_limit != null && !(body.budget_limit >= 0 && body.budget_limit < 1e8)) fail(422, "Enter a smaller budget");
  if (body.split_count != null && !(body.split_count >= 1 && body.split_count <= 20)) fail(422, "Split must be between 1 and 20");
}

route("GET", "/api/utility/taxonomy", () => ({ taxonomy: TAXONOMY, provider_ids: [...PROVIDERS.keys()] }));

route("GET", "/api/utility/accounts", ({ db, query }) => {
  const rows = liveAccounts(db).sort((a, b) => a.category.localeCompare(b.category) || b.created_at.localeCompare(a.created_at));
  const page = paginate(rows, query);
  return { items: page.rows.map((a) => accountView(db, a)), page: page.page, limit: page.limit, total: page.total, last_synced_at: nowIso() };
});

route("POST", "/api/utility/accounts", async ({ db, body }) => {
  const provider = PROVIDERS.get(String(body.provider_id ?? "").toUpperCase());
  const reference = String(body.reference_number ?? "").trim();
  if (!provider) fail(400, "Unknown provider");
  if (provider.category !== body.category) fail(400, `${provider.id} belongs to '${provider.category}'.`);
  if (!reference) fail(422, "Enter the reference number");
  checkSettings(body);
  let account = db.accounts.find((a) => a.provider_id === provider.id && a.reference_number === reference);
  if (account && !account.deleted_at) fail(409, `You already track ${provider.id} reference '${reference}'.`);
  if (!account) {
    account = { id: uid(), user_id: USER_ID, created_at: nowIso(), last_checked_at: null };
    db.accounts.push(account);
  }
  Object.assign(account, {
    category: provider.category, provider_id: provider.id, reference_number: reference,
    nickname: body.nickname ?? null, property_label: body.property_label ?? null,
    billing_cycle: body.billing_cycle || (provider.id === "IESCO" ? "bimonthly" : "monthly"),
    budget_limit: body.budget_limit ?? null, split_count: body.split_count ?? 1, is_active: true, deleted_at: null,
  });
  if (!canReadWebsites()) return { status: "saved", message: `Account saved. ${WEB_ONLY_MESSAGE}` };
  const outcome = await refreshAccount(db, account);
  if (outcome.error) return { status: "saved", message: outcome.error === "No bill found" ? "Account saved. No bill was found for this reference yet." : "Account saved. The provider website did not respond; try again later." };
  return accountView(db, account);
});

route("PATCH", "/api/utility/accounts/:id", ({ db, params, body }) => {
  checkSettings(body);
  const account = find(db.accounts, params.id, "Account");
  Object.assign(account, body);
  account.split_count ||= 1;
  return accountView(db, account);
});
route("DELETE", "/api/utility/accounts/:id", ({ db, params }) => {
  Object.assign(find(db.accounts, params.id, "Account"), { deleted_at: nowIso(), is_active: false });
});
route("PATCH", "/api/utility/accounts/:id/restore", ({ db, params }) => {
  const account = db.accounts.find((a) => a.id === params.id && a.deleted_at) ?? fail(404, "Account not found.");
  Object.assign(account, { deleted_at: null, is_active: true });
  return accountView(db, account);
});

route("POST", "/api/utility/accounts/:id/fetch", async ({ db, params }) => {
  const account = find(db.accounts, params.id, "Account");
  if (!canReadWebsites()) fail(503, WEB_ONLY_MESSAGE);
  const outcome = await refreshAccount(db, account);
  if (outcome.error === "No bill found") fail(400, `No current bill was found for reference '${account.reference_number}' on ${account.provider_id}. Check the number, or try again later.`);
  if (outcome.error) fail(503, `${account.provider_id} website is currently unavailable. Try again later.`);
  return { success: true, new_bill: outcome.isNew, bill: billView(account, outcome.bill!, outcome.isNew), error: null };
});

function billAndAccount(db: Database, id: string): [Row, Row] {
  const bill = find(db.bills, id, "Bill");
  return [bill, find(db.accounts, bill.utility_account_id, "Account")];
}

route("PATCH", "/api/utility/bills/:id/mark-paid", ({ db, params, body }) => {
  const [bill, account] = billAndAccount(db, params.id);
  Object.assign(bill, { bill_status: "paid", paid_at: body.paid_at ?? nowIso(), paid_amount_pkr: body.paid_amount_pkr ?? bill.payable_amount });
  const item = db.items.find((i) => i.id === bill.extracted_item_id);
  if (item) Object.assign(item, { is_resolved: true, resolved_at: bill.paid_at, completed_at: bill.paid_at });
  return { success: true, bill: billView(account, bill) };
});

route("GET", "/api/utility/bills/:id/snapshot-pdf", ({ db, params }) => {
  const [bill, account] = billAndAccount(db, params.id);
  const money = (value: number | null) => (value == null ? "-" : `PKR ${value.toLocaleString("en-PK")}`);
  return textPdf(`${providerName(account.provider_id)} bill - ${bill.billing_month}`, [
    `Reference: ${account.reference_number}`,
    `Customer: ${bill.customer_name ?? "-"}`,
    `Issue date: ${bill.issue_date ?? "-"}`,
    `Due date: ${bill.due_date ?? "-"}`,
    `Payable within due date: ${money(bill.payable_amount)}`,
    `Payable after due date: ${money(bill.after_due_amount)}`,
    `Units consumed: ${bill.units_consumed ?? "-"}`,
    `Status: ${bill.bill_status}`,
    "",
    `Saved by LifeSync on ${dateKey()}. This is a summary, not the official bill.`,
  ]);
});

route("GET", "/api/utility/analytics", ({ db }) => {
  const accounts = new Map(liveAccounts(db).map((a) => [a.id, a]));
  const bills = db.bills.filter((b) => accounts.has(b.utility_account_id));
  const months = recentMonths(6);
  const total = (rows: Row[]) => round2(sum(rows.map((b) => b.payable_amount ?? 0)));
  const unpaid = bills.filter((b) => b.bill_status !== "paid");
  const upcoming = unpaid
    .filter((b) => b.due_date && b.due_date >= dateKey() && b.due_date <= addDays(dateKey(), 7))
    .sort((a, b) => a.due_date.localeCompare(b.due_date));
  return {
    total_this_month: total(bills.filter((b) => b.billing_month_key === months[5])),
    total_last_month: total(bills.filter((b) => b.billing_month_key === months[4])),
    by_category: Object.fromEntries(CATEGORIES.map(([key]) => [key, total(bills.filter((b) => accounts.get(b.utility_account_id)!.category === key))])),
    monthly_trend: months.map((month) => ({ month, total: total(bills.filter((b) => b.billing_month_key === month)) })),
    upcoming_due: upcoming.map((b) => ({ provider: accounts.get(b.utility_account_id)!.provider_id, amount: b.payable_amount ?? 0, due_date: b.due_date, days_left: daysUntil(b.due_date) })),
    clustered_due_dates: [],
    bills_overdue: unpaid.filter((b) => b.due_date && b.due_date < dateKey()).length,
    bills_unpaid: unpaid.length,
    accounts_count: accounts.size,
    recent_anomalies: bills
      .filter((b) => b.anomaly_explanation && b.billing_month_key >= months[4])
      .map((b) => {
        const account = accounts.get(b.utility_account_id)!;
        return { provider: account.provider_id, category: account.category, property_label: account.property_label, explanation: b.anomaly_explanation, billing_month_key: b.billing_month_key };
      }),
  };
});
