import { describe, expect, it } from "vitest";
import { parseStrengthEdit, parseSwimEdit } from "@/lib/plan/steps-edit";
import { describeSegment, swimTotal, toUnit } from "@/lib/plan/swim";
import { parsePlanFile } from "@/lib/import/plan-file";

describe("parseSwimEdit", () => {
  it("stores yards as metres and shows them back as the same yards", () => {
    const r = parseSwimEdit([
      { label: "Warm-up", reps: "1", distance: "200", rest_s: "", stroke: "freestyle" },
      { label: "", reps: "8", distance: "50", rest_s: "15", stroke: "kick" },
      { label: "", reps: "", distance: "", rest_s: "", stroke: "" }, // blank row ignored
    ], "yd", "25");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.unit).toBe("yd");
    expect(r.value.segments).toHaveLength(2);
    expect(r.value.segments[0].distance_m).toBeCloseTo(182.88);
    expect(r.value.segments[1]).toMatchObject({ label: "Kick", reps: 8, rest_s: 15, stroke: "kick" });
    expect(toUnit(r.value.pool_length_m!, "yd")).toBe(25);
    expect(toUnit(swimTotal(r.value.segments), "yd")).toBe(600);
    expect(describeSegment(r.value.segments[1], "yd")).toBe("8 × 50 yd kick · 15s rest");
  });
  it("keeps metres exact", () => {
    const r = parseSwimEdit([{ label: "Main", reps: 10, distance: 100, rest_s: 20, stroke: "freestyle" }], "m");
    expect(r.ok && r.value.segments[0].distance_m).toBe(100);
  });
  it("explains what is wrong", () => {
    expect(parseSwimEdit([], "m")).toEqual({ ok: false, error: "Add at least one set." });
    expect(parseSwimEdit([{ reps: "0", distance: "100" }], "m")).toMatchObject({ ok: false, error: expect.stringContaining("Set 1: repeats") });
    expect(parseSwimEdit([{ reps: "2", distance: "5" }], "m")).toMatchObject({ ok: false, error: expect.stringContaining("distance per repeat") });
    expect(parseSwimEdit([{ reps: "2", distance: "50", rest_s: "x" }], "m")).toMatchObject({ ok: false, error: expect.stringContaining("rest") });
    expect(parseSwimEdit([{ reps: "100", distance: "1000" }], "m")).toMatchObject({ ok: false, error: expect.stringContaining("20 km") });
    expect(parseSwimEdit([{ reps: "1", distance: "100" }], "furlong")).toMatchObject({ ok: false });
    expect(parseSwimEdit("nope", "m")).toMatchObject({ ok: false });
  });
});

describe("parseStrengthEdit", () => {
  it("cleans exercises and keeps the order", () => {
    const r = parseStrengthEdit([
      { name: "  Goblet   squat ", sets: "3", rep_range: "8 – 12", rest_seconds: "", coaching_note: "" },
      { name: "Plank", sets: 2, rep_range: "45s", rest_seconds: "60", coaching_note: "Brace" },
      { name: "Push-ups", sets: "2", rep_range: "AMRAP", rest_seconds: "60", coaching_note: "" },
    ], "Legs and core");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.muscle_focus).toBe("Legs and core");
    expect(r.value.exercises.map((e) => [e.name, e.sets, e.rep_range, e.rest_seconds])).toEqual([
      ["Goblet squat", 3, "8-12", 90], ["Plank", 2, "45s", 60], ["Push-ups", 2, "AMRAP", 60],
    ]);
  });
  it("explains what is wrong", () => {
    expect(parseStrengthEdit([{ name: "", sets: "3", rep_range: "8" }], "")).toMatchObject({ ok: false, error: expect.stringContaining("name") });
    expect(parseStrengthEdit([{ name: "Row", sets: "0", rep_range: "8" }], "")).toMatchObject({ ok: false, error: expect.stringContaining("sets") });
    expect(parseStrengthEdit([{ name: "Row", sets: "3", rep_range: "lots" }], "")).toMatchObject({ ok: false, error: expect.stringContaining("reps") });
    expect(parseStrengthEdit([], "")).toEqual({ ok: false, error: "Add at least one exercise." });
  });
  it("defaults the focus", () => {
    const r = parseStrengthEdit([{ name: "Row", sets: "3", rep_range: "10" }], "  ");
    expect(r.ok && r.value.muscle_focus).toBe("Strength");
  });
});

describe("plan file swim unit", () => {
  it("accepts unit yd on swim steps", () => {
    const file = {
      format: "workout-buddy.plan", version: 1, name: "T",
      weeks: [{ week: 1, workouts: [{ day: 0, discipline: "swim", title: "S", steps: { kind: "swim", unit: "yd", segments: [{ label: "x", reps: 1, distance_m: 91.44 }] } }] }],
    };
    const r = parsePlanFile(JSON.stringify(file));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.plan.weeks[0].workouts[0].steps).toMatchObject({ kind: "swim", unit: "yd" });
  });
});
