import { describe, expect, it } from "vitest";
import { adaptWorkout, blockLength, bodyweightFor, overlaps, parseBlock, presets, type BlockSettings, type Snapshot } from "@/lib/plan/blocks";
import { swimTotal } from "@/lib/plan/swim";

const base: BlockSettings = {
  name: "Vacation", kind: "lighter", start_date: "2027-03-01", end_date: "2027-03-07", volume_pct: 100,
  easy_only: false, has_pool: true, has_bike: true, has_gym: true, push_back: false, note: null,
};
const w = (o: Partial<Snapshot>): Snapshot => ({
  title: "Workout", discipline: "run", duration_s: null, distance_m: null, intensity: null,
  instructions: null, environment: null, steps: null, ...o,
});

describe("adaptWorkout", () => {
  it("scales durations to the nearest 5 minutes", () => {
    const r = adaptWorkout(w({ duration_s: 60 * 60 }), { ...base, volume_pct: 70 });
    expect(r.duration_s).toBe(40 * 60); // 42 → 40
  });

  it("scales swim repeats and keeps distance equal to the sets", () => {
    const steps = { kind: "swim", segments: [
      { label: "WU", reps: 1, distance_m: 100 },
      { label: "Main", reps: 10, distance_m: 100 },
      { label: "CD", reps: 1, distance_m: 100 },
    ] };
    const r = adaptWorkout(w({ discipline: "swim", distance_m: 1200, steps }), { ...base, volume_pct: 60 });
    const segs = (r.steps as { segments: { reps: number; distance_m: number }[] }).segments;
    expect(segs[1].reps).toBe(6);
    expect(r.distance_m).toBe(swimTotal(segs as never));
    expect(r.distance_m).toBe(800);
  });

  it("drops strength sets but never below one", () => {
    const steps = { kind: "strength", muscle_focus: "Back", exercises: [{ name: "Row", sets: 3, rep_range: "8", rest_seconds: 60, coaching_note: "" }] };
    const r = adaptWorkout(w({ discipline: "strength", steps }), { ...base, volume_pct: 30 });
    expect((r.steps as { exercises: { sets: number }[] }).exercises[0].sets).toBe(1);
  });

  it("swaps a swim for a run when there's no pool", () => {
    const r = adaptWorkout(w({ discipline: "swim", title: "Endurance swim", distance_m: 1600, environment: "pool" }), { ...base, kind: "modified", has_pool: false });
    expect(r.discipline).toBe("run");
    expect(r.steps).toBeNull();
    expect(r.distance_m).toBeNull();
    expect(r.duration_s).toBe(35 * 60); // 36 min estimate → 35
    expect(r.instructions).toContain("Endurance swim");
  });

  it("swaps a ride for a shorter run when there's no bike", () => {
    const r = adaptWorkout(w({ discipline: "bike", duration_s: 90 * 60 }), { ...base, kind: "modified", has_bike: false });
    expect(r.discipline).toBe("run");
    expect(r.duration_s).toBe(55 * 60); // 54 → 55
  });

  it("turns gym strength into a bodyweight session for the same muscles", () => {
    const steps = { kind: "strength", muscle_focus: "Chest, Shoulders, Triceps", exercises: [{ name: "Bench", sets: 3, rep_range: "6-8", rest_seconds: 120, coaching_note: "" }] };
    const r = adaptWorkout(w({ discipline: "strength", title: "Push strength", steps }), { ...base, kind: "modified", has_gym: false });
    expect(r.title).toBe("Push strength (bodyweight)");
    expect((r.steps as { exercises: { name: string }[] }).exercises[0].name).toBe("Push-Ups");
  });

  it("lighter blocks ignore what's available", () => {
    const r = adaptWorkout(w({ discipline: "swim", distance_m: 1000 }), { ...base, has_pool: false });
    expect(r.discipline).toBe("swim");
  });

  it("easy only and the note go into the instructions", () => {
    const r = adaptWorkout(w({ discipline: "run", duration_s: 1800, intensity: "Tempo", instructions: "3 × 5 min" }), { ...base, name: "Ramadan", easy_only: true, note: "Run after iftar." });
    expect(r.intensity).toBe("Easy only (RPE 3–4)");
    expect(r.instructions).toContain("Ramadan: Run after iftar.");
    expect(r.instructions).toContain("3 × 5 min");
  });

  it("leaves a workout unchanged at 100% with nothing else set", () => {
    const orig = w({ duration_s: 1800, intensity: "Easy" });
    expect(adaptWorkout(orig, base)).toEqual(orig);
  });
});

describe("parseBlock", () => {
  const form = (o: Record<string, string>) => (k: string) => o[k] ?? "";
  it("accepts a valid block", () => {
    const r = parseBlock(form({ name: "Ramadan", kind: "lighter", start_date: "2027-02-08", end_date: "2027-03-09", volume_pct: "70", easy_only: "on" }));
    expect(r.ok && r.value.easy_only && r.value.volume_pct === 70).toBe(true);
  });
  it("rejects bad input", () => {
    expect(parseBlock(form({ kind: "lighter", start_date: "2027-01-01", end_date: "2027-01-02" })).ok).toBe(false);
    expect(parseBlock(form({ name: "X", kind: "lighter", start_date: "2027-01-05", end_date: "2027-01-02" })).ok).toBe(false);
    expect(parseBlock(form({ name: "X", kind: "lighter", start_date: "2027-01-01", end_date: "2027-09-02" })).ok).toBe(false);
    expect(parseBlock(form({ name: "X", kind: "nope", start_date: "2027-01-01", end_date: "2027-01-02" })).ok).toBe(false);
  });
});

describe("helpers", () => {
  it("block length counts both ends", () => expect(blockLength({ start_date: "2027-03-01", end_date: "2027-03-07" })).toBe(7));
  it("overlap", () => {
    expect(overlaps({ start_date: "2027-03-01", end_date: "2027-03-07" }, { start_date: "2027-03-07", end_date: "2027-03-09" })).toBe(true);
    expect(overlaps({ start_date: "2027-03-01", end_date: "2027-03-07" }, { start_date: "2027-03-08", end_date: "2027-03-09" })).toBe(false);
  });
  it("bodyweight picks by muscle focus", () => {
    expect(bodyweightFor("Quads, Hamstrings, Glutes")[0].name).toBe("Bodyweight Squat");
    expect(bodyweightFor("Back, Biceps")[0].name).toContain("Inverted Row");
  });
  it("suggests the next Ramadan", () => {
    const r = presets("2026-12-17").find((p) => p.key === "ramadan")!;
    expect(r.values.start_date).toBe("2027-02-08");
  });
});
