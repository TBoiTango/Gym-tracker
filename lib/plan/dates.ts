// Calendar-date helpers. Plan dates are plain local dates ("YYYY-MM-DD") with no
// time zone; "today" is always computed in the athlete's time zone.

export type ISODate = string; // "YYYY-MM-DD"

const DAY_MS = 86_400_000;

export function parseISODate(d: ISODate): Date {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day));
}

export function toISODate(d: Date): ISODate {
  return d.toISOString().slice(0, 10);
}

export function addDays(d: ISODate, n: number): ISODate {
  return toISODate(new Date(parseISODate(d).getTime() + n * DAY_MS));
}

export function daysBetween(from: ISODate, to: ISODate): number {
  return Math.round((parseISODate(to).getTime() - parseISODate(from).getTime()) / DAY_MS);
}

/** 0 = Monday … 6 = Sunday */
export function weekdayIndex(d: ISODate): number {
  return (parseISODate(d).getUTCDay() + 6) % 7;
}

export function mondayOf(d: ISODate): ISODate {
  return addDays(d, -weekdayIndex(d));
}

export function firstOfMonth(d: ISODate): ISODate {
  return d.slice(0, 8) + "01";
}

export function addMonths(d: ISODate, n: number): ISODate {
  const dt = parseISODate(firstOfMonth(d));
  dt.setUTCMonth(dt.getUTCMonth() + n);
  return toISODate(dt);
}

export function isValidISODate(d: unknown): d is ISODate {
  if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  return toISODate(parseISODate(d)) === d;
}

/** Today's date in a time zone, e.g. todayIn("America/Los_Angeles"). */
export function todayIn(timeZone: string | null | undefined, now: Date = new Date()): ISODate {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone || "America/Los_Angeles",
      year: "numeric", month: "2-digit", day: "2-digit",
    }).format(now);
  } catch {
    return toISODate(now);
  }
}

export interface PlanWeekInput {
  start_date: ISODate;
  week_override?: number | null;
  week_override_from?: ISODate | null;
}

/**
 * Current training week (1-based). 0 means the plan hasn't started yet.
 * A manual override ("I'm on week 5") counts forward from the week it was set.
 */
export function currentTrainingWeek(plan: PlanWeekInput, today: ISODate): number {
  const thisMonday = mondayOf(today);
  if (plan.week_override && plan.week_override_from) {
    const since = Math.floor(daysBetween(mondayOf(plan.week_override_from), thisMonday) / 7);
    return Math.max(1, plan.week_override + since);
  }
  const diff = daysBetween(mondayOf(plan.start_date), thisMonday);
  if (daysBetween(plan.start_date, today) < 0) return 0;
  return Math.floor(diff / 7) + 1;
}

export function formatDay(d: ISODate, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) {
  return parseISODate(d).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
}

/** Offset of a time zone from UTC at a given instant, in minutes (LA in winter → -480). */
function tzOffsetMinutes(timeZone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - at.getTime()) / 60000);
}

/** A wall-clock date + "HH:MM" in a time zone → the real instant (Date). */
export function zonedTimeToUtc(date: ISODate, time: string, timeZone: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = (time || "12:00").split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh || 0, mm || 0);
  let tz = timeZone;
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); } catch { tz = "UTC"; }
  const first = guess - tzOffsetMinutes(tz, new Date(guess)) * 60000;
  // Second pass handles the day a daylight-saving change happens.
  return new Date(guess - tzOffsetMinutes(tz, new Date(first)) * 60000);
}
