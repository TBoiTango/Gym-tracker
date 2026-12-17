// Daily step counts read on the phone from Apple Health. Pure helpers shared
// by the phone (building the batch) and the server (checking it).
import { isValidISODate, type ISODate } from "@/lib/plan/dates";

export type DaySteps = { day: ISODate; steps: number };

export const STEPS_FIRST_DAYS = 30;  // first sync looks back this far
export const STEPS_MAX_DAYS = 120;   // most days accepted in one request

/** A local calendar date for an instant, in the phone's own time zone. */
export function localDay(iso: string): ISODate {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Day buckets from HealthKit → one row per day. Days with no data are left out, never sent as 0. */
export function toDaySteps(samples: { startDate: string; value: number }[]): DaySteps[] {
  const byDay = new Map<ISODate, number>();
  for (const s of samples) {
    if (!Number.isFinite(s.value) || s.value < 0) continue;
    const day = localDay(s.startDate);
    byDay.set(day, (byDay.get(day) ?? 0) + s.value);
  }
  return Array.from(byDay, ([day, steps]) => ({ day, steps: Math.round(steps) })).sort((a, b) => a.day.localeCompare(b.day));
}

/** Validate a batch from the phone. Throws on anything malformed. */
export function parseSteps(body: unknown, today: ISODate): DaySteps[] {
  const days = (body as { days?: unknown })?.days;
  if (!Array.isArray(days)) throw new Error("Expected { days: [...] }");
  if (days.length > STEPS_MAX_DAYS) throw new Error("Too many days");
  const out: DaySteps[] = [];
  for (const d of days) {
    const day = (d as DaySteps)?.day;
    const steps = (d as DaySteps)?.steps;
    if (!isValidISODate(day)) throw new Error("Bad day");
    // The phone may be a day ahead of the server's idea of "today" across time zones.
    if (day > today && day !== nextDay(today)) throw new Error("Day in the future");
    if (typeof steps !== "number" || !Number.isInteger(steps) || steps < 0 || steps > 200000) throw new Error("Bad step count");
    out.push({ day, steps });
  }
  return out;
}

function nextDay(d: ISODate): ISODate {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}
