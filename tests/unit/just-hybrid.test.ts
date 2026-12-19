import { describe, expect, it } from "vitest";
import {
  hybridKey, hybridPoint, hybridTemplate, hybridWeek, parseHybridKey, HYBRID_AHEAD,
} from "@/lib/templates/catalog/just-hybrid";
import { hybridWeeksToAdd } from "@/lib/plan/extend";
import { buildPlanRows, extendPlanRows } from "@/lib/templates/build";

describe("Just Hybrid", () => {
  it("round-trips its template key", () => {
    expect(parseHybridKey(hybridKey("crossfit", "advanced"))).toEqual({ style: "crossfit", level: "advanced" });
    expect(parseHybridKey("catalog:hyrox:beginner")).toBeNull();
    expect(parseHybridKey(null)).toBeNull();
  });

  it("runs 4-week cycles: lighter every fourth week, benchmark in week 3 of every other cycle", () => {
    const pts = Array.from({ length: 16 }, (_, i) => hybridPoint(i + 1, "intermediate", 0.55));
    expect(pts.map((p) => p.recovery)).toEqual(pts.map((_, i) => (i + 1) % 4 === 0));
    expect(pts.filter((p) => p.benchmark).map((p) => pts.indexOf(p) + 1)).toEqual([7, 15]);
    expect(pts[0].phase).toBe("base");
    expect(pts[4].phase).toBe("build");
    // Each cycle starts harder than the last, and the lighter week is lighter.
    expect(pts[4].f).toBeGreaterThan(pts[0].f);
    expect(pts[3].f).toBeLessThan(pts[2].f);
  });

  it("levels off instead of growing for ever", () => {
    const late = hybridPoint(203, "advanced", 0.6);
    expect(late.f).toBeLessThanOrEqual(0.9);
    expect(hybridPoint(403, "advanced", 0.6).f).toBe(late.f);
  });

  it("has no race day or taper, and benchmark weeks are named as tests", () => {
    for (const style of ["hyrox", "crossfit"] as const) {
      const t = hybridTemplate(style, "intermediate", "imperial", "2027-01-04", 1, HYBRID_AHEAD);
      expect(t.race).toBeUndefined();
      expect(t.weeks).toHaveLength(12);
      const titles = t.weeks.flatMap((w) => w.workouts.map((x) => x.title));
      expect(titles.some((x) => /race day|race simulation|mock competition/i.test(x))).toBe(false);
      expect(t.weeks[6].label).toBe("Benchmark week");
      expect(t.weeks[6].workouts.some((x) => x.title.startsWith("Benchmark"))).toBe(true);
      expect(t.phases.map((p) => p.name)).toEqual(["Cycle 1", "Cycle 2", "Cycle 3"]);
    }
  });

  it("keeps the race plan's weekly layout", () => {
    expect(hybridWeek("hyrox", "beginner", "imperial", 2).workouts.filter((w) => w.required)).toHaveLength(4);
    expect(hybridWeek("hyrox", "advanced", "imperial", 2).workouts.map((w) => w.day)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("adds whole cycles when fewer than 8 weeks are left", () => {
    expect(hybridWeeksToAdd(12, 1)).toBeNull();
    expect(hybridWeeksToAdd(12, 4)).toBeNull();
    expect(hybridWeeksToAdd(12, 5)).toEqual({ from: 13, to: 16 });
    expect(hybridWeeksToAdd(12, 9)).toEqual({ from: 13, to: 20 });
    // Away for months: catch up to now, at most a year at a time.
    expect(hybridWeeksToAdd(12, 30)).toEqual({ from: 13, to: 44 });
    expect(hybridWeeksToAdd(12, 200)).toEqual({ from: 13, to: 64 });
  });

  it("continues the plan's dates when extended", () => {
    const first = buildPlanRows(hybridTemplate("hyrox", "beginner", "imperial", "2027-01-04", 1, 12), "2027-01-04");
    const lastMonday = "2027-03-22"; // week 12
    expect(first.workouts.some((w) => w.plan_week === 12 && w.scheduled_date === lastMonday)).toBe(true);
    const more = extendPlanRows(hybridTemplate("hyrox", "beginner", "imperial", "2027-01-04", 13, 16), 12, lastMonday);
    expect(more.weeks.map((w) => w.week_number)).toEqual([13, 14, 15, 16]);
    expect(more.workouts.find((w) => w.plan_week === 13)!.scheduled_date).toBe("2027-03-29");
  });
});
