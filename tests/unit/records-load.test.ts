import { describe, expect, it } from "vitest";
import { biggestWeek, personalRecords, type RecordEffort } from "@/lib/stats/records";
import { activityLoad, formState, intensity, loadSeries } from "@/lib/stats/load";
import { RACE_LEGS, estimateTrend, type DatedEffort } from "@/lib/plan/race-estimate";
import { addDays } from "@/lib/plan/dates";

const eff = (p: Partial<RecordEffort>): RecordEffort => ({
  activityId: "a", sport: "run", day: "2026-12-01", seconds: 1500, metres: 5000, indoor: false, brickLeg: false, ...p,
});

describe("personalRecords", () => {
  it("finds the longest and fastest efforts per distance, skipping glitches", () => {
    const r = personalRecords([
      eff({ activityId: "slow5k", seconds: 1800, metres: 5000 }),
      eff({ activityId: "fast5k", seconds: 1400, metres: 5100, day: "2026-12-20" }),
      eff({ activityId: "long", seconds: 4000, metres: 12000 }),
      eff({ activityId: "glitch", seconds: 300, metres: 10000 }), // 30 s/km: impossible
    ], "2026-12-24");
    const by = new Map(r.map((x) => [x.key, x]));
    expect(by.get("run-longest")?.activityId).toBe("long");
    expect(by.get("run-5k")?.activityId).toBe("fast5k");
    expect(by.get("run-5k")?.isNew).toBe(true);
    expect(by.get("run-10k")?.activityId).toBe("long");
    expect(by.has("run-half")).toBe(false); // nobody ran one: left out, not zero
  });
  it("ignores indoor rides for speed but counts them for distance", () => {
    const r = personalRecords([
      eff({ activityId: "trainer", sport: "bike", seconds: 3600, metres: 40000, indoor: true }),
      eff({ activityId: "road", sport: "bike", seconds: 3600, metres: 25000 }),
    ], "2026-12-24");
    const by = new Map(r.map((x) => [x.key, x]));
    expect(by.get("bike-longest")?.activityId).toBe("trainer");
    expect(by.get("bike-20k")?.activityId).toBe("road");
    expect(by.has("bike-40k")).toBe(false);
  });
  it("finds the biggest week", () => {
    const w = biggestWeek([
      { day: "2026-12-14", seconds: 3600 }, { day: "2026-12-16", seconds: 3600 },
      { day: "2026-12-22", seconds: 5000 }, { day: "2026-12-23", seconds: null },
    ], "2026-12-24");
    expect(w).toEqual({ week: "2026-12-14", seconds: 7200, sessions: 2, isNew: false });
  });
});

describe("training load", () => {
  it("uses heart rate first, then effort rating, then a typical intensity", () => {
    const hr = { max: 190, rest: 50 };
    expect(intensity({ type: "run", seconds: 3600, avgHr: 169, rpe: 3 }, hr)).toEqual({ value: 1, source: "hr" });
    expect(intensity({ type: "run", seconds: 3600, avgHr: null, rpe: 10 }, hr).value).toBeCloseTo(1.05);
    expect(intensity({ type: "run", seconds: 3600, avgHr: 150, rpe: null }, null).source).toBe("time");
    expect(activityLoad({ type: "run", seconds: 3600, avgHr: 169, rpe: null }, hr)!.load).toBeCloseTo(100);
    expect(activityLoad({ type: "run", seconds: null, avgHr: 169, rpe: null }, hr)).toBeNull();
  });
  it("builds fitness slowly and fatigue quickly", () => {
    const daily = new Map<string, number>();
    for (let i = 0; i < 14; i++) daily.set(addDays("2026-12-01", i), 100);
    const s = loadSeries(daily, "2026-12-01", "2026-12-14");
    const last = s.at(-1)!;
    expect(s).toHaveLength(14);
    expect(last.fatigue).toBeGreaterThan(last.fitness);
    expect(last.form).toBeLessThan(0);
  });
  it("reads form, warning sooner when recovery signs agree", () => {
    expect(formState(10).key).toBe("fresh");
    expect(formState(0).key).toBe("balanced");
    expect(formState(-20).key).toBe("building");
    expect(formState(-20, { hrvLowPct: 15, restHrUp: null }).key).toBe("strained");
    expect(formState(-40).key).toBe("strained");
  });
});

describe("estimateTrend", () => {
  it("gives one point per week, each from its own 30 days, skipping weeks with a missing leg", () => {
    const efforts: DatedEffort[] = [
      { day: "2026-11-01", sport: "run", seconds: 3000, metres: 10000 },  // 5:00 /km
      { day: "2026-12-20", sport: "run", seconds: 2400, metres: 10000 },  // 4:00 /km
    ];
    const t = estimateTrend(RACE_LEGS["run-10k"], efforts, "2026-12-24", 12);
    expect(t.at(-1)).toEqual({ day: "2026-12-24", total: 2400 });
    expect(t[0].total).toBe(3000);
    // Weeks with nothing in their 30 days are left out.
    expect(t.length).toBeLessThan(12);
  });
});
