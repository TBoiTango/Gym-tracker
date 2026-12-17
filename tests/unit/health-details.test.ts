import { describe, expect, it } from "vitest";
import { bucketHeartRate, cleanHr, cleanLaps, timeInZones, zoneRanges, MAX_HR_POINTS } from "@/lib/health/details";
import { parseBatch } from "@/lib/health/apple";

const start = Date.parse("2026-12-16T15:00:00Z");

describe("bucketHeartRate", () => {
  it("averages samples into 10 s buckets for short workouts", () => {
    const samples = [
      { t: start + 1000, bpm: 100 }, { t: start + 5000, bpm: 110 },
      { t: start + 12_000, bpm: 120 }, { t: start + 25_000, bpm: 130 },
    ];
    expect(bucketHeartRate(samples, start, start + 30_000)).toEqual([[0, 105], [10, 120], [20, 130]]);
  });
  it("drops implausible and out-of-window samples", () => {
    const samples = [{ t: start - 1000, bpm: 100 }, { t: start + 1000, bpm: 10 }, { t: start + 2000, bpm: 300 }, { t: start + 3000, bpm: 90 }];
    expect(bucketHeartRate(samples, start, start + 60_000)).toEqual([[0, 90]]);
  });
  it("never returns more than the point limit, even for a 6-hour ride", () => {
    const end = start + 6 * 3600_000;
    const samples = Array.from({ length: 6 * 3600 / 5 }, (_, i) => ({ t: start + i * 5000, bpm: 120 + (i % 20) }));
    const out = bucketHeartRate(samples, start, end);
    expect(out.length).toBeLessThanOrEqual(MAX_HR_POINTS);
    expect(out.length).toBeGreaterThan(600);
    expect(out[1][0] - out[0][0]).toBeGreaterThanOrEqual(30);
  });
});

describe("cleanHr / cleanLaps", () => {
  it("keeps ordered, plausible points only", () => {
    expect(cleanHr([[0, 100], [10, 300], [10, 101], [20, 110.4], ["x", 1], [30, 120]])).toEqual([[0, 100], [10, 101], [20, 110], [30, 120]]);
  });
  it("returns null when fewer than two points remain", () => {
    expect(cleanHr([[0, 100]])).toBeNull();
    expect(cleanHr("nope")).toBeNull();
  });
  it("keeps laps with a positive duration; unknown distance stays null", () => {
    expect(cleanLaps([{ start_s: 0, duration_s: 300, distance_m: 1000.04 }, { start_s: 300, duration_s: 0 }, { start_s: 300, duration_s: 280 }]))
      .toEqual([{ start_s: 0, duration_s: 300, distance_m: 1000 }, { start_s: 300, duration_s: 280, distance_m: null }]);
  });
});

describe("zones", () => {
  it("counts time per zone from max HR, below Z1 separately", () => {
    // max 200: Z1 100–119, Z2 120–139, Z3 140–159, Z4 160–179, Z5 180+
    const hr: [number, number][] = [[0, 90], [60, 125], [120, 150], [180, 185], [240, 165]];
    const { seconds, below } = timeInZones(hr, 200);
    expect(below).toBe(60);
    expect(seconds).toEqual([0, 60, 60, 60, 60]);
  });
  it("does not count recording gaps longer than 2 minutes", () => {
    const { seconds } = timeInZones([[0, 130], [600, 130]], 200);
    expect(seconds[1]).toBe(120 + 120);
  });
  it("gives bpm ranges", () => {
    expect(zoneRanges(190)[1]).toEqual({ name: "Z2", label: "Endurance", lo: 114, hi: 132 });
    expect(zoneRanges(190)[4].hi).toBeNull();
  });
});

describe("parseBatch with detail", () => {
  const w = { id: "ABCDEF12-3456", type: "cycling", start: "2026-12-16T15:00:00Z", end: "2026-12-16T15:30:00Z", duration_s: 1800 };
  it("accepts a trace and laps", () => {
    expect(parseBatch({ workouts: [{ ...w, hr: [[0, 100], [10, 110]], laps: [] }] }).workouts).toHaveLength(1);
  });
  it("rejects a trace that isn't an array", () => {
    expect(parseBatch({ workouts: [{ ...w, hr: "x" }] }).rejected).toBe(1);
  });
});
