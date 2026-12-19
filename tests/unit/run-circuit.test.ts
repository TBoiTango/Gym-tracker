import { describe, expect, it } from "vitest";
import { hybridKey, hybridTemplate, hybridWeek, parseHybridKey, HYBRID_AHEAD } from "@/lib/templates/catalog/just-hybrid";
import { M_PER_MILE } from "@/lib/units";

const circuits = (style: "circuit", level: "beginner" | "intermediate" | "advanced", n: number) =>
  hybridWeek(style, level, "imperial", n).workouts.filter((w) => w.discipline === "strength");

describe("Run & Circuit (Just Hybrid style)", () => {
  it("round-trips its template key", () => {
    expect(parseHybridKey(hybridKey("circuit", "intermediate"))).toEqual({ style: "circuit", level: "intermediate" });
  });

  it("pairs every circuit with a run on the same day, run first", () => {
    for (const level of ["beginner", "intermediate", "advanced"] as const) {
      const w = hybridWeek("circuit", level, "imperial", 2).workouts;
      const cs = w.filter((x) => x.discipline === "strength");
      expect(cs.length).toBe(level === "beginner" ? 2 : 3);
      for (const c of cs) {
        const sameDay = w.filter((x) => x.day === c.day);
        expect(sameDay.map((x) => x.discipline)).toEqual(["run", "strength"]);
      }
    }
  });

  it("builds to the full session: 2.5 mi then 4 rounds of the 10-move circuit, then core", () => {
    const week = hybridWeek("circuit", "intermediate", "imperial", 19).workouts; // a full week once the plan levels off
    const c = week.find((x) => x.discipline === "strength")!;
    const r = week.find((x) => x.discipline === "run" && x.day === c.day)!;
    expect(r.distance_m).toBeCloseTo(2.5 * M_PER_MILE, 0);
    const steps = c.steps!;
    if (steps.kind !== "strength") throw new Error("expected strength steps");
    const names = steps.exercises.map((e) => e.name);
    expect(names.slice(0, 10)).toEqual([
      "Push-Ups", "Kettlebell Swings", "Kettlebell Front Squat", "Banded Shoulder Press", "Banded Bicep Curls",
      "Pull-Ups", "Dips", "Kettlebell Push Press", "Dumbbell Deadlift", "Dumbbell Bench Press",
    ]);
    expect(steps.exercises.slice(0, 10).every((e) => e.sets === 4)).toBe(true);
    expect(steps.exercises[0].rep_range).toBe("25");
    // Straight from one move to the next; the rest comes after the last move of the round.
    expect(steps.exercises.slice(0, 9).every((e) => e.rest_seconds === 0)).toBe(true);
    expect(steps.exercises[9].rest_seconds).toBeGreaterThan(0);
    expect(names.length).toBeGreaterThan(10); // core finisher
  });

  it("starts lighter, and the lighter week drops a round", () => {
    const first = circuits("circuit", "intermediate", 1)[0].steps!;
    const light = circuits("circuit", "intermediate", 4)[0].steps!;
    if (first.kind !== "strength" || light.kind !== "strength") throw new Error("expected strength steps");
    expect(first.exercises[0].sets).toBe(3);
    expect(light.exercises[0].sets).toBe(2);
    const fnd = circuits("circuit", "beginner", 1)[0].steps!;
    if (fnd.kind !== "strength") throw new Error("expected strength steps");
    expect(fnd.exercises[0].rep_range).toBe("10-15");
  });

  it("has benchmark weeks and no race", () => {
    const t = hybridTemplate("circuit", "advanced", "metric", "2027-01-04", 1, HYBRID_AHEAD);
    expect(t.race).toBeUndefined();
    expect(t.weeks[6].label).toBe("Benchmark week");
    expect(t.weeks[6].workouts.some((x) => x.title === "Benchmark Circuit")).toBe(true);
    // Metric runs land on half kilometres.
    for (const w of t.weeks) for (const x of w.workouts) if (x.distance_m) expect(x.distance_m % 500).toBe(0);
  });
});
