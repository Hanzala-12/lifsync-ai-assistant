/** How this month is going on an electricity meter, from the readings the person typed. */
export const LIMIT = 200;
export const CYCLE_DAYS = 30;
/** This few units left counts as close to the limit. */
export const CLOSE = 20;
/** After this many days a reading no longer says where the month is. */
export const OLD_DAYS = 5;

export type Cycle = { start: number; start_date: string; readings: Array<{ date: string; value: number }> };

const DAY = 86_400_000;
const later = (date: string, days: number) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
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
  // The day the 200th unit is used up, if use goes on as it has.
  const crossOn = last && rate && used <= LIMIT && (projected ?? 0) > LIMIT ? later(last.date, Math.max(1, Math.ceil(left / rate))) : null;
  const level: "over" | "risk" | "ok" = used > LIMIT ? "over" : (projected ?? 0) > LIMIT || left <= CLOSE ? "risk" : "ok";
  return {
    used, left, daysLeft, rate, projected, level, crossOn, last,
    /** Days since the last reading. */
    age: last ? Math.max(0, between(last.date, today)) : 0,
    ended: between(cycle.start_date, today) >= CYCLE_DAYS,
    perDay: left > 0 && daysLeft > 0 ? Math.floor((left / daysLeft) * 10) / 10 : null,
    stale: between(cycle.start_date, today) > CYCLE_DAYS + 5,
  };
}

/** What the meter says in words, and what to do about it. */
export type MeterSays = {
  state: "none" | "start" | "first" | "few" | "old" | "ended" | "ok" | "close" | "over";
  title: string;
  text: string;
  /** Which form the button opens; "add" means there is no meter yet. */
  action: "add" | "start" | "read";
  /** The button is the thing to do now, not just an option. */
  needed: boolean;
};

export function meterSays(cycle: Cycle | null | undefined, hasMeter: boolean, today: string, day: (date: string) => string): MeterSays {
  if (!hasMeter) return { state: "none", title: "No meter yet", text: "Add your electricity meter to see your units and bills here.", action: "add", needed: true };
  const s = cycle ? meterStatus(cycle, today) : null;
  if (!s) return { state: "start", title: "Start counting", text: "Enter the reading on your last bill. Units are counted from there.", action: "start", needed: true };
  if (s.stale) return { state: "start", title: "New month", text: "The last count is finished. Enter the reading on your newest bill.", action: "start", needed: true };
  if (s.level === "over") return { state: "over", title: "Over the limit", text: `You are ${-s.left} units over 200 this month.`, action: s.ended ? "start" : "read", needed: false };
  if (!s.last) return { state: "first", title: "Now read your meter", text: `Counting from ${cycle!.start} on ${day(cycle!.start_date)}.`, action: "read", needed: true };
  if (s.ended) return { state: "ended", title: "Month finished", text: "Your 30 days are over. When the new bill comes, enter its reading.", action: "start", needed: true };
  if (s.crossOn && s.crossOn <= today) return { state: "close", title: "Close to the limit", text: "At this pace you may already be over 200. Read your meter to check.", action: "read", needed: true };
  if (s.age >= OLD_DAYS) return { state: "old", title: "Old reading", text: `Last read ${s.age} days ago. Read your meter again to see where you are.`, action: "read", needed: true };
  if (s.level === "risk") {
    const text = s.crossOn ? `At this pace you will cross 200 around ${day(s.crossOn)}.` : s.left === 0 ? "You have used all 200 units." : `Only ${s.left} units left for ${s.daysLeft} ${s.daysLeft === 1 ? "day" : "days"}.`;
    return { state: "close", title: "Close to the limit", text, action: "read", needed: false };
  }
  if (s.projected == null) return { state: "few", title: "Too early to say", text: "Add a reading tomorrow to see where this month is heading.", action: "read", needed: false };
  return { state: "ok", title: "Under the limit", text: `At this pace you will finish at about ${s.projected} units.`, action: "read", needed: false };
}
