/** Reads bills from the providers' public "view your bill" pages. */
import { fetchPage, pageText, parseHtml, squash } from "./http";

export type Bill = {
  billing_month: string;
  billing_month_key: string;
  due_date: string | null;
  issue_date: string | null;
  payable_amount: number | null;
  after_due_amount: number | null;
  units_consumed: number | null;
  customer_name: string | null;
};
export type BillResult = { bill: Bill } | { error: "No bill found" | "Provider unavailable" };

const DISCOS = ["IESCO", "LESCO", "FESCO", "GEPCO", "MEPCO", "PESCO", "HESCO", "SEPCO", "QESCO", "TESCO"];

const PAGES: Record<string, string> = {
  SNGPL: "https://www.sngpl.com.pk/customerBillView.php",
  SSGC: "https://www.ssgc.com.pk/consumers/online-bill/",
  STORMFIBER: "https://my.stormfiber.com/bill-inquiry",
  NAYATEL: "https://billing.nayatel.com/view-bill",
  WASA_LHR: "https://wasalhr.punjab.gov.pk/bill",
  KWSB: "https://www.kwsb.gos.pk/online-bill",
  PTCL_BB: "https://dbill.ptcl.net.pk/PTCLSearchInvoiceEVO.aspx?linkId=5016",
  PTCL_LANDLINE: "https://dbill.ptcl.net.pk/PTCLSearchInvoiceEVO.aspx?linkId=5016",
};

/** A link the person can open to see the official bill themselves. */
export function officialBillUrl(provider: string, reference: string): string | null {
  if (DISCOS.includes(provider)) {
    const digits = reference.replace(/\D/g, "");
    return digits.length >= 8 ? `https://bill.pitc.com.pk/${provider.toLowerCase()}bill/general?refno=${digits}` : null;
  }
  return PAGES[provider] ?? null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const iso = (y: number, m: number, d: number) =>
  m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y < 100 ? 2000 + y : y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null;

export function parseDate(raw: string | null | undefined): string | null {
  const value = squash(raw);
  let m = /(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /(\d{1,2})[\s-]+([A-Za-z]{3,9})[\s,-]+(\d{2,4})/.exec(value);
  if (m) return iso(+m[3], MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, +m[1]);
  m = /(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/.exec(value);
  return m ? iso(+m[3], +m[2], +m[1]) : null;
}

export function parseAmount(raw: string | null | undefined, last = false): number | null {
  const tokens = (raw ?? "").match(/\d[\d,]*(?:\.\d{1,2})?/g);
  if (!tokens) return null;
  return Number((last ? tokens[tokens.length - 1] : tokens[0]).replace(/,/g, ""));
}

function monthOf(raw: string | null, due: string | null): { billing_month: string; billing_month_key: string } {
  const m = /^([A-Za-z]{3,9})[\s-]+(\d{2,4})$/.exec(squash(raw));
  const index = m ? MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) : -1;
  const date = index >= 0 ? new Date(+m![2] < 100 ? 2000 + +m![2] : +m![2], index, 15) : due ? new Date(`${due}T12:00:00`) : new Date();
  return {
    billing_month: date.toLocaleDateString("en-GB", { month: "long", year: "numeric" }),
    billing_month_key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`,
  };
}

const NO_BILL = [
  "no bill found", "incorrect reference", "record not found", "reference number not found", "reference no not found",
  "consumer not found", "no record found", "no data found", "no records found", "bill not found",
  "ref/app no is invalid", "does not belongs to", "bill not available for this month", "not a valid mdn", "not a valid esn",
];

/** Label/value pairs from the bill's tables (same row, or a header row above a value row). */
function tablePairs(html: string): Array<[string, string]> {
  const document = parseHtml(html);
  const pairs: Array<[string, string]> = [];
  const cellsOf = (row: Element) => Array.from(row.children).filter((c) => c.tagName === "TD").map((c) => squash(c.textContent));
  const add = (label: string, value: string) => {
    const key = squash(label.replace(/[^A-Za-z0-9 ]/g, " ")).toUpperCase();
    if (key.length <= 96 && /[A-Z]{3}/.test(key) && value && (/\d/.test(value) || key.includes("NAME"))) pairs.push([key, value]);
  };
  const rows = Array.from(document.querySelectorAll("tr"));
  for (const row of rows) {
    const cells = cellsOf(row);
    for (let i = 0; i + 1 < cells.length; i += 2) add(cells[i], cells[i + 1]);
  }
  for (const row of rows) {
    const next = row.nextElementSibling;
    if (!next) continue;
    const labels = cellsOf(row);
    const values = cellsOf(next);
    if (labels.length && labels.length === values.length) labels.forEach((label, i) => add(label, values[i]));
  }
  return pairs;
}

export function parseBill(html: string, reference: string): BillResult {
  const text = pageText(html);
  const lowered = text.toLowerCase();
  if (NO_BILL.some((token) => lowered.includes(token))) return { error: "No bill found" };

  const pairs = tablePairs(html);
  const value = (...labels: string[]) => pairs.find(([label]) => labels.includes(label))?.[1] ?? null;
  const inText = (pattern: RegExp) => pattern.exec(text)?.[1] ?? null;

  const returned = value("REFERENCE NO")?.replace(/\D/g, "");
  if (returned && !returned.includes(reference.replace(/\D/g, ""))) return { error: "No bill found" };

  const DATE = "([0-9]{1,2}[/ -](?:[0-9]{1,2}|[A-Za-z]{3,9})[/ -][0-9]{2,4}|[0-9]{4}-[0-9]{2}-[0-9]{2})";
  const AMOUNT = "[:\\s-]*(?:Rs\\.?\\s*)?([0-9][0-9,]*(?:\\.[0-9]{1,2})?)";
  const due = parseDate(value("DUE DATE") ?? inText(new RegExp(`(?:due date|pay by)[:\\s-]*${DATE}`, "i")));
  const payable =
    parseAmount(value("PAYABLE WITHIN DUE DATE", "PAYABLE AMOUNT", "BILL AMOUNT", "NET AMOUNT")) ??
    parseAmount(inText(new RegExp(`(?:payable within due date|payable amount|current charges|bill amount|net amount|total amount due|amount due|total due|current bill)${AMOUNT}`, "i")));
  const late =
    parseAmount(value("PAYABLE AFTER DUE DATE", "AFTER DUE", "LATE PAYMENT"), true) ??
    parseAmount(inText(new RegExp(`(?:payable after due date|after due amount|late payment amount|amount after due)${AMOUNT}`, "i")));
  if (payable == null && late == null) return { error: "Provider unavailable" };

  const units = parseAmount(value("UNITS CONSUMED") ?? inText(/(?:units consumed|consumption)[:\s-]*([0-9]{1,6})/i));
  const name = value("CUSTOMER NAME", "CONSUMER NAME", "NAME OF CONSUMER", "NAME");
  return {
    bill: {
      ...monthOf(value("BILL MONTH"), due),
      due_date: due,
      issue_date: parseDate(value("ISSUE DATE") ?? inText(new RegExp(`(?:issue date|bill date|invoice date)[:\\s-]*${DATE}`, "i"))),
      payable_amount: payable,
      after_due_amount: late,
      units_consumed: units,
      customer_name: name && !/\d{3}/.test(name) ? name.slice(0, 100) : null,
    },
  };
}

function hiddenFields(html: string): Record<string, string> {
  const fields: Record<string, string> = {};
  parseHtml(html).querySelectorAll<HTMLInputElement>('input[type="hidden"]').forEach((input) => {
    if (input.name) fields[input.name] = input.getAttribute("value") ?? "";
  });
  return fields;
}

function formFor(provider: string, reference: string): Record<string, string>[] {
  const search = { __EVENTTARGET: "", __EVENTARGUMENT: "", __LASTFOCUS: "", rbSearchByList: "refno", searchTextBox: reference, btnSearch: "Search" };
  if (DISCOS.includes(provider)) {
    // References are 14 digits; people often drop a leading zero.
    const digits = reference.replace(/\D/g, "");
    const variants = new Set([digits, digits.length === 13 ? `0${digits}` : digits]);
    return [...variants].map((value) => ({ ...search, searchTextBox: value }));
  }
  if (provider.startsWith("PTCL")) {
    const [first, second = first] = reference.split(/[|,:;/\\\s]+/).filter(Boolean);
    const pairs = [[first, second], [second, first]];
    return pairs.map(([a, b]) => ({
      "ctl00$ContentPlaceHolder1$txtMDN": a,
      "ctl00$ContentPlaceHolder1$txtESN": b,
      "ctl00$ContentPlaceHolder1$btnSearch": "Search",
    }));
  }
  return [{ ...search, consumer_number: reference, account_number: reference, reference_number: reference }];
}

export async function fetchBill(provider: string, reference: string): Promise<BillResult> {
  const url = DISCOS.includes(provider) ? `https://bill.pitc.com.pk/${provider.toLowerCase()}bill` : PAGES[provider];
  if (!url || reference.length < 5) return { error: "No bill found" };
  try {
    const page = await fetchPage(url);
    if (page.status >= 400) return { error: "Provider unavailable" };
    let outcome: BillResult = { error: "No bill found" };
    for (const form of formFor(provider, reference)) {
      const response = await fetchPage(url, { ...hiddenFields(page.text), ...form });
      if (response.status >= 400) return { error: "Provider unavailable" };
      outcome = parseBill(response.text, form.searchTextBox ?? "");
      if ("bill" in outcome) return outcome;
    }
    return outcome;
  } catch {
    return { error: "Provider unavailable" };
  }
}
