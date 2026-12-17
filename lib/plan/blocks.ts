// Plan blocks: a stretch of the plan the athlete marks out (Ramadan, a
// vacation, travel, exams…) and how the workouts in it should change. Pure
// functions only; the server actions apply them to planned_workouts and keep
// each workout's original values so a block can be removed exactly.
import type { Exercise } from "@/types";
import { swimTotal, type SwimSegment } from "./swim";
import { addDays, daysBetween, isValidISODate, type ISODate } from "./dates";

export type BlockKind = "lighter" | "modified" | "off";

export type BlockSettings = {
  name: string;
  kind: BlockKind;
  start_date: ISODate;
  end_date: ISODate;
  volume_pct: number;      // 30–100
  easy_only: boolean;
  has_pool: boolean;
  has_bike: boolean;
  has_gym: boolean;
  push_back: boolean;      // 'off' only: move the rest of the plan back instead of clearing
  note: string | null;
};

export const KIND_LABEL: Record<BlockKind, string> = {
  lighter: "Lighter",
  modified: "Modified routine",
  off: "Time off",
};

/** The fields of a planned workout a block may change (and later restore). */
export type Snapshot = {
  title: string;
  discipline: string;
  duration_s: number | null;
  distance_m: number | null;
  intensity: string | null;
  instructions: string | null;
  environment: string | null;
  steps: unknown;
};

export const snapshot = (w: Snapshot): Snapshot => ({
  title: w.title, discipline: w.discipline, duration_s: w.duration_s ?? null,
  distance_m: w.distance_m != null ? Number(w.distance_m) : null, intensity: w.intensity ?? null,
  instructions: w.instructions ?? null, environment: w.environment ?? null, steps: w.steps ?? null,
});

// ── Presets ─────────────────────────────────────────────────────────────────

/**
 * Approximate Ramadan dates. The real start depends on the moon sighting where
 * you live, so these only pre-fill the form; the athlete sets the actual dates.
 */
const RAMADAN: [ISODate, ISODate][] = [
  ["2027-02-08", "2027-03-09"],
  ["2028-01-28", "2028-02-26"],
  ["2029-01-16", "2029-02-14"],
  ["2030-01-05", "2030-02-04"],
];

export type Preset = { key: string; label: string; values: Partial<BlockSettings>; hint?: string };

export function presets(today: ISODate): Preset[] {
  const r = RAMADAN.find(([, end]) => end >= today);
  const weekOut = addDays(today, 14);
  return [
    {
      key: "ramadan", label: "Ramadan",
      hint: "Dates are approximate. Set them to when Ramadan starts and ends where you are.",
      values: {
        name: "Ramadan", kind: "lighter", volume_pct: 70, easy_only: true,
        ...(r ? { start_date: r[0], end_date: r[1] } : {}),
        note: "Train after iftar or before suhoor. Keep sessions easy and drink well once you can.",
      },
    },
    {
      key: "vacation", label: "Vacation",
      values: { name: "Vacation", kind: "modified", volume_pct: 70, has_pool: false, has_bike: false, has_gym: false, start_date: weekOut, end_date: addDays(weekOut, 6) },
    },
    {
      key: "travel", label: "Work Travel",
      values: { name: "Travel", kind: "modified", volume_pct: 80, has_pool: false, has_bike: false, has_gym: true, start_date: weekOut, end_date: addDays(weekOut, 3) },
    },
    {
      key: "off", label: "Time Off",
      values: { name: "Time off", kind: "off", push_back: false, start_date: weekOut, end_date: addDays(weekOut, 6) },
    },
    { key: "custom", label: "Custom", values: { name: "", kind: "lighter", volume_pct: 80, start_date: weekOut, end_date: addDays(weekOut, 6) } },
  ];
}

// ── Validation ──────────────────────────────────────────────────────────────

export function parseBlock(get: (k: string) => string): { ok: true; value: BlockSettings } | { ok: false; error: string } {
  const name = get("name").trim().slice(0, 40);
  const kind = get("kind") as BlockKind;
  const start = get("start_date");
  const end = get("end_date");
  if (!name) return { ok: false, error: "Give the block a name, e.g. Vacation." };
  if (!["lighter", "modified", "off"].includes(kind)) return { ok: false, error: "Pick how the plan should change." };
  if (!isValidISODate(start) || !isValidISODate(end)) return { ok: false, error: "Pick a start and end date." };
  if (end < start) return { ok: false, error: "The end date is before the start date." };
  if (daysBetween(start, end) > 120) return { ok: false, error: "A block can be at most 4 months long." };
  const pct = Number(get("volume_pct") || "100");
  if (!Number.isFinite(pct) || pct < 30 || pct > 100) return { ok: false, error: "Volume must be between 30% and 100%." };
  const on = (k: string) => get(k) === "on";
  const note = get("note").trim().slice(0, 300) || null;
  return {
    ok: true,
    value: {
      name, kind, start_date: start, end_date: end, volume_pct: Math.round(pct),
      easy_only: on("easy_only"), has_pool: on("has_pool"), has_bike: on("has_bike"), has_gym: on("has_gym"),
      push_back: on("push_back"), note,
    },
  };
}

// ── Adapting one workout ────────────────────────────────────────────────────

const round5min = (s: number, minMin = 10) => Math.max(minMin, Math.round(s / 300) * 5) * 60;

function scaleSwim(segs: SwimSegment[], f: number): SwimSegment[] {
  return segs.map((s) => {
    if (s.reps > 1) return { ...s, reps: Math.max(1, Math.round(s.reps * f)) };
    if (s.distance_m >= 200) return { ...s, distance_m: Math.max(100, Math.round((s.distance_m * f) / 50) * 50) };
    return s; // warm-up / cool-down stay as they are
  });
}

/** Estimated minutes for a workout with no planned time: swims 2¼ min/100 m, runs 10 min/mile. */
function estimateSeconds(w: Snapshot): number | null {
  if (w.duration_s) return w.duration_s;
  const steps = w.steps as { kind?: string; segments?: SwimSegment[] } | null;
  if (steps?.kind === "swim" && steps.segments?.length) return Math.round(swimTotal(steps.segments) / 100 * 2.25 * 60);
  if (w.distance_m && w.discipline === "swim") return Math.round(w.distance_m / 100 * 2.25 * 60);
  if (w.distance_m && w.discipline === "run") return Math.round(w.distance_m / 1609.344 * 10 * 60);
  return null;
}

const ex = (name: string, sets: number, rep_range: string, rest_seconds: number, coaching_note: string): Exercise =>
  ({ name, sets, rep_range, rest_seconds, coaching_note });
const BW = "No equipment needed. Slow down the lowering part to make it harder.";
const BODYWEIGHT: Record<"lower" | "push" | "pull" | "full", Exercise[]> = {
  lower: [
    ex("Bodyweight Squat", 3, "15-20", 60, BW),
    ex("Reverse Lunge", 3, "10 per leg", 60, BW),
    ex("Single-Leg Glute Bridge", 3, "12 per leg", 45, "Pause at the top."),
    ex("Single-Leg Calf Raise", 3, "15 per leg", 45, "Use a step if there is one."),
    ex("Plank", 3, "45 sec", 45, "Hold a straight line."),
  ],
  push: [
    ex("Push-Ups", 3, "8-15", 60, BW),
    ex("Pike Push-Ups", 3, "6-10", 60, "Hips high; works the shoulders."),
    ex("Chair Dips", 3, "8-12", 60, "Use a sturdy chair or bench."),
    ex("Plank Shoulder Taps", 3, "10 per side", 45, "Keep the hips still."),
  ],
  pull: [
    ex("Inverted Row (table or bar)", 3, "8-12", 60, "Under a sturdy table, or a towel looped round a door handle."),
    ex("Prone Y-T-W Raises", 3, "8 each", 45, "Lie face down; squeeze the shoulder blades."),
    ex("Superman Hold", 3, "30 sec", 45, "Lift chest and legs together."),
    ex("Backpack Biceps Curls", 3, "12-15", 45, "Fill a backpack with books or water bottles."),
    ex("Dead Bug", 3, "8 per side", 45, "Lower back stays flat on the floor."),
  ],
  full: [
    ex("Bodyweight Squat", 3, "15-20", 60, BW),
    ex("Push-Ups", 3, "8-15", 60, BW),
    ex("Reverse Lunge", 3, "10 per leg", 60, BW),
    ex("Inverted Row (table or bar)", 3, "8-12", 60, "Under a sturdy table, or a towel looped round a door handle."),
    ex("Plank", 3, "45 sec", 45, "Hold a straight line."),
  ],
};

export function bodyweightFor(focus: string): Exercise[] {
  const f = focus.toLowerCase();
  if (/leg|quad|hamstring|glute|calf|calves|lower|hip/.test(f) && !/chest|back|upper/.test(f)) return BODYWEIGHT.lower;
  if (/chest|push|tricep|shoulder/.test(f)) return BODYWEIGHT.push;
  if (/back|pull|bicep|lat/.test(f)) return BODYWEIGHT.pull;
  return BODYWEIGHT.full;
}

const ENDURANCE = new Set(["swim", "bike", "run", "brick", "row", "hyrox", "crossfit"]);

/**
 * The new values for one unfinished workout inside a lighter or modified block.
 * Never called for 'off' blocks (those clear or move workouts instead).
 */
export function adaptWorkout(w: Snapshot, b: BlockSettings): Snapshot {
  const f = Math.min(1, Math.max(0.3, b.volume_pct / 100));
  const out: Snapshot = { ...snapshot(w) };
  const why = (text: string) => (out.instructions = [text, out.instructions].filter(Boolean).join("\n\n"));

  // 1. Swap what isn't available (modified routine only).
  let swapped = false;
  if (b.kind === "modified") {
    if (w.discipline === "swim" && !b.has_pool) {
      const secs = estimateSeconds(w) ?? 30 * 60;
      Object.assign(out, {
        discipline: "run", title: "Easy Run (No Pool)", distance_m: null, steps: null, environment: "outdoor",
        duration_s: Math.min(60 * 60, round5min(secs, 20)), intensity: "Easy, conversational (RPE 3–4)",
        instructions: `Replaces “${w.title}” while you don't have a pool.`,
      });
      swapped = true;
    } else if ((w.discipline === "bike" || w.discipline === "brick") && !b.has_bike) {
      const secs = estimateSeconds(w) ?? 45 * 60;
      Object.assign(out, {
        discipline: "run", title: "Easy Run (No Bike)",
        distance_m: null, steps: null, environment: "outdoor",
        duration_s: Math.min(75 * 60, round5min(secs * 0.6, 20)), intensity: "Easy, conversational (RPE 3–4)",
        instructions: `Replaces “${w.title}” while you don't have a bike. Running is harder on the legs, so it's shorter than the ride. A hotel spin bike works too: ride the original time instead.`,
      });
      swapped = true;
    } else if (w.discipline === "strength" && !b.has_gym) {
      const steps = w.steps as { kind?: string; muscle_focus?: string; exercises?: Exercise[] } | null;
      const focus = steps?.muscle_focus ?? w.title;
      const avgSets = steps?.exercises?.length
        ? Math.round(steps.exercises.reduce((t, e) => t + e.sets, 0) / steps.exercises.length)
        : 3;
      Object.assign(out, {
        title: `${w.title.replace(/\s*\(bodyweight\)$/i, "")} (Bodyweight)`,
        steps: { kind: "strength", muscle_focus: focus, exercises: bodyweightFor(focus).map((e) => ({ ...e, sets: Math.max(2, avgSets) })) },
        instructions: "Bodyweight version for when there's no gym. Hotel room or park is fine.",
      });
      swapped = true;
    } else if ((w.discipline === "hyrox" || w.discipline === "crossfit" || w.discipline === "row") && !b.has_gym) {
      Object.assign(out, {
        title: `${w.title.replace(/\s*\(no gym\)$/i, "")} (No Gym)`,
        steps: null,
        instructions: "No-gym version: run instead of SkiErg, row or sled; burpees, lunges, squats, push-ups and a loaded backpack for carries. Same time, same effort.",
      });
      swapped = true;
    }
  }

  // 2. Scale volume.
  if (f < 1) {
    if (out.duration_s) out.duration_s = round5min(out.duration_s * f);
    const steps = out.steps as { kind?: string; segments?: SwimSegment[]; exercises?: Exercise[]; legs?: { type: string; duration_s?: number; distance_m?: number }[] } | null;
    if (steps?.kind === "swim" && steps.segments) {
      const segments = scaleSwim(steps.segments, f);
      out.steps = { ...steps, segments };
      out.distance_m = Math.round(swimTotal(segments));
    } else if (out.distance_m) {
      out.distance_m = Math.max(1000, Math.round((out.distance_m * f) / 100) * 100);
    }
    if (steps?.kind === "strength" && steps.exercises) {
      out.steps = { ...(out.steps as object), exercises: steps.exercises.map((e) => ({ ...e, sets: Math.max(1, Math.round(e.sets * f)) })) };
    }
    if (steps?.kind === "brick" && steps.legs) {
      const legs = steps.legs.map((l) => ({
        ...l,
        ...(l.duration_s ? { duration_s: round5min(l.duration_s * f, 5) } : {}),
        ...(l.distance_m ? { distance_m: Math.round((l.distance_m * f) / 100) * 100 } : {}),
      }));
      out.steps = { ...steps, legs };
      const total = legs.reduce((t, l) => t + (l.duration_s ?? 0), 0);
      if (total) out.duration_s = total;
    }
  }

  // 3. Easy only.
  if (b.easy_only && ENDURANCE.has(out.discipline) && !swapped) {
    out.intensity = "Easy only (RPE 3–4)";
    why(`${b.name}: keep it easy. Skip intervals and hard efforts; just do the time.`);
  }

  if (b.note) why(`${b.name}: ${b.note}`);
  return out;
}

/** How many days an 'off' block with push-back moves the rest of the plan. */
export const blockLength = (b: Pick<BlockSettings, "start_date" | "end_date">) => daysBetween(b.start_date, b.end_date) + 1;

/** Two date ranges overlap (inclusive). */
export const overlaps = (a: { start_date: ISODate; end_date: ISODate }, b: { start_date: ISODate; end_date: ISODate }) =>
  a.start_date <= b.end_date && b.start_date <= a.end_date;
