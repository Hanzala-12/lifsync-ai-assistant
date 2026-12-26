/** Grocery prices from the Pakistan Bureau of Statistics weekly spreadsheet. */
import { unzipSync, strFromU8 } from "fflate";
import { dateKey, nowIso, type Database, type Row } from "./db";
import { fail, route } from "./router";
import { canReadWebsites, fetchBytes, fetchPage, WEB_ONLY_MESSAGE } from "./http";

const PROVINCES: Record<string, string[]> = {
  Punjab: ["rawalpindi", "gujranwala", "sialkot", "lahore", "faisalabad", "sargodha", "multan", "bahawalpur"],
  Sindh: ["karachi", "hyderabad", "sukkur", "larkana"],
  Balochistan: ["quetta", "khuzdar"],
  KPK: ["peshawar", "bannu"],
};

const ITEMS: Array<[string, string, (text: string) => boolean]> = [
  ["Wheat Flour (Atta)", "20kg", (t) => t.includes("wheat flour")],
  ["Rice (Basmati)", "1kg", (t) => t.includes("rice basmati")],
  ["Sugar", "1kg", (t) => t.includes("sugar refined")],
  ["Ghee/Cooking Oil", "1kg", (t) => t.includes("vegetable ghee") && t.includes("1 kg")],
  ["Chicken", "1kg", (t) => t.includes("chicken farm broiler")],
  ["Eggs", "Dozen", (t) => t.includes("eggs hen")],
  ["Milk", "1L", (t) => t.includes("milk fresh")],
  ["Potato", "1kg", (t) => t.includes("potatoes")],
];

type Cells = Record<number, string | number>;

function readSheet(bytes: Uint8Array, sheetName: string): Map<number, Cells> {
  const files = unzipSync(bytes);
  const xml = (path: string) => (files[path] ? new DOMParser().parseFromString(strFromU8(files[path]), "application/xml") : null);
  const all = (node: Document | Element, tag: string) => Array.from(node.getElementsByTagName(tag));

  const shared = xml("xl/sharedStrings.xml");
  const strings = shared ? all(shared, "si").map((si) => all(si, "t").map((t) => t.textContent ?? "").join("")) : [];
  const sheet = all(xml("xl/workbook.xml")!, "sheet").find((s) => s.getAttribute("name")?.trim().toLowerCase() === sheetName.toLowerCase());
  const relation = all(xml("xl/_rels/workbook.xml.rels")!, "Relationship").find((r) => r.getAttribute("Id") === sheet?.getAttribute("r:id"));
  if (!relation) throw new Error("Unexpected spreadsheet layout");
  const target = relation.getAttribute("Target")!.replace(/^\//, "");

  const rows = new Map<number, Cells>();
  for (const row of all(xml(target.startsWith("xl/") ? target : `xl/${target}`)!, "row")) {
    const cells: Cells = {};
    for (const cell of all(row, "c")) {
      const letters = /^[A-Z]+/.exec(cell.getAttribute("r") ?? "")?.[0] ?? "";
      const column = [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
      const type = cell.getAttribute("t");
      const raw = type === "inlineStr" ? all(cell, "t")[0]?.textContent : all(cell, "v")[0]?.textContent;
      if (raw == null || raw === "") continue;
      cells[column] = type === "s" ? strings[Number(raw)] : type === "str" || type === "inlineStr" || Number.isNaN(Number(raw)) ? raw : Number(raw);
    }
    rows.set(Number(row.getAttribute("r")), cells);
  }
  return rows;
}

export function parseRates(bytes: Uint8Array): { date: string; rates: Row[] } {
  const rows = readSheet(bytes, "Appendix-A");
  const heading = [...rows.values()].flatMap((c) => Object.values(c)).map(String).find((v) => /PRICES\s+ON/i.test(v));
  const stamp = /(\d{2})[-.](\d{2})[-.](\d{4})/.exec(heading ?? "");
  const found = new Map<string, { min: number[]; max: number[] }>();

  for (const [index, row] of rows) {
    if (String(row[1] ?? "").trim().toUpperCase() !== "SL.") continue;
    const cities = [4, 7, 10, 13, 16, 19, 22]
      .filter((col) => typeof row[col] === "string")
      .map((col) => [col, String(row[col]).split("(")[0].trim().toLowerCase().replace(/-/g, "")] as const);
    for (let line = index + 4; rows.has(line); line += 1) {
      const data = rows.get(line)!;
      if (String(data[1] ?? "").trim().toUpperCase() === "SL.") break;
      if (typeof data[1] !== "number" || typeof data[2] !== "string") continue;
      const item = ITEMS.find(([, , matches]) => matches(String(data[2]).toLowerCase().trim()));
      if (!item) continue;
      for (const [col, city] of cities) {
        const province = Object.keys(PROVINCES).find((p) => PROVINCES[p].includes(city));
        const min = data[col];
        const max = data[col + 2];
        if (!province || typeof min !== "number" || typeof max !== "number" || min <= 0 || max <= 0) continue;
        const key = `${province}|${item[0]}`;
        const slot = found.get(key) ?? { min: [], max: [] };
        slot.min.push(min);
        slot.max.push(max);
        found.set(key, slot);
      }
    }
  }

  const rates = Object.keys(PROVINCES).flatMap((province) =>
    ITEMS.flatMap(([name, unit]) => {
      const slot = found.get(`${province}|${name}`);
      return slot ? [{ province, name, unit, min: Math.round(Math.min(...slot.min) * 100) / 100, max: Math.round(Math.max(...slot.max) * 100) / 100 }] : [];
    })
  );
  return { date: stamp ? `${stamp[3]}-${stamp[2]}-${stamp[1]}` : dateKey(), rates };
}

async function latestSpreadsheet(): Promise<{ url: string; bytes: Uint8Array }> {
  const home = await fetchPage("https://www.pbs.gov.pk/");
  const stamp = (url: string) => /(\d{2})-(\d{2})-(\d{4})/.exec(url)!.slice(1).reverse().join("");
  const weekly = [...new Set(home.text.match(/https:\/\/www\.pbs\.gov\.pk\/weekly-sensitive-price-indicator-spi-for-the-week-ended-on-\d{2}-\d{2}-\d{4}/gi) ?? [])]
    .sort((a, b) => stamp(b).localeCompare(stamp(a)));
  for (const page of weekly.slice(0, 4)) {
    const html = (await fetchPage(`${page}/`)).text;
    const link = /(?:https?:\/\/[^"'\s>]*|\/[^"'\s>]*)Annex[_-]\d{2}\.\d{2}\.\d{4}\.xlsx/i.exec(html)?.[0];
    if (!link) continue;
    const url = new URL(link, page).href;
    const file = await fetchBytes(url);
    if (file.status < 400) return { url, bytes: file.bytes };
  }
  throw new Error("No spreadsheet found");
}

async function sync(db: Database) {
  if (!canReadWebsites()) fail(503, WEB_ONLY_MESSAGE);
  let file, parsed;
  try {
    file = await latestSpreadsheet();
    parsed = parseRates(file.bytes);
    if (!parsed.rates.length) throw new Error("No rates");
  } catch {
    fail(503, "The statistics bureau website could not be read. Try again later.");
  }
  db.groceryRates = parsed.rates.map((rate) => ({ ...rate, date: parsed.date, url: file.url, fetched_at: nowIso() }));
  return { source: "Pakistan Bureau of Statistics (Weekly SPI)", sourceUrl: file.url, reportDate: parsed.date, provinceCount: new Set(parsed.rates.map((r) => r.province)).size, itemCount: parsed.rates.length, insertedOrUpdated: parsed.rates.length };
}

function lists(db: Database, province?: string) {
  return Object.keys(PROVINCES)
    .filter((p) => !province || p.toLowerCase() === province.toLowerCase())
    .flatMap((p) => {
      const rows = db.groceryRates.filter((r) => r.province === p);
      return rows.length
        ? [{ province: p, updatedAt: rows[0].date, notes: "From the official weekly price indicator.", source: "Pakistan Bureau of Statistics", sourceUrl: rows[0].url, items: rows.map(({ name, unit, min, max }) => ({ name, unit, min, max })) }]
        : [];
    });
}

route("GET", "/api/groceries/rates", async ({ db, query }) => {
  if (!db.groceryRates.length) await sync(db);
  return lists(db, query.get("province") ?? undefined);
});
route("GET", "/api/groceries/rates/:province", async ({ db, params }) => {
  if (!db.groceryRates.length) await sync(db);
  return lists(db, params.province)[0] ?? fail(404, `No grocery rates found for '${params.province}'.`);
});
route("POST", "/api/groceries/sync", ({ db }) => sync(db));
