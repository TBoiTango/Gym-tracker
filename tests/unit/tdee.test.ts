import { describe, it, expect } from "vitest";
import { bmr, estimateTdee, calorieTarget, workoutKcal } from "@/lib/stats/tdee";
import { addDays } from "@/lib/plan/dates";

const today = "2026-12-26";
const days = (n: number, v: number) => new Map(Array.from({ length: n }, (_, i) => [addDays(today, -(i + 1)), v] as const));

describe("tdee", () => {
  it("computes resting burn", () => {
    expect(bmr({ kg: 80, cm: 180, age: 30, sex: "male" })).toBe(1780);
    expect(bmr({ kg: 60, cm: 165, age: 30, sex: "female" })).toBeCloseTo(1320.25);
  });
  it("uses measured active energy when there is a week of it", () => {
    const e = estimateTdee({ kg: 80, base: 1780, today, activeKcal: days(20, 700), steps: new Map(), workouts: [] });
    expect(e.method).toBe("active_energy");
    expect(e.tdee).toBeCloseTo((1780 + 700) / 0.9);
    expect(e.days).toBe(20);
  });
  it("ignores today's partial day", () => {
    const m = days(10, 500); m.set(today, 50);
    expect(estimateTdee({ kg: 80, base: 1780, today, activeKcal: m, steps: new Map(), workouts: [] }).movement).toBe(500);
  });
  it("estimates from steps and workouts without active energy, without counting run steps twice", () => {
    const steps = days(28, 10000);
    const run = { day: addDays(today, -1), type: "run", seconds: 1800, kcal: 400 };
    const e = estimateTdee({ kg: 80, base: 1780, today, activeKcal: new Map(), steps, workouts: [run] });
    expect(e.method).toBe("estimated");
    expect(e.workouts).toBeCloseTo(400 / 28);
    const plain = 10000 * 0.00057 * 80;
    expect(e.movement).toBeLessThan(plain);
    expect(e.stepsMissing).toBe(false);
  });
  it("falls back to light activity without steps", () => {
    const e = estimateTdee({ kg: 80, base: 1780, today, activeKcal: new Map(), steps: new Map(), workouts: [] });
    expect(e.stepsMissing).toBe(true);
    expect(e.movement).toBeCloseTo(267);
  });
  it("estimates workout calories when none recorded", () => {
    expect(workoutKcal({ day: today, type: "bike", seconds: 3600, kcal: null }, 80)).toBeCloseTo(520);
  });
  it("sets a deficit, caps the pace and keeps a floor", () => {
    const t = calorieTarget({ tdee: 2800, base: 1780, sex: "male", kg: 90, goalKg: 80, paceKg: 0.5 });
    expect(t.direction).toBe("lose");
    expect(t.target).toBeCloseTo(2250);
    expect(t.weeks).toBeCloseTo(20);
    const capped = calorieTarget({ tdee: 2000, base: 1400, sex: "female", kg: 60, goalKg: 55, paceKg: 1 });
    expect(capped.capped).toBe(true);
    expect(capped.paceKg).toBeCloseTo(0.6);
    expect(capped.floored).toBe(true);
    expect(capped.target).toBe(1400);
    expect(calorieTarget({ tdee: 2500, base: 1700, sex: "male", kg: 80, goalKg: 80.2, paceKg: 0.5 }).direction).toBe("maintain");
    expect(calorieTarget({ tdee: 2500, base: 1700, sex: "male", kg: 70, goalKg: 75, paceKg: 1 }).paceKg).toBe(0.5);
  });
});
