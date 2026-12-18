// Daily step counts read on the phone from Apple Health. Pure helpers shared
// by the phone (building the batch) and the server (checking it).
import { isValidISODate, type ISODate } from "@/lib/plan/dates";

/** device: where the count came from ("Oura", "Apple Watch"…); null = Apple Health's merged total. */
export type DaySteps = { day: ISODate; steps: number; device?: string | null };

/** Where to take steps from. "wearable": the ring/watch's own count when it has one (a phone left on a
 *  treadmill or desk misses steps, and Apple Health's merge can drop the wearable's). "health": Apple Health's total. */
export type StepPreference = "wearable" | "health";
export const STEP_PREF_KEY = "wb_steps_source";

/** A raw step sample from Apple Health, with the app or device that wrote it. */
export type StepSample = { startDate: string; value: number; sourceName?: string; sourceId?: string };

/** iPhone-counted steps (and Apple Health itself). Everything else counts as a wearable. */
export function isPhoneSource(s: { sourceName?: string; sourceId?: string }): boolean {
  const name = (s.sourceName ?? "").toLowerCase();
  if (/iphone|ipad/.test(name)) return true;
  if (s.sourceId === "com.apple.Health" || s.sourceId === "com.apple.health") return true;
  return false;
}

/** A tidy device label: "Tango's Apple Watch" → "Apple Watch"; app names stay as they are. */
export function deviceLabel(name: string | undefined): string {
  const n = (name ?? "").trim();
  if (/apple\s*watch/i.test(n)) return "Apple Watch";
  return (n || "Wearable").slice(0, 60);
}

/**
 * One count per day. With "wearable", a day where a wearable recorded steps uses that
 * wearable's own total (the one with the most, if several); otherwise, and with
 * "health", Apple Health's merged total for the day (which never double counts).
 */
export function pickDaySteps(merged: DaySteps[], samples: StepSample[], pref: StepPreference): DaySteps[] {
  const out = new Map<ISODate, DaySteps>(merged.map((d) => [d.day, { day: d.day, steps: d.steps, device: null }]));
  if (pref === "wearable") {
    const perDay = new Map<ISODate, Map<string, { steps: number; name: string }>>();
    for (const s of samples) {
      if (!Number.isFinite(s.value) || s.value <= 0 || isPhoneSource(s)) continue;
      const day = localDay(s.startDate);
      const key = s.sourceId || s.sourceName || "wearable";
      const bySource = perDay.get(day) ?? new Map();
      const cur = bySource.get(key) ?? { steps: 0, name: deviceLabel(s.sourceName) };
      cur.steps += s.value;
      bySource.set(key, cur);
      perDay.set(day, bySource);
    }
    perDay.forEach((bySource, day) => {
      const best = Array.from(bySource.values()).sort((a, b) => b.steps - a.steps)[0];
      if (best && best.steps >= 1) out.set(day, { day, steps: Math.round(best.steps), device: best.name });
    });
  }
  return Array.from(out.values()).sort((a, b) => a.day.localeCompare(b.day));
}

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
    const device = (d as DaySteps)?.device;
    if (device != null && (typeof device !== "string" || device.length > 60)) throw new Error("Bad device");
    out.push({ day, steps, device: device ? device.trim() || null : null });
  }
  return out;
}

function nextDay(d: ISODate): ISODate {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}
