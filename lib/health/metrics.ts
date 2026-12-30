// Daily health metrics from Apple Health: what each one is, how raw samples
// become one value per day (on the phone), how the server checks them, and
// how the Health page summarises them. Pure functions only.
//
// Rules: a day with no data has no row (shown as unavailable, never 0);
// averages are weighted by time where samples cover different spans.
import { isValidISODate, type ISODate } from "@/lib/plan/dates";
import { localDay } from "./steps";

export const METRIC_KEYS = [
  "resting_hr", "hrv", "vo2max", "respiratory_rate", "spo2",
  "active_kcal", "exercise_min",
  "sleep_min", "sleep_deep_min", "sleep_rem_min", "sleep_core_min", "sleep_awake_min", "sleep_in_bed_min",
  "weight_kg", "body_fat_pct",
] as const;
export type MetricKey = (typeof METRIC_KEYS)[number];
export const isMetric = (k: unknown): k is MetricKey => (METRIC_KEYS as readonly string[]).includes(k as string);

/** Weight and body fat are read only for athletes who turn on weight tracking. */
export const WEIGHT_METRICS: MetricKey[] = ["weight_kg", "body_fat_pct"];

export type MetricInfo = {
  label: string;
  unit: string;
  decimals: number;
  /** Which way is generally good, for the trend wording only. */
  better: "up" | "down" | null;
  range: [number, number];
  about: string;
};

export const METRIC_INFO: Record<MetricKey, MetricInfo> = {
  resting_hr:       { label: "Resting Heart Rate", unit: "bpm", decimals: 0, better: "down", range: [25, 150], about: "Your heart rate at rest. From an Apple Watch when you wear one; with a ring such as Oura, it's your lowest 5-minute average heart rate while asleep, worked out from the heart rate the ring shares with Apple Health (the same way Oura calculates it). It tends to drop as fitness improves and rise with fatigue, illness or poor sleep." },
  hrv:              { label: "Heart-Rate Variability", unit: "ms", decimals: 0, better: "up", range: [1, 300], about: "Variation between heartbeats, mostly measured overnight. Compare it with your own normal, not other people's. An Apple Watch shares it with Apple Health; Garmin and Oura don't, so enter it yourself. Garmin and Apple measure it differently, so stick to one source." },
  vo2max:           { label: "VO₂ Max", unit: "mL/kg/min", decimals: 1, better: "up", range: [10, 95], about: "An estimate of your aerobic fitness from outdoor walks and runs. An Apple Watch shares it with Apple Health; Garmin and Oura don't, so enter it yourself from your watch's app." },
  respiratory_rate: { label: "Respiratory Rate", unit: "breaths/min", decimals: 1, better: null, range: [4, 60], about: "Breaths per minute while you sleep." },
  spo2:             { label: "Blood Oxygen", unit: "%", decimals: 0, better: null, range: [50, 100], about: "Blood oxygen saturation, from devices that share it with Apple Health (such as some Apple Watch models). Oura doesn't." },
  active_kcal:      { label: "Active Energy", unit: "kcal", decimals: 0, better: null, range: [0, 15000], about: "Calories burned through movement and exercise in the day (not food)." },
  exercise_min:     { label: "Exercise Minutes", unit: "min", decimals: 0, better: null, range: [0, 1440], about: "Minutes of brisk activity, as Apple counts them." },
  sleep_min:        { label: "Sleep", unit: "h", decimals: 1, better: "up", range: [0, 1440], about: "Time asleep, from the one source that recorded the most sleep that night, so a watch and a ring aren't added together." },
  sleep_deep_min:   { label: "Deep Sleep", unit: "h", decimals: 1, better: null, range: [0, 1440], about: "" },
  sleep_rem_min:    { label: "REM Sleep", unit: "h", decimals: 1, better: null, range: [0, 1440], about: "" },
  sleep_core_min:   { label: "Core Sleep", unit: "h", decimals: 1, better: null, range: [0, 1440], about: "" },
  sleep_awake_min:  { label: "Awake", unit: "h", decimals: 1, better: null, range: [0, 1440], about: "" },
  sleep_in_bed_min: { label: "In Bed", unit: "h", decimals: 1, better: null, range: [0, 1440], about: "" },
  weight_kg:        { label: "Weight", unit: "kg", decimals: 1, better: null, range: [25, 350], about: "Only if you turn on weight tracking. Never shared." },
  body_fat_pct:     { label: "Body Fat", unit: "%", decimals: 1, better: null, range: [2, 75], about: "Only if you turn on weight tracking. Never shared." },
};

export type MetricRow = { day: ISODate; metric: MetricKey; value: number };
export type Sample = { startDate: string; endDate: string; value: number; sourceName?: string; sleepState?: string };

const ok = (s: Sample) => Number.isFinite(s.value) && s.value >= 0;

/** Mean per local day, each sample weighted equally (spot readings like resting HR, HRV, SpO₂). */
export function dailyMean(samples: Sample[], metric: MetricKey): MetricRow[] {
  const by = new Map<ISODate, { s: number; n: number }>();
  for (const x of samples.filter(ok)) {
    const d = localDay(x.startDate);
    const cur = by.get(d) ?? { s: 0, n: 0 };
    by.set(d, { s: cur.s + x.value, n: cur.n + 1 });
  }
  return Array.from(by, ([day, { s, n }]) => ({ day, metric, value: s / n })).sort((a, b) => a.day.localeCompare(b.day));
}

/** The day's last reading (VO₂ max, weight, body fat). */
export function dailyLatest(samples: Sample[], metric: MetricKey): MetricRow[] {
  const by = new Map<ISODate, Sample>();
  for (const x of samples.filter(ok)) {
    const d = localDay(x.startDate);
    const cur = by.get(d);
    if (!cur || x.startDate > cur.startDate) by.set(d, x);
  }
  return Array.from(by, ([day, x]) => ({ day, metric, value: x.value })).sort((a, b) => a.day.localeCompare(b.day));
}

/** Total per local day (exercise minutes). */
export function dailySum(samples: Sample[], metric: MetricKey): MetricRow[] {
  const by = new Map<ISODate, number>();
  for (const x of samples.filter(ok)) {
    const d = localDay(x.startDate);
    by.set(d, (by.get(d) ?? 0) + x.value);
  }
  return Array.from(by, ([day, v]) => ({ day, metric, value: v })).sort((a, b) => a.day.localeCompare(b.day));
}

/** The night a sleep segment belongs to: the date you woke up (anything ending after 6 pm counts toward the next day). */
export function sleepDay(endIso: string): ISODate {
  return localDay(new Date(Date.parse(endIso) + 6 * 3600_000).toISOString());
}

/**
 * Sleep per night. Each source (watch, ring, phone) is totalled separately and
 * the one that recorded the most sleep wins, so overlapping sources aren't
 * added together.
 */
export function sleepNights(samples: Sample[]): MetricRow[] {
  type Tot = { asleep: number; deep: number; rem: number; core: number; awake: number; inBed: number; staged: boolean };
  const nights = new Map<ISODate, Map<string, Tot>>();
  for (const x of samples) {
    const mins = (Date.parse(x.endDate) - Date.parse(x.startDate)) / 60000;
    if (!Number.isFinite(mins) || mins <= 0 || mins > 1440) continue;
    const day = sleepDay(x.endDate);
    const src = x.sourceName ?? "unknown";
    const bySrc = nights.get(day) ?? new Map<string, Tot>();
    const t = bySrc.get(src) ?? { asleep: 0, deep: 0, rem: 0, core: 0, awake: 0, inBed: 0, staged: false };
    switch (x.sleepState) {
      case "deep": t.deep += mins; t.asleep += mins; t.staged = true; break;
      case "rem": t.rem += mins; t.asleep += mins; t.staged = true; break;
      case "light": t.core += mins; t.asleep += mins; t.staged = true; break;
      case "asleep": t.asleep += mins; break;
      case "awake": t.awake += mins; break;
      case "inBed": t.inBed += mins; break;
      default: break;
    }
    bySrc.set(src, t);
    nights.set(day, bySrc);
  }
  const out: MetricRow[] = [];
  for (const [day, bySrc] of Array.from(nights)) {
    const best = Array.from(bySrc.values()).sort((a, b) => b.asleep - a.asleep || b.inBed - a.inBed)[0];
    if (!best) continue;
    const push = (metric: MetricKey, v: number) => { if (v > 0) out.push({ day, metric, value: Math.round(v) }); };
    push("sleep_min", best.asleep);
    if (best.staged) { push("sleep_deep_min", best.deep); push("sleep_rem_min", best.rem); push("sleep_core_min", best.core); }
    push("sleep_awake_min", best.awake);
    push("sleep_in_bed_min", best.inBed);
  }
  return out.sort((a, b) => a.day.localeCompare(b.day) || a.metric.localeCompare(b.metric));
}

// ── Server-side check ──────────────────────────────────────────────────────

export const METRICS_MAX_ROWS = 3000;

/** Validate a batch from the phone. Out-of-range values are dropped, not stored. */
export function parseMetrics(body: unknown, latestDay: ISODate): { rows: MetricRow[]; dropped: number } {
  const list = (body as { rows?: unknown })?.rows;
  if (!Array.isArray(list)) throw new Error("Expected { rows: [...] }");
  if (list.length > METRICS_MAX_ROWS) throw new Error("Too many rows");
  const rows: MetricRow[] = [];
  let dropped = 0;
  for (const r of list) {
    const { day, metric, value } = (r ?? {}) as Record<string, unknown>;
    if (!isValidISODate(day) || !isMetric(metric) || typeof value !== "number" || !Number.isFinite(value) || day > latestDay) { dropped++; continue; }
    const [lo, hi] = METRIC_INFO[metric].range;
    if (value < lo || value > hi) { dropped++; continue; }
    rows.push({ day, metric, value: Math.round(value * 100) / 100 });
  }
  return { rows, dropped };
}

// ── Summaries ──────────────────────────────────────────────────────────────

export type Point = { day: ISODate; value: number };

const avg = (xs: number[]) => (xs.length ? xs.reduce((t, x) => t + x, 0) / xs.length : null);
const daysBack = (today: ISODate, n: number) => {
  const d = new Date(today + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

/**
 * Latest value, this week's average (last 7 days) and your normal (the 30
 * days before that), from the days that have data.
 */
export function summarize(points: Point[], today: ISODate) {
  const sorted = [...points].sort((a, b) => a.day.localeCompare(b.day));
  const latest = sorted.at(-1) ?? null;
  const recent = sorted.filter((p) => p.day > daysBack(today, 7) && p.day <= today).map((p) => p.value);
  const normal = sorted.filter((p) => p.day > daysBack(today, 37) && p.day <= daysBack(today, 7)).map((p) => p.value);
  const avg7 = avg(recent);
  const avg30 = avg(normal);
  const delta = avg7 != null && avg30 != null && normal.length >= 5 ? avg7 - avg30 : null;
  return { latest, avg7, avg30, delta, days7: recent.length };
}

/** A trailing average over the last `window` days that have data (smooths day-to-day weight swings). */
export function trailingAverage(points: Point[], window = 7): Point[] {
  const sorted = [...points].sort((a, b) => a.day.localeCompare(b.day));
  return sorted.map((p, i) => {
    const from = daysBack(p.day, window - 1);
    const xs = sorted.slice(0, i + 1).filter((q) => q.day >= from).map((q) => q.value);
    return { day: p.day, value: avg(xs)! };
  });
}

/** Display value: sleep minutes → hours; everything else as stored. */
export function display(metric: MetricKey, value: number, units: "imperial" | "metric" = "metric"): { value: string; unit: string } {
  const info = METRIC_INFO[metric];
  if (metric.startsWith("sleep_")) {
    const h = Math.floor(value / 60), m = Math.round(value % 60);
    return { value: m === 60 ? `${h + 1}h 0m` : `${h}h ${m}m`, unit: "" };
  }
  if (metric === "weight_kg" && units === "imperial") return { value: (value * 2.20462).toFixed(1), unit: "lb" };
  return { value: value.toFixed(info.decimals), unit: info.unit };
}

// ── Training against recovery ──────────────────────────────────────────────

export type WeekRow = {
  week: ISODate;              // Monday
  hours: number;              // training time logged that week
  sessions: number;
  restingHr: number | null;   // averages over the days that have data
  hrv: number | null;
  sleepMin: number | null;
};

/** Weekly training time next to that week's resting HR, HRV and sleep. */
export function weeklyTraining(
  activities: { started_at: string; duration_s: number | null }[],
  metrics: Partial<Record<MetricKey, Point[]>>,
  weeks: ISODate[],
  dayOf: (iso: string) => ISODate,
): WeekRow[] {
  const weekOf = (d: ISODate) => weeks.find((w, i) => d >= w && (i === weeks.length - 1 ? d < daysBack(w, -7) : d < weeks[i + 1])) ?? null;
  const rows = new Map<ISODate, WeekRow>(weeks.map((w) => [w, { week: w, hours: 0, sessions: 0, restingHr: null, hrv: null, sleepMin: null }]));
  for (const a of activities) {
    const w = weekOf(dayOf(a.started_at));
    if (!w) continue;
    const r = rows.get(w)!;
    r.sessions += 1;
    r.hours += (a.duration_s ?? 0) / 3600;
  }
  const fill = (key: MetricKey, field: "restingHr" | "hrv" | "sleepMin") => {
    const by = new Map<ISODate, number[]>();
    for (const p of metrics[key] ?? []) {
      const w = weekOf(p.day);
      if (w) by.set(w, [...(by.get(w) ?? []), p.value]);
    }
    for (const [w, xs] of Array.from(by)) rows.get(w)![field] = avg(xs);
  };
  fill("resting_hr", "restingHr");
  fill("hrv", "hrv");
  fill("sleep_min", "sleepMin");
  return weeks.map((w) => {
    const r = rows.get(w)!;
    return { ...r, hours: Math.round(r.hours * 10) / 10 };
  });
}

// ── Resting heart rate from overnight heart rate ───────────────────────────
// Rings such as Oura write sleep and minute-by-minute heart rate to Apple
// Health, but not a resting heart rate. Where Apple Health has none for a day,
// it's worked out the way Oura does: the lowest 5-minute average heart rate
// while asleep.

export type SleepWindow = { day: ISODate; start: string; end: string };
const ASLEEP = new Set(["asleep", "light", "deep", "rem"]);

/** Each night's time asleep (first to last asleep segment), from the source that recorded the most sleep. */
export function sleepWindows(samples: Sample[]): SleepWindow[] {
  const nights = new Map<ISODate, Map<string, { mins: number; start: string; end: string }>>();
  for (const x of samples) {
    if (!ASLEEP.has(x.sleepState ?? "")) continue;
    const mins = (Date.parse(x.endDate) - Date.parse(x.startDate)) / 60000;
    if (!Number.isFinite(mins) || mins <= 0 || mins > 1440) continue;
    const day = sleepDay(x.endDate);
    const src = x.sourceName ?? "unknown";
    const bySrc = nights.get(day) ?? new Map();
    const t = bySrc.get(src);
    bySrc.set(src, t
      ? { mins: t.mins + mins, start: x.startDate < t.start ? x.startDate : t.start, end: x.endDate > t.end ? x.endDate : t.end }
      : { mins, start: x.startDate, end: x.endDate });
    nights.set(day, bySrc);
  }
  return Array.from(nights, ([day, bySrc]) => {
    const best = Array.from(bySrc.values()).sort((a, b) => b.mins - a.mins)[0];
    return { day, start: best.start, end: best.end };
  }).sort((a, b) => a.day.localeCompare(b.day));
}

/**
 * Lowest 5-minute average heart rate within a sleep window. Needs at least an
 * hour of readings, and at least 3 readings in the 5 minutes, otherwise null.
 */
export function lowestFiveMinuteHr(hr: Sample[], window: { start: string; end: string }): number | null {
  const s = Date.parse(window.start), e = Date.parse(window.end);
  const pts = hr
    .map((x) => ({ t: Date.parse(x.startDate), v: x.value }))
    .filter((p) => Number.isFinite(p.t) && p.t >= s && p.t <= e && Number.isFinite(p.v) && p.v >= 25 && p.v <= 220)
    .sort((a, b) => a.t - b.t);
  if (pts.length < 2 || pts.at(-1)!.t - pts[0].t < 60 * 60_000) return null;
  let best: number | null = null;
  let j = 0, sum = 0;
  for (let i = 0; i < pts.length; i++) {
    while (j < pts.length && pts[j].t < pts[i].t + 5 * 60_000) { sum += pts[j].v; j++; }
    const n = j - i;
    if (n >= 3) {
      const m = sum / n;
      if (best == null || m < best) best = m;
    }
    sum -= pts[i].v;
  }
  return best == null ? null : Math.round(best);
}
