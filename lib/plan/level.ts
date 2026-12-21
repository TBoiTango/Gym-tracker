// Changing the level of a plan that is already running. Pure functions: work
// out which weeks can still change, where each one sits on the calendar now,
// and what the plan looks like at the other level. Finished workouts, the
// current week, dates, blocks and the athlete's own added workouts all stay.
import { addDays, daysBetween, mondayOf, weekdayIndex, type ISODate } from "./dates";
import { workoutRow, type WorkoutInsert } from "@/lib/templates/build";
import type { TemplateWeek } from "@/lib/templates/types";
import { fittedWeeks, getCatalogPlan, LEVEL_LABEL, LEVELS, weekMinutes, type CatalogPlan, type Level } from "@/lib/templates/catalog";
import { hybridKey, hybridWeek, parseHybridKey, type HybridStyle } from "@/lib/templates/catalog/just-hybrid";
import type { Units } from "@/lib/templates/catalog/common";

export type LeveledPlan =
  | { kind: "catalog"; plan: CatalogPlan; level: Level }
  | { kind: "hybrid"; style: HybridStyle; level: Level };

/** The built-in plan and level behind a template key, or null for imported and personal plans. */
export function parseLeveled(key: string | null | undefined): LeveledPlan | null {
  const hy = parseHybridKey(key);
  if (hy) return { kind: "hybrid", ...hy };
  const m = /^catalog:([^:]+):([^:]+)$/.exec(key ?? "");
  const plan = m && getCatalogPlan(m[1]);
  return plan && (LEVELS as string[]).includes(m![2]) ? { kind: "catalog", plan, level: m![2] as Level } : null;
}

export const keyAtLevel = (p: LeveledPlan, level: Level) =>
  p.kind === "hybrid" ? hybridKey(p.style, level) : `catalog:${p.plan.key}:${level}`;

/** "Marathon · Foundation" → "Marathon · Advanced". A name the athlete chose is left alone. */
export const nameAtLevel = (name: string, level: Level) =>
  name.replace(/ · (Foundation|Beginner|Intermediate|Advanced)$/, ` · ${LEVEL_LABEL[level]}`);

export type ExistingWorkout = {
  id: string; plan_week: number | null; scheduled_date: ISODate; discipline: string; status: string; sort: number;
};

type Slot = { week: number; monday: ISODate };

/**
 * Where each plan week sits on the calendar. Found from the workouts
 * themselves, so shifted and repeated weeks are handled: every workout says
 * "my week starts on date − day", and the most common answer wins.
 */
function findSlots(rows: ExistingWorkout[], old: TemplateWeek[]): Slot[] {
  const slots: Slot[] = [];
  for (const wk of old) {
    const mine = rows.filter((r) => r.plan_week === wk.week);
    const count = (monday: (r: ExistingWorkout) => ISODate) => {
      const votes = new Map<ISODate, number>();
      for (const r of mine) votes.set(monday(r), (votes.get(monday(r)) ?? 0) + 1);
      return Array.from(votes).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    };
    let ranked = count((r) => {
      const t = wk.workouts[r.sort];
      return t ? addDays(r.scheduled_date, -t.day) : mondayOf(r.scheduled_date);
    });
    // The athlete rearranged most of this week, so days say little: go by calendar week.
    if (ranked.length && ranked[0][1] * 2 < mine.length) ranked = count((r) => mondayOf(r.scheduled_date));
    if (!ranked.length) continue;
    const [top, n] = ranked[0];
    slots.push({ week: wk.week, monday: top });
    // The same week again, whole weeks apart: a repeated week.
    for (const [monday, k] of ranked.slice(1)) {
      const apart = daysBetween(top, monday);
      if (k > 1 && k >= n / 2 && apart !== 0 && apart % 7 === 0) slots.push({ week: wk.week, monday });
    }
  }
  return slots.sort((a, b) => a.monday.localeCompare(b.monday));
}

export type LevelInput = {
  parsed: LeveledPlan;
  to: Level;
  startDate: ISODate;
  raceName: string | null;
  raceDate: ISODate | null;
  weekLabels: { week_number: number; label: string | null }[];
  workouts: ExistingWorkout[];
  /** Workouts set aside by a time-off block. */
  setAside: ExistingWorkout[];
  /** Time off that pushed the plan back: nothing is scheduled in these dates. */
  pushedOff?: { start_date: ISODate; end_date: ISODate; push_days: number }[];
  today: ISODate;
  units: Units;
};

export type LevelChange = {
  from: ISODate;                 // first Monday that changes
  firstWeek: number;
  rows: WorkoutInsert[];
  removeIds: string[];           // unfinished workouts being replaced
  dropSetAside: string[];        // set-aside workouts being replaced
  hours: { monday: ISODate; hours: number }[];
  compare: { label: string; before: { hours: number; sessions: number }; after: { hours: number; sessions: number } }[];
  /** How much bigger the first normal week is, as a fraction (0.3 = 30% more). */
  jump: number;
  preview: { first: TemplateWeek; biggest: TemplateWeek };
};

const half = (m: number) => Math.round(m / 30) / 2;
const isEvent = (t: string) => /^(Race day|Goal event):/.test(t);
const training = (w: TemplateWeek) => weekMinutes({ ...w, workouts: w.workouts.filter((x) => !isEvent(x.title)) });
const size = (w: TemplateWeek) => ({ hours: half(training(w)), sessions: w.workouts.filter((x) => x.required).length });

export function planLevelChange(i: LevelInput): LevelChange | { error: string } {
  const total = Math.max(0, ...i.weekLabels.map((w) => w.week_number));
  const all = [...i.workouts, ...i.setAside].filter((w) => w.plan_week != null);
  if (!total || !all.length) return { error: "This plan has no upcoming weeks to change." };

  const p = i.parsed;
  const easing = i.weekLabels.filter((w) => /^(taper|race week)$/i.test(w.label ?? "")).length;
  const at = (level: Level): TemplateWeek[] => {
    if (p.kind === "hybrid") return Array.from({ length: total }, (_, n) => hybridWeek(p.style, level, i.units, n + 1));
    const strength = !p.plan.strengthOptional || all.some((w) => w.discipline === "strength");
    return fittedWeeks(p.plan, { level, strength, units: i.units, taper: easing || undefined }, total,
      i.raceDate ? weekdayIndex(i.raceDate) : 6, i.raceDate ? i.raceName || p.plan.raceName : null);
  };
  const before = at(p.level);
  const after = at(i.to);

  let slots = findSlots(all, before);
  // Race week always ends on the race, even if the date was edited since.
  if (p.kind === "catalog" && i.raceDate) {
    slots = slots.map((s) => {
      const m = mondayOf(i.raceDate!);
      return s.week === total && Math.abs(daysBetween(s.monday, m)) < 7 ? { ...s, monday: m } : s;
    });
  }
  // Only whole weeks still ahead (this week counts on its first day).
  const open = slots.filter((s) => s.monday >= i.today);
  if (!open.length) return { error: "There are no full weeks left in this plan to change." };
  if (p.kind === "catalog" && open[0].week > total - easing) {
    return { error: "You're about to start your taper. Changing level now wouldn't help your race, so keep the plan as it is." };
  }

  // The week on the calendar each existing workout belongs to.
  const slotOf = (w: ExistingWorkout) => {
    const day = before[w.plan_week! - 1]?.workouts[w.sort]?.day ?? weekdayIndex(w.scheduled_date);
    return slots.filter((s) => s.week === w.plan_week)
      .sort((a, b) => Math.abs(daysBetween(addDays(a.monday, day), w.scheduled_date)) - Math.abs(daysBetween(addDays(b.monday, day), w.scheduled_date)))[0];
  };
  const replaced = (w: ExistingWorkout) => {
    const s = w.plan_week != null && w.status === "planned" ? slotOf(w) : undefined;
    return !!s && open.includes(s);
  };

  const rows: WorkoutInsert[] = [];
  for (const s of open) {
    // Something in this week was already done early: don't ask for it twice.
    const finished = i.workouts.filter((w) => w.plan_week === s.week && w.status !== "planned" && slotOf(w) === s).map((w) => w.discipline);
    after[s.week - 1].workouts.forEach((wo, sort) => {
      const k = finished.indexOf(wo.discipline);
      if (k >= 0) { finished.splice(k, 1); return; }
      let date = addDays(s.monday, wo.day);
      const off = i.pushedOff?.find((b) => b.start_date <= date && date <= b.end_date);
      if (off) date = addDays(date, off.push_days);
      if (date < i.startDate) return;
      rows.push(workoutRow(wo, sort, s.week, date));
    });
  }

  const ahead = open.map((s) => ({ before: before[s.week - 1], after: after[s.week - 1] }));
  const byHours = (k: "before" | "after") => ahead.reduce((a, b) => (training(b[k]) > training(a[k]) ? b : a))[k];
  const normal = ahead.find((w) => !w.after.is_recovery) ?? ahead[0];
  return {
    from: open[0].monday,
    firstWeek: open[0].week,
    rows,
    removeIds: i.workouts.filter(replaced).map((w) => w.id),
    dropSetAside: i.setAside.filter(replaced).map((w) => w.id),
    hours: open.map((s) => ({ monday: s.monday, hours: half(training(after[s.week - 1])) })),
    compare: [
      { label: "First New Week", before: size(ahead[0].before), after: size(ahead[0].after) },
      { label: "Biggest Week Ahead", before: size(byHours("before")), after: size(byHours("after")) },
    ],
    jump: training(normal.before) ? training(normal.after) / training(normal.before) - 1 : 0,
    preview: { first: ahead[0].after, biggest: byHours("after") },
  };
}
