// Workout Buddy plan file — version 1.
//
// A plan file is plain JSON describing a training plan in weeks, so it can be
// shared, written by hand (or by an AI/coach) and imported with any start date.
// Spec: docs/plan-format.md · JSON Schema: public/schemas/workout-buddy-plan-v1.json
//
// This module is pure: it parses and validates untrusted input and never
// touches the database. The server re-parses everything it receives.
import { addDays, addMonths, firstOfMonth, isValidISODate, mondayOf, type ISODate } from "@/lib/plan/dates";
import { swimTotal, type SwimSegment } from "@/lib/plan/swim";
import type { PlanDiscipline, PlanTemplate, TemplateWeek, TemplateWorkout, WorkoutSteps } from "@/lib/templates/types";
import type { Exercise } from "@/types";

export const PLAN_FORMAT = "workout-buddy.plan";
export const PLAN_VERSION = 1;
export const MAX_PLAN_BYTES = 900_000;

export interface Issue { path: string; message: string }

export interface FilePhase {
  name: string;
  start_week?: number; end_week?: number;
  start_date?: ISODate; end_date?: ISODate;
  hours_min?: number; hours_max?: number; notes?: string;
}

export interface FileMilestone {
  month?: ISODate;        // first day of a calendar month
  month_offset?: number;  // 0 = the month the plan starts
  discipline: "swim" | "bike" | "run";
  target_text: string;
  target_metres?: number;
  target_seconds?: number;
}

export interface PlanFile {
  name: string;
  description?: string;
  race?: { name: string; date: ISODate; provisional: boolean };
  weeks: TemplateWeek[];
  phases: FilePhase[];
  milestones: FileMilestone[];
}

export type ParseResult =
  | { ok: true; plan: PlanFile; warnings: Issue[] }
  | { ok: false; errors: Issue[]; warnings: Issue[] };

const DISCIPLINES: PlanDiscipline[] = ["swim", "bike", "run", "strength", "brick", "recovery", "other"];
const ENVIRONMENTS = ["indoor", "outdoor", "pool", "open_water"] as const;
const DAY_NAMES: Record<string, number> = {
  mon: 0, monday: 0, tue: 1, tues: 1, tuesday: 1, wed: 2, wednesday: 2, thu: 3, thur: 3, thurs: 3, thursday: 3,
  fri: 4, friday: 4, sat: 5, saturday: 5, sun: 6, sunday: 6,
};
const UNIT_METRES: Record<string, number> = {
  m: 1, meter: 1, meters: 1, metre: 1, metres: 1, km: 1000, mi: 1609.344, mile: 1609.344, miles: 1609.344,
  yd: 0.9144, yard: 0.9144, yards: 0.9144,
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** Collects problems while walking the file. */
class Checker {
  errors: Issue[] = [];
  warnings: Issue[] = [];
  err(path: string, message: string) { if (this.errors.length < 50) this.errors.push({ path, message }); }
  warn(path: string, message: string) { if (this.warnings.length < 50) this.warnings.push({ path, message }); }

  unknownKeys(o: Obj, path: string, allowed: string[]) {
    for (const k of Object.keys(o)) if (!allowed.includes(k)) this.warn(`${path}.${k}`, "Unknown field, ignored.");
  }

  str(o: Obj, key: string, path: string, max: number, required = false): string | undefined {
    const v = o[key];
    if (v == null || v === "") {
      if (required) this.err(`${path}.${key}`, "Required.");
      return undefined;
    }
    if (typeof v !== "string") { this.err(`${path}.${key}`, "Must be text."); return undefined; }
    const t = v.trim();
    if (t.length > max) { this.err(`${path}.${key}`, `Must be ${max} characters or fewer.`); return undefined; }
    if (!t && required) { this.err(`${path}.${key}`, "Required."); return undefined; }
    return t || undefined;
  }

  num(o: Obj, key: string, path: string, min: number, max: number, opts: { int?: boolean; required?: boolean } = {}): number | undefined {
    const v = o[key];
    if (v == null || v === "") {
      if (opts.required) this.err(`${path}.${key}`, "Required.");
      return undefined;
    }
    const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
    if (typeof n !== "number" || !Number.isFinite(n)) { this.err(`${path}.${key}`, "Must be a number."); return undefined; }
    if (opts.int && !Number.isInteger(n)) { this.err(`${path}.${key}`, "Must be a whole number."); return undefined; }
    if (n < min || n > max) { this.err(`${path}.${key}`, `Must be between ${min} and ${max}.`); return undefined; }
    return n;
  }

  bool(o: Obj, key: string, path: string, fallback: boolean): boolean {
    const v = o[key];
    if (v == null) return fallback;
    if (typeof v !== "boolean") { this.err(`${path}.${key}`, "Must be true or false."); return fallback; }
    return v;
  }

  date(o: Obj, key: string, path: string, required = false): ISODate | undefined {
    const v = o[key];
    if (v == null || v === "") { if (required) this.err(`${path}.${key}`, "Required."); return undefined; }
    if (!isValidISODate(v)) { this.err(`${path}.${key}`, "Must be a date like 2027-03-15."); return undefined; }
    return v;
  }

  list(o: Obj, key: string, path: string, max: number): unknown[] {
    const v = o[key];
    if (v == null) return [];
    if (!Array.isArray(v)) { this.err(`${path}.${key}`, "Must be a list."); return []; }
    if (v.length > max) { this.err(`${path}.${key}`, `At most ${max} items.`); return v.slice(0, max); }
    return v;
  }
}

// ── Distances ───────────────────────────────────────────────────────────────
function distance(c: Checker, o: Obj, path: string): number | undefined {
  if (o.distance_m != null) return c.num(o, "distance_m", path, 0, 1_000_000);
  if (o.distance == null) return undefined;
  const d = o.distance;
  if (!isObj(d)) { c.err(`${path}.distance`, 'Use { "value": 5, "unit": "mi" } or distance_m.'); return undefined; }
  const value = c.num(d, "value", `${path}.distance`, 0, 1_000_000, { required: true });
  const unit = typeof d.unit === "string" ? UNIT_METRES[d.unit.trim().toLowerCase()] : undefined;
  if (unit == null) { c.err(`${path}.distance.unit`, "Use m, km, mi or yd."); return undefined; }
  return value == null ? undefined : Math.round(value * unit * 100) / 100;
}

// ── Steps ───────────────────────────────────────────────────────────────────
function steps(c: Checker, raw: unknown, discipline: PlanDiscipline, path: string): WorkoutSteps | undefined {
  if (raw == null) return undefined;
  if (!isObj(raw)) { c.err(path, "Must be an object."); return undefined; }
  const kind = raw.kind;
  const expected = discipline === "swim" ? "swim" : discipline === "strength" ? "strength" : discipline === "brick" ? "brick" : null;
  if (kind !== expected) {
    c.warn(path, `Steps of kind "${String(kind)}" don't apply to a ${discipline} workout, ignored.`);
    return undefined;
  }
  if (kind === "swim") {
    c.unknownKeys(raw, path, ["kind", "pool_length_m", "unit", "segments"]);
    const segments: SwimSegment[] = [];
    c.list(raw, "segments", path, 50).forEach((s, i) => {
      const p = `${path}.segments[${i}]`;
      if (!isObj(s)) { c.err(p, "Must be an object."); return; }
      const label = c.str(s, "label", p, 80, true);
      const reps = c.num(s, "reps", p, 1, 100, { int: true, required: true });
      const dist = c.num(s, "distance_m", p, 1, 10_000, { required: true });
      const rest = c.num(s, "rest_s", p, 0, 900, { int: true });
      const stroke = c.str(s, "stroke", p, 40);
      if (label && reps != null && dist != null) segments.push({ label, reps, distance_m: dist, ...(rest != null && { rest_s: rest }), ...(stroke && { stroke }) });
    });
    if (segments.length === 0) { c.err(`${path}.segments`, "Add at least one segment."); return undefined; }
    const pool = c.num(raw, "pool_length_m", path, 10, 100);
    if (raw.unit != null && raw.unit !== "m" && raw.unit !== "yd") c.err(`${path}.unit`, 'Must be "m" or "yd".');
    const unit = raw.unit === "yd" || raw.unit === "m" ? raw.unit : undefined;
    return { kind: "swim", ...(pool != null && { pool_length_m: pool }), ...(unit && { unit }), segments };
  }
  if (kind === "strength") {
    c.unknownKeys(raw, path, ["kind", "muscle_focus", "exercises"]);
    const exercises: Exercise[] = [];
    c.list(raw, "exercises", path, 20).forEach((e, i) => {
      const p = `${path}.exercises[${i}]`;
      if (!isObj(e)) { c.err(p, "Must be an object."); return; }
      const name = c.str(e, "name", p, 80, true);
      const sets = c.num(e, "sets", p, 1, 20, { int: true, required: true });
      const reps = typeof e.rep_range === "number" ? String(e.rep_range) : c.str(e, "rep_range", p, 20, true);
      const rest = c.num(e, "rest_seconds", p, 0, 900, { int: true }) ?? 90;
      const note = c.str(e, "coaching_note", p, 300) ?? "";
      if (name && sets != null && reps) exercises.push({ name, sets, rep_range: reps, rest_seconds: rest, coaching_note: note });
    });
    if (exercises.length === 0) { c.err(`${path}.exercises`, "Add at least one exercise."); return undefined; }
    return { kind: "strength", muscle_focus: c.str(raw, "muscle_focus", path, 120) ?? "", exercises };
  }
  // brick
  c.unknownKeys(raw, path, ["kind", "legs"]);
  const legs: { type: "bike" | "run"; duration_s?: number; distance_m?: number }[] = [];
  c.list(raw, "legs", path, 6).forEach((l, i) => {
    const p = `${path}.legs[${i}]`;
    if (!isObj(l)) { c.err(p, "Must be an object."); return; }
    if (l.type !== "bike" && l.type !== "run") { c.err(`${p}.type`, 'Must be "bike" or "run".'); return; }
    const dur = c.num(l, "duration_s", p, 0, 86_400, { int: true });
    const dist = distance(c, l, p);
    legs.push({ type: l.type, ...(dur != null && { duration_s: dur }), ...(dist != null && { distance_m: dist }) });
  });
  if (legs.length === 0) { c.err(`${path}.legs`, "Add at least one leg."); return undefined; }
  return { kind: "brick", legs };
}

// ── Workouts / weeks ────────────────────────────────────────────────────────
function workout(c: Checker, raw: unknown, path: string): TemplateWorkout | undefined {
  if (!isObj(raw)) { c.err(path, "Must be an object."); return undefined; }
  c.unknownKeys(raw, path, ["day", "discipline", "title", "instructions", "duration_min", "distance_m", "distance", "intensity", "environment", "required", "steps"]);

  let day: number | undefined;
  if (typeof raw.day === "string") {
    day = DAY_NAMES[raw.day.trim().toLowerCase()];
    if (day == null) c.err(`${path}.day`, "Use 0–6 (Monday = 0) or a day name like \"Tue\".");
  } else {
    day = c.num(raw, "day", path, 0, 6, { int: true, required: true });
  }

  const discipline = raw.discipline as PlanDiscipline;
  if (!DISCIPLINES.includes(discipline)) {
    c.err(`${path}.discipline`, `Must be one of ${DISCIPLINES.join(", ")}.`);
    return undefined;
  }
  const title = c.str(raw, "title", path, 80, true);
  const env = raw.environment;
  if (env != null && !ENVIRONMENTS.includes(env as (typeof ENVIRONMENTS)[number])) {
    c.err(`${path}.environment`, `Must be one of ${ENVIRONMENTS.join(", ")}.`);
  }
  let distance_m = distance(c, raw, path);
  const st = steps(c, raw.steps, discipline, `${path}.steps`);
  if (st?.kind === "swim") {
    const total = swimTotal(st.segments);
    if (distance_m == null) distance_m = total;
    else if (Math.abs(distance_m - total) > 1) c.warn(`${path}.distance_m`, `Swim sets add up to ${total} m but the workout says ${distance_m} m; using the sets.`);
    distance_m = total;
  }
  if (day == null || !title) return undefined;

  const w: TemplateWorkout = {
    day, discipline, title,
    required: c.bool(raw, "required", path, true),
  };
  const instructions = c.str(raw, "instructions", path, 2000);
  const duration = c.num(raw, "duration_min", path, 0, 1440);
  const intensity = c.str(raw, "intensity", path, 120);
  if (instructions) w.instructions = instructions;
  if (duration != null) w.duration_min = Math.round(duration);
  if (distance_m != null) w.distance_m = distance_m;
  if (intensity) w.intensity = intensity;
  if (env != null && ENVIRONMENTS.includes(env as (typeof ENVIRONMENTS)[number])) w.environment = env as TemplateWorkout["environment"];
  if (st) w.steps = st;
  return w;
}

function parseObject(c: Checker, root: unknown): PlanFile | undefined {
  if (!isObj(root)) { c.err("$", "The file must be a JSON object."); return undefined; }
  c.unknownKeys(root, "$", ["$schema", "format", "version", "name", "description", "race", "weeks", "phases", "milestones"]);
  if (root.format == null) c.warn("$.format", `Missing "format": "${PLAN_FORMAT}" — assuming a Workout Buddy plan.`);
  else if (root.format !== PLAN_FORMAT) c.err("$.format", `Must be "${PLAN_FORMAT}".`);
  if (root.version == null) c.warn("$.version", "Missing version — assuming 1.");
  else if (root.version !== PLAN_VERSION) c.err("$.version", `This app reads version ${PLAN_VERSION} plan files.`);

  const name = c.str(root, "name", "$", 80, true);
  const description = c.str(root, "description", "$", 500);

  let race: PlanFile["race"];
  if (root.race != null) {
    if (!isObj(root.race)) c.err("$.race", "Must be an object.");
    else {
      const rn = c.str(root.race, "name", "$.race", 80, true);
      const rd = c.date(root.race, "date", "$.race", true);
      if (rn && rd) race = { name: rn, date: rd, provisional: c.bool(root.race, "provisional", "$.race", false) };
    }
  }

  const weeks: TemplateWeek[] = [];
  const seen = new Set<number>();
  const rawWeeks = c.list(root, "weeks", "$", 104);
  if (rawWeeks.length === 0) c.err("$.weeks", "Add at least one week.");
  rawWeeks.forEach((rw, i) => {
    const p = `$.weeks[${i}]`;
    if (!isObj(rw)) { c.err(p, "Must be an object."); return; }
    c.unknownKeys(rw, p, ["week", "label", "is_recovery", "notes", "workouts"]);
    const week = rw.week == null ? i + 1 : c.num(rw, "week", p, 1, 104, { int: true });
    if (week == null) return;
    if (seen.has(week)) { c.err(`${p}.week`, `Week ${week} appears twice.`); return; }
    seen.add(week);
    const workouts = c.list(rw, "workouts", p, 21)
      .map((w, j) => workout(c, w, `${p}.workouts[${j}]`))
      .filter((w): w is TemplateWorkout => !!w);
    const wk: TemplateWeek = { week, workouts };
    const label = c.str(rw, "label", p, 60);
    const notes = c.str(rw, "notes", p, 500);
    if (label) wk.label = label;
    if (notes) wk.notes = notes;
    if (rw.is_recovery != null) wk.is_recovery = c.bool(rw, "is_recovery", p, false);
    weeks.push(wk);
  });
  weeks.sort((a, b) => a.week - b.week);

  const phases: FilePhase[] = [];
  c.list(root, "phases", "$", 20).forEach((rp, i) => {
    const p = `$.phases[${i}]`;
    if (!isObj(rp)) { c.err(p, "Must be an object."); return; }
    c.unknownKeys(rp, p, ["name", "start_week", "end_week", "start_date", "end_date", "hours_min", "hours_max", "notes"]);
    const pname = c.str(rp, "name", p, 60, true);
    const ph: FilePhase = { name: pname ?? "" };
    if (rp.start_week != null || rp.end_week != null) {
      ph.start_week = c.num(rp, "start_week", p, 1, 104, { int: true, required: true });
      ph.end_week = c.num(rp, "end_week", p, 1, 104, { int: true, required: true });
      if (ph.start_week != null && ph.end_week != null && ph.end_week < ph.start_week) c.err(`${p}.end_week`, "Must be on or after start_week.");
    } else {
      ph.start_date = c.date(rp, "start_date", p, true);
      ph.end_date = c.date(rp, "end_date", p, true);
      if (ph.start_date && ph.end_date && ph.end_date < ph.start_date) c.err(`${p}.end_date`, "Must be on or after start_date.");
    }
    const hmin = c.num(rp, "hours_min", p, 0, 40);
    const hmax = c.num(rp, "hours_max", p, 0, 40);
    const notes = c.str(rp, "notes", p, 300);
    if (hmin != null) ph.hours_min = hmin;
    if (hmax != null) ph.hours_max = hmax;
    if (notes) ph.notes = notes;
    if (pname) phases.push(ph);
  });

  const milestones: FileMilestone[] = [];
  c.list(root, "milestones", "$", 120).forEach((rm, i) => {
    const p = `$.milestones[${i}]`;
    if (!isObj(rm)) { c.err(p, "Must be an object."); return; }
    c.unknownKeys(rm, p, ["month", "month_offset", "discipline", "target_text", "target_metres", "target_seconds"]);
    if (rm.discipline !== "swim" && rm.discipline !== "bike" && rm.discipline !== "run") {
      c.err(`${p}.discipline`, 'Must be "swim", "bike" or "run".');
      return;
    }
    const text = c.str(rm, "target_text", p, 60, true);
    const m: FileMilestone = { discipline: rm.discipline, target_text: text ?? "" };
    if (rm.month_offset != null) {
      m.month_offset = c.num(rm, "month_offset", p, 0, 36, { int: true });
    } else if (typeof rm.month === "string" && /^\d{4}-\d{2}(-01)?$/.test(rm.month) && isValidISODate(rm.month.slice(0, 7) + "-01")) {
      m.month = rm.month.slice(0, 7) + "-01";
    } else {
      c.err(`${p}.month`, 'Give "month": "2027-03" or "month_offset": 2.');
      return;
    }
    const tm = c.num(rm, "target_metres", p, 0, 1_000_000);
    const ts = c.num(rm, "target_seconds", p, 0, 172_800, { int: true });
    if (tm != null) m.target_metres = tm;
    if (ts != null) m.target_seconds = ts;
    if (text) milestones.push(m);
  });

  if (!name) return undefined;
  return { name, ...(description && { description }), ...(race && { race }), weeks, phases, milestones };
}

/** Parse plan file text (or an already-parsed object). Never throws. */
export function parsePlanFile(input: string | unknown): ParseResult {
  const c = new Checker();
  let root: unknown = input;
  if (typeof input === "string") {
    if (input.length > MAX_PLAN_BYTES) return { ok: false, errors: [{ path: "$", message: "The file is too large (limit 900 KB)." }], warnings: [] };
    if (!input.trim()) return { ok: false, errors: [{ path: "$", message: "Paste a plan or choose a file." }], warnings: [] };
    try { root = JSON.parse(input); } catch (e) {
      return { ok: false, errors: [{ path: "$", message: `Not valid JSON: ${(e as Error).message}` }], warnings: [] };
    }
  }
  const plan = parseObject(c, root);
  if (c.errors.length || !plan) return { ok: false, errors: c.errors.length ? c.errors : [{ path: "$", message: "Invalid plan." }], warnings: c.warnings };
  if (plan.weeks.every((w) => w.workouts.length === 0)) {
    return { ok: false, errors: [{ path: "$.weeks", message: "The plan has no workouts." }], warnings: c.warnings };
  }
  return { ok: true, plan, warnings: c.warnings };
}

/** Anchor a parsed plan file at a start date, producing a template the plan builder understands. */
export function planFileToTemplate(pf: PlanFile, startDate: ISODate): PlanTemplate {
  const weekOne = mondayOf(startDate);
  const startMonth = firstOfMonth(startDate);
  return {
    key: "import",
    name: pf.name,
    description: pf.description ?? "",
    default_start_date: startDate,
    race: pf.race,
    weeks: pf.weeks,
    phases: pf.phases.map((p) => ({
      name: p.name,
      start_date: p.start_date ?? addDays(weekOne, ((p.start_week ?? 1) - 1) * 7),
      end_date: p.end_date ?? addDays(weekOne, ((p.end_week ?? p.start_week ?? 1) - 1) * 7 + 6),
      hours_min: p.hours_min, hours_max: p.hours_max, notes: p.notes,
    })),
    milestones: pf.milestones.map((m) => ({
      month: m.month ?? addMonths(startMonth, m.month_offset ?? 0),
      discipline: m.discipline, target_text: m.target_text,
      target_metres: m.target_metres, target_seconds: m.target_seconds,
    })),
  };
}

export interface PlanSummary {
  weeks: number;
  workouts: number;
  keyWorkouts: number;
  minutes: number;
  byDiscipline: Partial<Record<PlanDiscipline, number>>;
  restDaysWeek1: number;
}

export function summarizePlan(pf: PlanFile): PlanSummary {
  const all = pf.weeks.flatMap((w) => w.workouts);
  const byDiscipline: PlanSummary["byDiscipline"] = {};
  for (const w of all) byDiscipline[w.discipline] = (byDiscipline[w.discipline] ?? 0) + 1;
  const firstDays = new Set((pf.weeks[0]?.workouts ?? []).map((w) => w.day));
  return {
    weeks: pf.weeks.length,
    workouts: all.length,
    keyWorkouts: all.filter((w) => w.required).length,
    minutes: all.reduce((t, w) => t + (w.duration_min ?? 0), 0),
    byDiscipline,
    restDaysWeek1: 7 - firstDays.size,
  };
}
