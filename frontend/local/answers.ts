/** Answers to everyday questions, worked out on the phone without any AI. */
import { getLang } from "@/lib/i18n";
import { meterStatus } from "@/lib/meter";
import { dateKey, daysUntil, type Database, type Row } from "./db";
import { visibleItems } from "./items";
import { medicationView } from "./medication";
import { liveAccounts, providerName } from "./utility";

export function answerHere(db: Database, question: string): string {
  const ur = getLang() === "ur";
  const q = question.toLowerCase();
  const asks = (...words: string[]) => words.some((w) => q.includes(w));
  const rs = (n: number) => `Rs ${Math.round(n).toLocaleString("en-PK")}`;
  const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const line = (i: Row) => `• ${i.title}${i.amount ? `, ${rs(i.amount)}` : ""}${i.due_date ? `, ${day(i.due_date)}` : ""}`;
  const open = visibleItems(db).filter((i) => !i.is_resolved).sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"));

  if (asks("medicine", "dawa", "دوا", "refill", "tablet")) {
    const meds = db.medications.filter((m) => m.is_active).map((m) => medicationView(db, m));
    if (!meds.length) return ur ? "ابھی کوئی دوا محفوظ نہیں۔" : "No medicines saved yet.";
    return meds.map((m) => `• ${m.name}${m.times.length ? ` (${m.times.join(", ")})` : ""}${m.next_refill_date ? `, ${ur ? "نیا پیک" : "buy again"} ${day(m.next_refill_date)}` : ""}`).join("\n");
  }
  if (asks("unit", "meter", "یونٹ", "میٹر", "200")) {
    const account = liveAccounts(db).find((a) => a.cycle);
    if (!account) return ur ? "پہلے بل والی میٹر ریڈنگ درج کریں۔" : "First enter the meter reading from your last bill.";
    const s = meterStatus(account.cycle, dateKey());
    return ur ? `${s.used} یونٹ استعمال ہوئے، 200 میں سے ${Math.max(0, s.left)} باقی۔` : `${s.used} units used, ${Math.max(0, s.left)} left of 200.`;
  }
  if (asks("fuel", "petrol", "پیٹرول", "diesel")) {
    const month = dateKey().slice(0, 7);
    const logs = db.fuelLogs.filter((l) => !l.deleted_at && l.log_date.startsWith(month));
    const total = logs.reduce((sum, l) => sum + l.amount_pkr, 0);
    return ur ? `اس مہینے پیٹرول پر ${rs(total)} خرچ ہوئے۔` : `Fuel this month: ${rs(total)}.`;
  }
  if (asks("late", "overdue", "تاخیر", "لیٹ")) {
    const late = open.filter((i) => i.due_date && daysUntil(i.due_date) < 0);
    return late.length ? late.map(line).join("\n") : ur ? "کوئی چیز لیٹ نہیں۔" : "Nothing is late.";
  }
  if (asks("week", "ہفتے", "today", "آج")) {
    const within = asks("today", "آج") ? 0 : 7;
    const soon = open.filter((i) => i.due_date && daysUntil(i.due_date) <= within);
    return soon.length ? soon.map(line).join("\n") : ur ? "کچھ واجب الادا نہیں۔" : "Nothing is due.";
  }
  if (asks("pay", "bill", "due", "first", "بل", "ادا", "پہلے", "total", "کتنا")) {
    if (!open.length) return ur ? "کچھ باقی نہیں۔" : "Nothing is waiting.";
    const total = open.reduce((sum, i) => sum + (i.amount ?? 0), 0);
    return `${open.slice(0, 5).map(line).join("\n")}\n${ur ? "کل" : "Total"}: ${rs(total)}`;
  }
  const found = liveAccounts(db).map((a) => `• ${a.nickname || providerName(a.provider_id)}: ${a.reference_number}`);
  if (asks("reference", "number", "نمبر") && found.length) return found.join("\n");
  return ur
    ? "میں بل، تاریخیں، دوائیں، میٹر یونٹ اور پیٹرول کے بارے میں بتا سکتا ہوں۔ مثلاً: اس ہفتے کیا دینا ہے؟"
    : "I can answer about bills, due dates, medicines, meter units and fuel. For example: what is due this week?";
}
