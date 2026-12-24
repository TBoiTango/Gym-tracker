import { describe, expect, it } from "vitest";
import { RACE_LEGS, estimateFinish, formatFinish, formatLegDistance, formatLegPace, raceLegsFor } from "@/lib/plan/race-estimate";
import { CATALOG } from "@/lib/templates/catalog";

const MI = 1609.344;

describe("raceLegsFor", () => {
  it("finds the race for catalog and La Quinta plans", () => {
    expect(raceLegsFor("catalog:tri-703:beginner")).toBe(RACE_LEGS["tri-703"]);
    expect(raceLegsFor("catalog:run-marathon:advanced")).toBe(RACE_LEGS["run-marathon"]);
    expect(raceLegsFor("la-quinta-70.3-2027")).toBe(RACE_LEGS["tri-703"]);
  });
  it("has nothing for plans without a timed distance", () => {
    expect(raceLegsFor("catalog:hyrox:beginner")).toBeNull();
    expect(raceLegsFor("hybrid:hyrox:beginner")).toBeNull();
    expect(raceLegsFor(null)).toBeNull();
  });
  it("covers every running, cycling and triathlon plan in the catalog", () => {
    for (const p of CATALOG.filter((p) => p.group !== "Hybrid")) expect(RACE_LEGS[p.key], p.key).toBeDefined();
  });
});

describe("estimateFinish", () => {
  it("weights pace by distance: a marathon at the average of a 3 mi and a 10 mi run", () => {
    const e = estimateFinish(RACE_LEGS["run-marathon"], [
      { sport: "run", seconds: 3 * 480, metres: 3 * MI },   // 8:00 /mi
      { sport: "run", seconds: 10 * 600, metres: 10 * MI }, // 10:00 /mi
    ]);
    const perMile = (3 * 480 + 10 * 600) / 13;
    expect(e.legs[0].count).toBe(2);
    expect(e.total).toBeCloseTo(perMile * 42195 / MI, 3);
  });

  it("adds up a 70.3 from swim, bike (brick legs included) and run", () => {
    const e = estimateFinish(RACE_LEGS["tri-703"], [
      { sport: "swim", seconds: 2000, metres: 1000 },   // 2:00 /100 m
      { sport: "bike", seconds: 3600, metres: 30000 },  // 30 km/h
      { sport: "bike", seconds: 1800, metres: 15000 },  // brick bike leg
      { sport: "run", seconds: 1800, metres: 5000 },    // 6:00 /km
    ]);
    expect(e.legs.map((l) => Math.round(l.seconds!))).toEqual([3800, 10800, 7595]);
    expect(Math.round(e.total!)).toBe(3800 + 10800 + 7595);
  });

  it("leaves a sport with nothing logged, and the total, unavailable", () => {
    const e = estimateFinish(RACE_LEGS["tri-olympic"], [
      { sport: "bike", seconds: 3600, metres: 30000 },
      { sport: "run", seconds: 1800, metres: 5000 },
    ]);
    expect(e.legs[0]).toMatchObject({ sport: "swim", count: 0, secPerMetre: null, seconds: null });
    expect(e.total).toBeNull();
  });

  it("ignores missing distances and impossible paces", () => {
    const e = estimateFinish(RACE_LEGS["run-5k"], [
      { sport: "run", seconds: 1800, metres: null },
      { sport: "run", seconds: 1800, metres: 0 },
      { sport: "run", seconds: 60, metres: 5000 },     // 12 s /km: GPS glitch
      { sport: "run", seconds: 1500, metres: 5000 },
      { sport: "bike", seconds: 1500, metres: 5000 },
    ]);
    expect(e.legs[0].count).toBe(1);
    expect(e.total).toBe(1500);
  });
});

describe("formatting", () => {
  it("shows paces the way each sport is talked about", () => {
    expect(formatLegPace("run", 600 / MI, "imperial")).toBe("10:00 /mi");
    expect(formatLegPace("run", 0.3, "metric")).toBe("5:00 /km");
    expect(formatLegPace("bike", 3.6 / 30, "metric")).toBe("30.0 km/h");
    expect(formatLegPace("swim", 1.2, "metric")).toBe("2:00 /100 m");
  });
  it("shows race distances and finish times", () => {
    expect(formatLegDistance("swim", 1900, "metric")).toBe("1,900 m");
    expect(formatLegDistance("swim", 1900, "imperial")).toBe("2,078 yd");
    expect(formatLegDistance("bike", 90000, "imperial")).toBe("55.9 mi");
    expect(formatLegDistance("run", 10000, "metric")).toBe("10 km");
    expect(formatFinish(5 * 3600 + 42 * 60 + 20)).toBe("5 h 42 min");
    expect(formatFinish(24 * 60 + 31)).toBe("24:31");
  });
});
