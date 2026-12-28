// Goals: athlete-set targets whose progress is always computed from logged
// activities. Pure helpers here; the database row shape is `Goal`.
import { addDays, addMonths, daysBetween, firstOfMonth, mondayOf, todayIn, type ISODate } from "@/lib/plan/dates";
import { rangeTotals, type ActivityInput, type SegmentInput } from "@/lib/stats/monthly";
import { metresToMiles, metresToYards, milesToMetres, yardsToMetres } from "@/lib/units";
import type { UnitSystem } from "@/lib/preferences";

export type GoalSport = "swim" | "bike" | "run" | "strength" | "any";
export type GoalMetric = "distance" | "sessions" | "duration";
export type GoalPeriod = "week" | "month" | "year" | "custom";

export interface Goal {
  id: string;
  title: string | null;
  sport: GoalSport;
  metric: GoalMetric;
  period: GoalPeriod;
  target: number;            // metres | count | seconds
  starts_on: ISODate | null;
  ends_on: ISODate | null;
  status: "active" | "archived";
}
export const GOAL_COLUMNS = "id, title, sport, metric, period, target, starts_on, ends_on, status";

export const SPORT_LABEL: Record<GoalSport, string> = {
  swim: "Swim", bike: "Bike", run: "Run", strength: "Strength", any: "Any training",
};

/** The dates the goal is measured over, as of `today`. */
export function goalRange(g: Pick<Goal, "period" | "starts_on" | "ends_on">, today: ISODate): { from: ISODate; to: ISODate } {
  switch (g.period) {
    case "week": { const from = mondayOf(today); return { from, to: addDays(from, 6) }; }
    case "month": { const from = firstOfMonth(today); return { from, to: addDays(addMonths(from, 1), -1) }; }
    case "year": return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
    default: return { from: g.starts_on ?? today, to: g.ends_on ?? today };
  }
}

/**
 * Is it time to ask about this goal again? A repeating goal is due once a new
 * week, month or year has started since it was last set (`updated_at`: creating,
 * editing, restoring or repeating it all count). A dated goal is due after its end date.
 */
export function goalDue(g: Pick<Goal, "period" | "starts_on" | "ends_on"> & { updated_at: string }, tz: string, today: ISODate): boolean {
  if (g.period === "custom") return !!g.ends_on && today > g.ends_on;
  return todayIn(tz, new Date(g.updated_at)) < goalRange(g, today).from;
}

/** The time frame that just finished: last week, last month, last year, or the goal's own dates. */
export function finishedRange(g: Pick<Goal, "period" | "starts_on" | "ends_on">, today: ISODate): { from: ISODate; to: ISODate } {
  if (g.period === "custom") return goalRange(g, today);
  return goalRange(g, addDays(goalRange(g, today).from, -1));
}

/** Dates for repeating a dated goal: the same number of days, starting today. */
export function repeatDates(g: Pick<Goal, "starts_on" | "ends_on">, today: ISODate): { starts_on: ISODate; ends_on: ISODate } {
  return { starts_on: today, ends_on: addDays(today, daysBetween(g.starts_on ?? today, g.ends_on ?? today)) };
}

export interface GoalProgress {
  value: number;             // same unit as target
  fraction: number;          // 0..1+ of target
  expected: number;          // 0..1 share of the period elapsed (for "on track")
  done: boolean;
  from: ISODate;
  to: ISODate;
  daysLeft: number;
}

export function goalProgress(
  g: Goal,
  activities: ActivityInput[],
  segments: SegmentInput[],
  tz: string,
  today: ISODate,
): GoalProgress {
  const { from, to } = goalRange(g, today);
  const t = rangeTotals(activities, segments, tz, from, to);
  let value = 0;
  if (g.metric === "distance") {
    value = g.sport === "swim" || g.sport === "bike" || g.sport === "run" ? t.sports[g.sport].metres ?? 0 : 0;
  } else if (g.metric === "sessions") {
    value = g.sport === "any" ? t.count : g.sport === "strength" ? t.strength : t.sports[g.sport].sessions;
  } else {
    value = g.sport === "any" ? t.seconds : g.sport === "strength" ? t.strengthSeconds : t.sports[g.sport].seconds;
  }
  const total = daysBetween(from, to) + 1;
  const elapsed = today < from ? 0 : today > to ? total : daysBetween(from, today) + 1;
  return {
    value,
    fraction: value / g.target,
    expected: elapsed / total,
    done: value >= g.target,
    from, to,
    daysLeft: today > to ? 0 : daysBetween(today, to),
  };
}

// ── Units ───────────────────────────────────────────────────────────────────
/** Unit a distance goal is entered/shown in. */
export function distanceUnit(sport: GoalSport, units: UnitSystem): "yd" | "m" | "mi" | "km" {
  if (sport === "swim") return units === "imperial" ? "yd" : "m";
  return units === "imperial" ? "mi" : "km";
}
export function toMetres(v: number, unit: string): number {
  if (unit === "mi") return milesToMetres(v);
  if (unit === "km") return v * 1000;
  if (unit === "yd") return yardsToMetres(v);
  return v;
}
export function fromMetres(m: number, unit: string): number {
  if (unit === "mi") return metresToMiles(m);
  if (unit === "km") return m / 1000;
  if (unit === "yd") return metresToYards(m);
  return m;
}

/** Unit a goal's target is typed in. */
export function goalUnit(g: Pick<Goal, "sport" | "metric">, units: UnitSystem): string {
  return g.metric === "distance" ? distanceUnit(g.sport, units) : g.metric === "duration" ? "hours" : "sessions";
}
/** The stored target as a number in the unit it's typed in. */
export function goalAmount(g: Pick<Goal, "sport" | "metric" | "target">, units: UnitSystem): string {
  if (g.metric === "distance") {
    const u = distanceUnit(g.sport, units);
    const v = fromMetres(g.target, u);
    return String(u === "yd" || u === "m" ? Math.round(v) : Math.round(v * 10) / 10);
  }
  if (g.metric === "duration") return String(Math.round((g.target / 3600) * 100) / 100);
  return String(g.target);
}
/** A typed amount as a stored target (metres, seconds or a count). */
export function toTarget(metric: GoalMetric, amount: number, unit: string): number {
  if (metric === "distance") return toMetres(amount, unit);
  if (metric === "duration") return Math.round(amount * 3600); // entered in hours
  return Math.round(amount);
}

/** "24.3 mi", "3 sessions", "4h 30m" — a goal-unit value for display. */
export function formatGoalValue(g: Pick<Goal, "sport" | "metric">, v: number, units: UnitSystem): string {
  if (g.metric === "distance") {
    const u = distanceUnit(g.sport, units);
    const x = fromMetres(v, u);
    return `${u === "yd" || u === "m" ? Math.round(x).toLocaleString("en-US") : x.toFixed(1)} ${u}`;
  }
  if (g.metric === "sessions") return `${v} ${v === 1 ? "session" : "sessions"}`;
  const h = Math.floor(v / 3600), m = Math.round((v % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}

const PERIOD_TEXT: Record<GoalPeriod, string> = { week: "a week", month: "a month", year: "this year", custom: "" };

/** "Run 60.0 mi a month" unless the athlete named it. */
export function goalTitle(g: Goal, units: UnitSystem): string {
  if (g.title?.trim()) return g.title.trim();
  const what = g.metric === "sessions" && g.sport === "any" ? "Train" : SPORT_LABEL[g.sport];
  const period = g.period === "custom" ? `by ${g.ends_on}` : PERIOD_TEXT[g.period];
  return `${what} ${formatGoalValue(g, g.target, units)} ${period}`.trim();
}

/** Short label for the goal's time frame: "Monthly · Dec", "Weekly · Dec 14–20", "2026", "Jan 1 – Mar 31". */
export function periodLabel(g: Pick<Goal, "period" | "starts_on" | "ends_on">, today: ISODate): string {
  const { from, to } = goalRange(g, today);
  const fmt = (d: ISODate, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { ...o, timeZone: "UTC" });
  if (g.period === "month") return `Monthly · ${fmt(from, { month: "short" })}`;
  if (g.period === "week") {
    const sameMonth = from.slice(0, 7) === to.slice(0, 7);
    return `Weekly · ${fmt(from, { month: "short", day: "numeric" })}–${sameMonth ? fmt(to, { day: "numeric" }) : fmt(to, { month: "short", day: "numeric" })}`;
  }
  if (g.period === "year") return `Yearly · ${from.slice(0, 4)}`;
  return `${fmt(from, { month: "short", day: "numeric" })} – ${fmt(to, { month: "short", day: "numeric", year: "numeric" })}`;
}
