/** Answers to everyday questions, worked out on the phone without any AI. */
import { getLang } from "@/lib/i18n";
import { meterStatus } from "@/lib/meter";
import { dateKey, daysUntil, type Database, type Row } from "./db";
import { visibleItems } from "./items";
import { medicationView } from "./medication";
import { liveAccounts, providerName } from "./utility";

/** A saved thing an answer came from, and where to open it. */
export type Source = { title: string; path: string; kind: "bill" | "medication" | "task" };
export type Answer = { reply: string; sources: Source[] };

/** Where a task or bill is shown in the app. */
export function sourceOf(db: Database, item: Row): Source {
  const bill = db.bills.find((b) => b.extracted_item_id === item.id && !b.deleted_at);
  if (bill) return { title: item.title, path: `/bills/${bill.utility_account_id}`, kind: "bill" };
  return { title: item.title, path: item.document_id ? `/files/${item.document_id}` : "/tasks", kind: "task" };
}

const say = (reply: string, sources: Source[] = []): Answer => ({ reply, sources: sources.slice(0, 5) });

export function answerHere(db: Database, question: string): Answer {
  const ur = getLang() === "ur";
  const q = question.toLowerCase();
  const asks = (...words: string[]) => words.some((w) => q.includes(w));
  const rs = (n: number) => `Rs ${Math.round(n).toLocaleString("en-PK")}`;
  const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const line = (i: Row) => `• ${i.title}${i.amount ? `, ${rs(i.amount)}` : ""}${i.due_date ? `, ${day(i.due_date)}` : ""}`;
  const open = visibleItems(db).filter((i) => !i.is_resolved).sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"));

  if (asks("medicine", "dawa", "دوا", "refill", "tablet")) {
    const meds = db.medications.filter((m) => m.is_active).map((m) => medicationView(db, m));
    if (!meds.length) return say(ur ? "ابھی کوئی دوا محفوظ نہیں۔" : "No medicines saved yet.");
    return say(meds.map((m) => `• ${m.name}${m.times.length ? ` (${m.times.join(", ")})` : ""}${m.next_refill_date ? `, ${ur ? "نیا پیک" : "buy again"} ${day(m.next_refill_date)}` : ""}`).join("\n"), meds.map((m) => ({ title: m.name, path: "/medicines", kind: "medication" })));
  }
  if (asks("unit", "meter", "یونٹ", "میٹر", "200")) {
    const account = liveAccounts(db).find((a) => a.cycle);
    if (!account) return say(ur ? "پہلے بل والی میٹر ریڈنگ درج کریں۔" : "First enter the meter reading from your last bill.");
    const s = meterStatus(account.cycle, dateKey());
    const from: Source[] = [{ title: account.nickname || providerName(account.provider_id), path: `/bills/${account.id}`, kind: "bill" }];
    if (s.stale || !s.last) return say(ur ? "اس مہینے کی کوئی ریڈنگ نہیں۔ میٹر دیکھ کر لکھیں۔" : "There is no reading for this month yet. Read your meter and add it.", from);
    return say(ur ? `${s.used} یونٹ استعمال ہوئے، 200 میں سے ${Math.max(0, s.left)} باقی۔` : `${s.used} units used, ${Math.max(0, s.left)} left of 200. Last read ${day(s.last.date)}.`, from);
  }
  if (asks("fuel", "petrol", "پیٹرول", "diesel")) {
    const month = dateKey().slice(0, 7);
    const logs = db.fuelLogs.filter((l) => !l.deleted_at && l.log_date.startsWith(month));
    const total = logs.reduce((sum, l) => sum + l.amount_pkr, 0);
    const cars = db.vehicles.filter((v) => logs.some((l) => l.vehicle_id === v.id));
    return say(ur ? `اس مہینے پیٹرول پر ${rs(total)} خرچ ہوئے۔` : `Fuel this month: ${rs(total)}.`, cars.map((v) => ({ title: v.name, path: "/vehicles", kind: "task" })));
  }
  if (asks("late", "overdue", "تاخیر", "لیٹ")) {
    const late = open.filter((i) => i.due_date && daysUntil(i.due_date) < 0);
    return late.length ? say(late.map(line).join("\n"), late.map((i) => sourceOf(db, i))) : say(ur ? "کوئی چیز لیٹ نہیں۔" : "Nothing is late.");
  }
  if (asks("week", "ہفتے", "today", "آج")) {
    const within = asks("today", "آج") ? 0 : 7;
    const soon = open.filter((i) => i.due_date && daysUntil(i.due_date) <= within);
    return soon.length ? say(soon.map(line).join("\n"), soon.map((i) => sourceOf(db, i))) : say(ur ? "کچھ واجب الادا نہیں۔" : "Nothing is due.");
  }
  const mine = liveAccounts(db);
  const found = mine.map((a) => `• ${a.nickname || providerName(a.provider_id)}: ${a.reference_number}`);
  if (asks("reference", "number", "ریفرنس", "نمبر") && found.length) return say(found.join("\n"), mine.map((a) => ({ title: a.nickname || providerName(a.provider_id), path: `/bills/${a.id}`, kind: "bill" })));
  if (asks("pay", "bill", "due", "first", "بل", "ادا", "پہلے", "total", "کتنا")) {
    // Only things that cost money.
    const due = open.filter((i) => i.amount);
    if (!due.length) return say(ur ? "کچھ باقی نہیں۔" : "Nothing is waiting.");
    const total = due.reduce((sum, i) => sum + (i.amount ?? 0), 0);
    return say(`${due.slice(0, 5).map(line).join("\n")}\n${ur ? "کل" : "Total"}: ${rs(total)}`, due.map((i) => sourceOf(db, i)));
  }
  return say(ur
    ? "میں بل، تاریخیں، دوائیں، میٹر یونٹ اور پیٹرول کے بارے میں بتا سکتا ہوں۔ مثلاً: اس ہفتے کیا دینا ہے؟"
    : "I can answer about bills, due dates, medicines, meter units and fuel. For example: what is due this week?");
}
