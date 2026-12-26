/** Petrol and diesel prices from public pages, tried in order. */
import { addDays, dateKey, nowIso, uid, type Database, type Row } from "./db";
import { fail, paginate, route } from "./router";
import { canReadWebsites, fetchPage, pageText, parseHtml, squash, WEB_ONLY_MESSAGE } from "./http";
import { parseDate } from "./billProviders";

const FIELDS = ["petrol", "diesel_hsd", "diesel_lsd", "kerosene", "lpg", "cng_region_1", "cng_region_2"];
type Prices = Partial<Record<string, number>>;
type Found = { source_name: string; source_url: string; revision_date: string; prices: Prices };

const price = (raw: string | undefined | null) => {
  const value = Number((raw ?? "").replace(/,/g, "").match(/\d+(?:\.\d+)?/)?.[0]);
  return value >= 20 && value <= 1200 ? value : undefined;
};

export function parsePso(html: string): Omit<Found, "source_name" | "source_url"> {
  const document = parseHtml(html);
  const names: Array<[string, string[]]> = [
    ["petrol", ["premier euro 5", "altron premium", "petrol"]],
    ["diesel_hsd", ["hi-cetane diesel", "action+", "hsd"]],
    ["diesel_lsd", ["ldo", "light diesel"]],
    ["kerosene", ["sko", "kerosene"]],
  ];
  const prices: Prices = {};
  document.querySelectorAll("table tr").forEach((row) => {
    const [name, value] = Array.from(row.children, (c) => squash(c.textContent).toLowerCase());
    const field = names.find(([, keys]) => keys.some((k) => name?.includes(k)))?.[0];
    if (field && price(value)) prices[field] = price(value);
  });
  const effective = [...pageText(html).matchAll(/Effective From:\s*(\d{4}-\d{2}-\d{2})/gi)].map((m) => m[1]).sort();
  return { prices, revision_date: effective.at(-1) ?? dateKey() };
}

export function parsePricesFromText(text: string): Omit<Found, "source_name" | "source_url"> {
  const patterns: Record<string, string> = {
    petrol: "(?:petrol|motor\\s*spirit)",
    diesel_hsd: "(?:high\\s*speed\\s*diesel|\\bhsd\\b|diesel)",
    diesel_lsd: "(?:light\\s*speed\\s*diesel|\\blsd\\b)",
    kerosene: "(?:kerosene|\\bsko\\b)",
    lpg: "(?:\\blpg\\b|liquefied petroleum gas)",
  };
  const prices: Prices = {};
  for (const [field, label] of Object.entries(patterns)) {
    const value = price(new RegExp(`${label}[^0-9]{0,70}(\\d{2,4}(?:\\.\\d{1,2})?)`, "i").exec(text)?.[1]);
    if (value) prices[field] = value;
  }
  const effective = /(?:effective(?:\s+(?:from|date|dated))?|w\.?e\.?f\.?)\s*[:-]?\s*([A-Za-z0-9 ,/-]{6,20})/i.exec(text)?.[1];
  return { prices, revision_date: parseDate(effective) ?? dateKey() };
}

const SOURCES: Array<[string, string, (html: string) => Omit<Found, "source_name" | "source_url">]> = [
  ["PSO", "https://psopk.com/en/fuels/fuel-prices", parsePso],
  ["PakFuel", "https://pakfuel.com/petrol-price-in-pakistan", (html) => parsePricesFromText(pageText(html, "\n"))],
  ["PSO", "https://www.psopk.com/en", (html) => parsePricesFromText(pageText(html, "\n"))],
];

async function scrape(): Promise<{ found: Found | null; steps: Row[] }> {
  const steps: Row[] = [];
  for (const [source_name, source_url, parse] of SOURCES) {
    try {
      const page = await fetchPage(source_url);
      if (page.status >= 400) throw new Error(`HTTP ${page.status}`);
      const parsed = parse(page.text);
      if (!parsed.prices.petrol || !parsed.prices.diesel_hsd) throw new Error("Prices not found on the page");
      steps.push({ source: source_name, status: "success", message: "Prices extracted successfully" });
      return { found: { source_name, source_url, ...parsed }, steps };
    } catch (error) {
      steps.push({ source: source_name, status: "failed", message: String((error as Error).message ?? error) });
    }
  }
  return { found: null, steps };
}

const nextRevision = () => {
  // Pakistan revises notified fuel prices on the 1st and 16th.
  const today = new Date();
  return dateKey(today.getDate() < 16 ? new Date(today.getFullYear(), today.getMonth(), 16) : new Date(today.getFullYear(), today.getMonth() + 1, 1));
};

const current = (db: Database) => db.fuelHistory.at(-1);

function record(db: Database, found: Found): Row {
  const previous = current(db);
  const row: Row = {
    id: uid(), source_name: found.source_name, source_url: found.source_url, revision_date: found.revision_date,
    triggered_by: "user", fetched_at: nowIso(),
  };
  for (const field of FIELDS) {
    const value = found.prices[field] ?? previous?.[`${field}_price`] ?? null;
    row[`${field}_price`] = value;
    row[`${field}_change`] = value != null && previous?.[`${field}_price`] != null ? Math.round((value - previous[`${field}_price`]) * 100) / 100 : null;
  }
  const unchanged = previous && FIELDS.every((f) => previous[`${f}_price`] === row[`${f}_price`]) && previous.revision_date === row.revision_date;
  if (unchanged) previous.fetched_at = row.fetched_at;
  else db.fuelHistory.push(row);
  return row;
}

route("GET", "/api/fuel/prices/current", ({ db }) => {
  const row = current(db);
  if (!row) fail(404, "No fuel prices saved yet.");
  return { ...row, next_revision_date: nextRevision() };
});
route("GET", "/api/fuel/prices/history", ({ db, query }) => {
  const page = paginate([...db.fuelHistory].reverse(), query, 10);
  return { items: page.rows, page: page.page, limit: page.limit, total: page.total, has_more: page.page < page.pages };
});
route("GET", "/api/fuel/prices/fetch/logs", ({ db, query }) => [...db.fuelFetches].reverse().slice(0, Number(query.get("limit")) || 10));

route("POST", "/api/fuel/prices/fetch", async ({ db }) => {
  const { found, steps } = canReadWebsites() ? await scrape() : { found: null, steps: [] };
  const row = found ? record(db, found) : null;
  const message = row ? "Fuel prices fetched and saved." : canReadWebsites() ? "No source could be read. Try again later." : WEB_ONLY_MESSAGE;
  const log: Row = { id: uid(), triggered_by: "user", status: row ? "saved" : "failed", warning_text: null, requires_confirmation: false, details: steps, created_at: nowIso(), ...(row ?? {}) };
  log.id = uid();
  db.fuelFetches = [...db.fuelFetches, log].slice(-30);
  const empty = Object.fromEntries(FIELDS.flatMap((f) => [[`${f}_price`, null], [`${f}_change`, null]]));
  return { ...empty, source_name: null, source_url: null, revision_date: null, ...(row ?? {}), status: log.status, message, log_id: log.id, warning: null, steps, current: row ? { ...row, next_revision_date: nextRevision() } : null };
});

export const staleFuelPrices = (db: Database) => !current(db) || current(db)!.fetched_at.slice(0, 10) < addDays(dateKey(), -1);
