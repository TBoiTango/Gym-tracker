// Checks what the set editors send before it is saved on a planned workout.
// Pure functions so they can be unit-tested. Each returns either the cleaned
// steps or a message the athlete can act on.
import type { Exercise } from "@/types";
import { fromUnit, swimTotal, type SwimSegment, type SwimUnit } from "@/lib/plan/swim";

export const STROKES = ["freestyle", "backstroke", "breaststroke", "butterfly", "IM", "kick", "pull", "drill", "choice"] as const;
export const MAX_SWIM_ROWS = 30;
export const MAX_EXERCISES = 20;

export type SwimRowInput = { label?: unknown; reps?: unknown; distance?: unknown; rest_s?: unknown; stroke?: unknown };
export type ExerciseInput = { name?: unknown; sets?: unknown; rep_range?: unknown; rest_seconds?: unknown; coaching_note?: unknown };

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
function whole(v: unknown, min: number, max: number): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

export function parseSwimEdit(
  rows: unknown,
  unit: unknown,
  poolLength?: unknown,
): Result<{ kind: "swim"; unit: SwimUnit; pool_length_m?: number; segments: SwimSegment[] }> {
  if (unit !== "m" && unit !== "yd") return { ok: false, error: "Pick yards or metres." };
  if (!Array.isArray(rows)) return { ok: false, error: "Something went wrong reading the sets. Try again." };
  // Fully blank rows are ignored (an "add set" row left empty).
  const filled = rows.filter((r) => r && typeof r === "object" && Object.values(r as object).some((v) => String(v ?? "").trim() !== ""));
  if (filled.length === 0) return { ok: false, error: "Add at least one set." };
  if (filled.length > MAX_SWIM_ROWS) return { ok: false, error: `Use at most ${MAX_SWIM_ROWS} sets.` };

  const segments: SwimSegment[] = [];
  for (let i = 0; i < filled.length; i++) {
    const raw = filled[i];
    const r = raw as SwimRowInput;
    const n = `Set ${i + 1}`;
    const reps = whole(r.reps, 1, 100);
    if (reps == null) return { ok: false, error: `${n}: repeats must be a whole number from 1 to 100.` };
    const dist = whole(r.distance, 10, 10_000);
    if (dist == null) return { ok: false, error: `${n}: distance per repeat must be a whole number from 10 to 10,000 ${unit}.` };
    const restRaw = String(r.rest_s ?? "").trim();
    const rest = restRaw === "" ? null : whole(restRaw, 0, 600);
    if (restRaw !== "" && rest == null) return { ok: false, error: `${n}: rest must be 0–600 seconds.` };
    const stroke = text(r.stroke, 20);
    const label = text(r.label, 60) || (stroke ? stroke.charAt(0).toUpperCase() + stroke.slice(1) : "Swim");
    segments.push({
      label, reps, distance_m: fromUnit(dist, unit),
      ...(rest ? { rest_s: rest } : {}),
      ...(stroke ? { stroke } : {}),
    });
  }
  if (swimTotal(segments) > 20_000) return { ok: false, error: "That adds up to more than 20 km. Check the distances." };

  const pool = poolLength == null || String(poolLength).trim() === "" ? null : whole(poolLength, 10, 100);
  if (poolLength != null && String(poolLength).trim() !== "" && pool == null) return { ok: false, error: "Pool length must be 10–100." };
  return { ok: true, value: { kind: "swim", unit, ...(pool ? { pool_length_m: fromUnit(pool, unit) } : {}), segments } };
}

const REPS = /^(\d{1,3}(\s*[-–]\s*\d{1,3})?|\d{1,3}\s*(s|sec|min)|AMRAP|max)$/i;

export function parseStrengthEdit(
  rows: unknown,
  focus: unknown,
): Result<{ kind: "strength"; muscle_focus: string; exercises: Exercise[] }> {
  if (!Array.isArray(rows)) return { ok: false, error: "Something went wrong reading the exercises. Try again." };
  const filled = rows.filter((r) => r && typeof r === "object" && Object.values(r as object).some((v) => String(v ?? "").trim() !== ""));
  if (filled.length === 0) return { ok: false, error: "Add at least one exercise." };
  if (filled.length > MAX_EXERCISES) return { ok: false, error: `Use at most ${MAX_EXERCISES} exercises.` };

  const exercises: Exercise[] = [];
  for (let i = 0; i < filled.length; i++) {
    const raw = filled[i];
    const r = raw as ExerciseInput;
    const name = text(r.name, 80);
    const n = name ? `"${name}"` : `Exercise ${i + 1}`;
    if (!name) return { ok: false, error: `Exercise ${i + 1}: give it a name.` };
    const sets = whole(r.sets, 1, 10);
    if (sets == null) return { ok: false, error: `${n}: sets must be a whole number from 1 to 10.` };
    const reps = text(r.rep_range, 12).replace(/\s*[-–]\s*/, "-");
    if (!REPS.test(reps)) return { ok: false, error: `${n}: reps can be a number (8), a range (8-12), a time (30s) or AMRAP.` };
    const restRaw = String(r.rest_seconds ?? "").trim();
    const rest = restRaw === "" ? 90 : whole(restRaw, 0, 600);
    if (rest == null) return { ok: false, error: `${n}: rest must be 0–600 seconds.` };
    exercises.push({ name, sets, rep_range: reps, rest_seconds: rest, coaching_note: text(r.coaching_note, 200) });
  }
  return { ok: true, value: { kind: "strength", muscle_focus: text(focus, 80) || "Strength", exercises } };
}
