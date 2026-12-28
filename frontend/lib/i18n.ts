/** English is the source text; Urdu is looked up from it, and anything missing stays English. */
const URDU: Record<string, string> = {
  Home: "ہوم", Bills: "بل", Tasks: "کام", More: "مزید", Settings: "سیٹنگز",
  "Add a bill": "بل شامل کریں", "No bill yet": "ابھی کوئی بل نہیں", Paid: "ادا شدہ", Unpaid: "ادا نہیں ہوا",
  "Mark as paid": "ادا شدہ کریں", Pay: "ادائیگی کریں", "Get bill": "بل منگوائیں", "Get latest bill": "نیا بل منگوائیں",
  "Add this bill": "یہ بل شامل کریں", "What you pay": "آپ کو کتنا دینا ہے", "If you pay today": "اگر آج ادا کریں",
  "Send to family": "گھر والوں کو بھیجیں", "Open official website": "سرکاری ویب سائٹ کھولیں", "Remove this bill": "یہ بل ہٹائیں",
  "To pay in the next 30 days": "اگلے 30 دن میں دینا ہے", "Nothing due": "کچھ واجب الادا نہیں", Late: "تاخیر", "This week": "اس ہفتے", Later: "بعد میں",
  "Take a photo": "تصویر لیں", "Ask about your home…": "اپنے گھر کے بارے میں پوچھیں…", Meter: "میٹر", Medicines: "دوائیں", Fuel: "پیٹرول", Documents: "کاغذات", Spending: "خرچہ", Vault: "تجوری", Ask: "پوچھیں", "Pay bills": "بل ادا کریں", "Scan a bill": "بل اسکین کریں", "200-unit check": "200 یونٹ کی جانچ", "Reading on your last bill": "پچھلے بل کی میٹر ریڈنگ",
  "Meter reading today": "آج کی میٹر ریڈنگ", "Save a copy of your data": "اپنے ڈیٹا کی کاپی محفوظ کریں",
  "Save backup": "بیک اپ محفوظ کریں", "Restore backup": "بیک اپ واپس لائیں", Language: "زبان",
};

export type Lang = "en" | "ur";
export const getLang = (): Lang => (localStorage.getItem("lifesync_lang") === "ur" ? "ur" : "en");
export const setLang = (lang: Lang) => localStorage.setItem("lifesync_lang", lang);
export const t = (text: string) => (getLang() === "ur" ? URDU[text] ?? text : text);
