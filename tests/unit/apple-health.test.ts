import { describe, expect, it } from "vitest";
import {
  heartRateSummary, humanize, mapType, overlapsExisting, parseBatch, toActivityRow, MAX_BATCH, type AppleWorkout,
} from "@/lib/health/apple";

const base: AppleWorkout = {
  id: "6F9619FF-8B86-D011-B42D-00C04FC964FF",
  type: "running",
  start: "2026-11-20T15:00:00.000Z",
  end: "2026-11-20T15:45:00.000Z",
  duration_s: 2700,
  distance_m: 8046.7,
};

describe("mapType", () => {
  it("maps triathlon sports and their indoor variants", () => {
    expect(mapType("running")).toBe("run");
    expect(mapType("runningTreadmill")).toBe("run");
    expect(mapType("cycling")).toBe("bike");
    expect(mapType("bikingStationary")).toBe("bike");
    expect(mapType("swimmingOpenWater")).toBe("swim");
    expect(mapType("traditionalStrengthTraining")).toBe("strength");
    expect(mapType("yoga")).toBe("mobility");
    expect(mapType("golf")).toBe("other");
  });
  it("humanizes unknown types for the title", () => {
    expect(humanize("highIntensityIntervalTraining")).toBe("High intensity interval training");
  });
});

describe("toActivityRow", () => {
  it("keeps metres and seconds and uses the HealthKit id", () => {
    const r = toActivityRow(base);
    expect(r).toMatchObject({ type: "run", title: "Run", duration_s: 2700, distance_m: 8046.7, external_id: base.id, source: "import:apple_health" });
  });
  it("leaves unrecorded figures null rather than zero", () => {
    const r = toActivityRow({ ...base, distance_m: 0, avg_hr: null, max_hr: 0 });
    expect(r.distance_m).toBeNull();
    expect(r.avg_hr).toBeNull();
    expect(r.max_hr).toBeNull();
  });
  it("keeps the calories Apple Health recorded", () => {
    expect(toActivityRow({ ...base, energy_kcal: 247.6 }).energy_kcal).toBe(248);
    expect(toActivityRow({ ...base, energy_kcal: 0 }).energy_kcal).toBeNull();
    expect(toActivityRow({ ...base, energy_kcal: null }).energy_kcal).toBeNull();
  });
  it("sets environment from type and metadata", () => {
    expect(toActivityRow({ ...base, type: "runningTreadmill" }).environment).toBe("indoor");
    expect(toActivityRow({ ...base, indoor: false }).environment).toBe("outdoor");
    expect(toActivityRow({ ...base, type: "swimming", swim_location: "pool" }).environment).toBe("pool");
    expect(toActivityRow({ ...base, type: "swimmingOpenWater" }).environment).toBe("open_water");
    expect(toActivityRow({ ...base, type: "cycling" }).environment).toBeNull();
  });
  it("drops distance for strength", () => {
    expect(toActivityRow({ ...base, type: "functionalStrengthTraining", distance_m: 300 }).distance_m).toBeNull();
  });
});

describe("parseBatch", () => {
  it("rejects bad items and duplicates but keeps good ones", () => {
    const out = parseBatch({ workouts: [base, base, { ...base, id: "x" }, { ...base, id: "AAAAAAAA-1", end: "2026-11-20T14:00:00Z" }, { ...base, id: "BBBBBBBB-1", type: "<script>" }] });
    expect(out.workouts).toHaveLength(1);
    expect(out.rejected).toBe(4);
  });
  it("refuses a wrong body or an oversized batch", () => {
    expect(() => parseBatch({})).toThrow();
    expect(() => parseBatch({ workouts: Array(MAX_BATCH + 1).fill(base) })).toThrow();
  });
});

describe("overlapsExisting", () => {
  const row = toActivityRow(base);
  it("matches a hand-logged run at the same time", () => {
    expect(overlapsExisting(row, [{ type: "run", started_at: "2026-11-20T15:05:00Z", ended_at: "2026-11-20T15:50:00Z", duration_s: 2700 }])).toBe(true);
  });
  it("matches a manual brick for an Apple ride", () => {
    const ride = toActivityRow({ ...base, type: "cycling" });
    expect(overlapsExisting(ride, [{ type: "brick", started_at: "2026-11-20T14:50:00Z", ended_at: null, duration_s: 5400 }])).toBe(true);
  });
  it("ignores other sports and other times", () => {
    expect(overlapsExisting(row, [{ type: "swim", started_at: "2026-11-20T15:00:00Z", ended_at: "2026-11-20T15:45:00Z", duration_s: 2700 }])).toBe(false);
    expect(overlapsExisting(row, [{ type: "run", started_at: "2026-11-20T18:00:00Z", ended_at: null, duration_s: null }])).toBe(false);
  });
});

describe("heartRateSummary", () => {
  it("averages plausible samples and reports none as null", () => {
    expect(heartRateSummary([120, 140, 160, 0, 400])).toEqual({ avg_hr: 140, max_hr: 160 });
    expect(heartRateSummary([])).toEqual({ avg_hr: null, max_hr: null });
  });
});
