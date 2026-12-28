/** Vehicles and fill-ups. */
import { dateKey, monthLabel, nowIso, recentMonths, round2, sum, uid, USER_ID, type Database, type Row } from "./db";
import { fail, find, paginate, route } from "./router";

const logsOf = (db: Database, vehicleId?: string | null) =>
  db.fuelLogs
    .filter((l) => !l.deleted_at && (!vehicleId || l.vehicle_id === vehicleId))
    .sort((a, b) => a.log_date.localeCompare(b.log_date) || a.created_at.localeCompare(b.created_at));

/** km per litre for each fill-up that has an odometer reading after an earlier one. */
function efficiencies(db: Database, vehicleId: string): Array<{ log: Row; value: number }> {
  let previous: number | null = null;
  const result: Array<{ log: Row; value: number }> = [];
  for (const log of logsOf(db, vehicleId)) {
    if (log.odometer_km == null) continue;
    if (previous != null && log.odometer_km > previous) result.push({ log, value: round2((log.odometer_km - previous) / log.litres) });
    previous = log.odometer_km;
  }
  return result;
}

const logView = (db: Database, log: Row) => ({
  ...log,
  efficiency_km_per_litre: efficiencies(db, log.vehicle_id).find((e) => e.log.id === log.id)?.value ?? null,
});

function vehicleView(db: Database, vehicle: Row): Row {
  const logs = logsOf(db, vehicle.id);
  const months = new Set(logs.map((l) => l.log_date.slice(0, 7)));
  return {
    ...vehicle,
    total_logs: logs.length,
    last_log_date: logs.at(-1)?.log_date ?? null,
    avg_monthly_spend: months.size ? round2(sum(logs.map((l) => l.amount_pkr)) / months.size) : null,
  };
}

export function fuelSummary(db: Database, vehicleId?: string) {
  const logs = logsOf(db, vehicleId);
  const keys = recentMonths(4).reverse();
  const inMonth = (key: string) => logs.filter((l) => l.log_date.startsWith(key));
  const spend = keys.map((key) => sum(inMonth(key).map((l) => l.amount_pkr)));
  const litres = sum(inMonth(keys[0]).map((l) => l.litres));
  const earlier = spend.slice(1).filter((v) => v > 0);
  const average = earlier.length ? sum(earlier) / earlier.length : 0;
  const anomaly = average > 0 && spend[0] > average * 1.2;
  return {
    total_spend_this_month: round2(spend[0]),
    total_litres_this_month: round2(litres),
    avg_price_per_litre_this_month: litres ? round2(spend[0] / litres) : 0,
    spend_vs_last_month_pct: spend[1] ? round2(((spend[0] - spend[1]) / spend[1]) * 100) : 0,
    anomaly_detected: anomaly,
    anomaly_message: anomaly ? "Fuel spending this month is well above your usual level." : null,
  };
}

function checkVehicle(body: Row) {
  if (String(body.name ?? "").length > 40) fail(422, "Use a shorter name");
  if ("name" in body && !String(body.name).trim()) fail(422, "Enter a vehicle name");
}

route("GET", "/api/fuel/vehicles", ({ db, query }) => {
  const rows = [...db.vehicles].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((v) => vehicleView(db, v));
  const page = paginate(rows, query);
  return { items: page.rows, data: page.rows, total: page.total, page: page.page, pages: page.pages };
});
route("POST", "/api/fuel/vehicles", ({ db, body }) => {
  checkVehicle({ name: "", ...body });
  const now = nowIso();
  const vehicle = {
    id: uid(), user_id: USER_ID, name: body.name.trim(), fuel_type: body.fuel_type ?? "petrol", license_plate: body.license_plate?.trim() || null,
    monthly_budget_pkr: body.monthly_budget_pkr ?? null, expected_mileage_kmpl: body.expected_mileage_kmpl ?? null, expected_distance_km: body.expected_distance_km ?? null,
    is_active: true, created_at: now, updated_at: now,
  };
  db.vehicles.push(vehicle);
  return vehicleView(db, vehicle);
});
route("PATCH", "/api/fuel/vehicles/:id", ({ db, params, body }) => {
  checkVehicle(body);
  const vehicle = find(db.vehicles, params.id, "Vehicle");
  Object.assign(vehicle, body, { updated_at: nowIso() });
  return vehicleView(db, vehicle);
});
route("DELETE", "/api/fuel/vehicles/:id", ({ db, params }) => {
  find(db.vehicles, params.id, "Vehicle");
  db.vehicles = db.vehicles.filter((v) => v.id !== params.id);
  db.fuelLogs = db.fuelLogs.filter((l) => l.vehicle_id !== params.id);
});

/** A car's distance only goes up: check against the fill-ups on either side of this date. */
function checkLog(db: Database, vehicleId: string, body: Row, skip?: string) {
  const litres = Number(body.litres);
  const amount = Number(body.amount_pkr);
  if (!(litres > 0)) fail(400, "litres must be greater than 0");
  if (!(amount > 0)) fail(400, "Amount must be greater than 0");
  if (litres > 2000 || amount > 10_000_000 || Number(body.odometer_km ?? 0) > 10_000_000) fail(400, "That number is too large. Check it.");
  const date = body.log_date || dateKey();
  if (date > dateKey()) fail(400, "The date is in the future.");
  if (body.odometer_km != null && body.odometer_km !== "") {
    const km = Number(body.odometer_km);
    const others = logsOf(db, vehicleId).filter((l) => l.id !== skip && l.odometer_km != null);
    const before = others.filter((l) => l.log_date <= date).at(-1);
    const after = others.find((l) => l.log_date > date);
    if (before && km < before.odometer_km) fail(400, `The car's meter cannot go down. It was ${before.odometer_km} km before this.`);
    if (after && km > after.odometer_km) fail(400, `A later fill-up shows ${after.odometer_km} km. Check the number.`);
  }
  return { date, litres, amount, km: body.odometer_km == null || body.odometer_km === "" ? null : Number(body.odometer_km) };
}

route("PATCH", "/api/fuel/vehicles/:id/logs/:logId", ({ db, params, body }) => {
  const log = find(db.fuelLogs, params.logId, "Fuel log");
  const ok = checkLog(db, log.vehicle_id, body, log.id);
  Object.assign(log, { log_date: ok.date, litres: ok.litres, amount_pkr: ok.amount, odometer_km: ok.km, price_per_litre: round2(ok.amount / ok.litres) });
  return logView(db, log);
});

route("POST", "/api/fuel/vehicles/:id/logs", ({ db, params, body }) => {
  find(db.vehicles, params.id, "Vehicle");
  const ok = checkLog(db, params.id, body);
  const log = {
    id: uid(), user_id: USER_ID, vehicle_id: params.id, log_date: ok.date, litres: ok.litres, amount_pkr: ok.amount, odometer_km: ok.km,
    price_per_litre: round2(ok.amount / ok.litres), notes: body.notes?.trim() || null, deleted_at: null, created_at: nowIso(),
  };
  db.fuelLogs.push(log);
  return logView(db, log);
});
route("GET", "/api/fuel/vehicles/:id/logs", ({ db, params, query }) => {
  const page = paginate(logsOf(db, params.id).reverse(), query);
  return { data: page.rows.map((l) => logView(db, l)), total: page.total, page: page.page, pages: page.pages };
});
route("DELETE", "/api/fuel/vehicles/:id/logs/:logId", ({ db, params }) => {
  const log = find(db.fuelLogs, params.logId, "Fuel log");
  log.deleted_at = nowIso();
  return logView(db, log);
});
route("PATCH", "/api/fuel/vehicles/:id/logs/:logId/restore", ({ db, params }) => {
  const log = db.fuelLogs.find((l) => l.id === params.logId && l.deleted_at) ?? fail(404, "Fuel log not found or not deleted");
  log.deleted_at = null;
  return logView(db, log);
});

function chart(db: Database, months: number, vehicleId?: string) {
  const keys = recentMonths(months);
  const vehicles = db.vehicles.filter((v) => !vehicleId || v.id === vehicleId);
  return {
    labels: keys.map(monthLabel),
    datasets: vehicles.map((v) => ({
      label: v.name,
      vehicle_id: v.id,
      data: keys.map((key) => round2(sum(logsOf(db, v.id).filter((l) => l.log_date.startsWith(key)).map((l) => l.amount_pkr)))),
    })),
  };
}

route("GET", "/api/fuel/summary", ({ db }) => fuelSummary(db));
route("GET", "/api/fuel/summary/:id", ({ db, params }) => fuelSummary(db, params.id));
route("GET", "/api/fuel/chart", ({ db, query }) => chart(db, Number(query.get("months")) || 6));
route("GET", "/api/fuel/chart/:id", ({ db, params, query }) => chart(db, Number(query.get("months")) || 6, params.id));

route("GET", "/api/fuel/efficiency", ({ db, query }) => {
  const id = query.get("vehicle_id");
  return db.vehicles
    .filter((v) => !id || v.id === id)
    .flatMap((v) => efficiencies(db, v.id))
    .sort((a, b) => a.log.log_date.localeCompare(b.log.log_date))
    .map(({ log, value }) => ({ date: log.log_date, km_per_litre: value, fill_up_id: log.id, flagged: value < 3 || value > 40 }));
});
route("GET", "/api/fuel/efficiency/:id", ({ db, params, query }) => {
  const rows = efficiencies(db, params.id);
  return recentMonths(Number(query.get("months")) || 6).map((key) => {
    const values = rows.filter((r) => r.log.log_date.startsWith(key)).map((r) => r.value);
    return { month: monthLabel(key), avg_km_per_litre: values.length ? round2(sum(values) / values.length) : 0 };
  });
});
