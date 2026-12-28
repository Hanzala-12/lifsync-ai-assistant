/** How this month is going on an electricity meter, from the readings the person typed. */
export const LIMIT = 200;
export const CYCLE_DAYS = 30;

export type Cycle = { start: number; start_date: string; readings: Array<{ date: string; value: number }> };

const DAY = 86_400_000;
const between = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

export function meterStatus(cycle: Cycle, today: string) {
  const last = cycle.readings.at(-1);
  const used = last ? last.value - cycle.start : 0;
  const measured = last ? between(cycle.start_date, last.date) : 0;
  const daysLeft = Math.max(0, CYCLE_DAYS - between(cycle.start_date, today));
  // One day of use says too little to guess the month from.
  const rate = measured >= 2 ? used / measured : null;
  const projected = rate == null ? null : Math.round(used + rate * Math.max(0, CYCLE_DAYS - measured));
  const left = LIMIT - used;
  const level: "over" | "risk" | "ok" = used > LIMIT ? "over" : (projected ?? 0) > LIMIT ? "risk" : "ok";
  return { used, left, daysLeft, rate, projected, level, perDay: left > 0 && daysLeft > 0 ? Math.floor((left / daysLeft) * 10) / 10 : null, last, stale: between(cycle.start_date, today) > CYCLE_DAYS + 5 };
}
