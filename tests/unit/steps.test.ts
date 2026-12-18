import { describe, expect, it } from "vitest";
import { parseSteps, toDaySteps } from "@/lib/health/steps";

describe("steps", () => {
  it("one row per day, rounded, sorted, nothing for missing days", () => {
    const local = (y: number, m: number, d: number) => new Date(y, m - 1, d, 0, 0, 0).toISOString();
    const out = toDaySteps([
      { startDate: local(2026, 12, 16), value: 8431.6 },
      { startDate: local(2026, 12, 14), value: 1200 },
      { startDate: local(2026, 12, 15), value: -5 },
    ]);
    expect(out).toEqual([{ day: "2026-12-14", steps: 1200 }, { day: "2026-12-16", steps: 8432 }]);
  });

  it("accepts a valid batch and refuses bad ones", () => {
    expect(parseSteps({ days: [{ day: "2026-12-16", steps: 9000 }] }, "2026-12-17")).toHaveLength(1);
    expect(() => parseSteps({ days: [{ day: "2026-12-20", steps: 9000 }] }, "2026-12-17")).toThrow();
    expect(() => parseSteps({ days: [{ day: "2026-12-16", steps: 9000.5 }] }, "2026-12-17")).toThrow();
    expect(() => parseSteps({ days: [{ day: "2026-12-16", steps: 300000 }] }, "2026-12-17")).toThrow();
    expect(() => parseSteps({ nope: 1 }, "2026-12-17")).toThrow();
    expect(() => parseSteps({ days: Array.from({ length: 121 }, () => ({ day: "2026-12-16", steps: 1 })) }, "2026-12-17")).toThrow();
  });
});

import { isPhoneSource, pickDaySteps } from "@/lib/health/steps";

describe("pickDaySteps", () => {
  const merged = [{ day: "2026-12-16", steps: 5000 }, { day: "2026-12-17", steps: 7000 }];
  const at = (h: number, d = 16) => new Date(2026, 11, d, h).toISOString();
  const samples = [
    { startDate: at(8), value: 3000, sourceName: "Tango's iPhone", sourceId: "com.apple.health.ABC" },
    { startDate: at(9), value: 6000, sourceName: "Oura", sourceId: "com.ouraring.oura" },
    { startDate: at(18), value: 5500, sourceName: "Oura", sourceId: "com.ouraring.oura" },
  ];

  it("uses the wearable's own count on days it has one", () => {
    const out = pickDaySteps(merged, samples, "wearable");
    expect(out).toEqual([
      { day: "2026-12-16", steps: 11500, device: "Oura" },
      { day: "2026-12-17", steps: 7000, device: null },
    ]);
  });

  it("keeps Apple Health's total when asked", () => {
    expect(pickDaySteps(merged, samples, "health").map((d) => d.steps)).toEqual([5000, 7000]);
  });

  it("picks the wearable with the most steps and names an Apple Watch plainly", () => {
    const out = pickDaySteps([], [
      { startDate: at(9), value: 4000, sourceName: "Oura", sourceId: "com.ouraring.oura" },
      { startDate: at(10), value: 9000, sourceName: "Tango's Apple Watch", sourceId: "com.apple.health.W1" },
    ], "wearable");
    expect(out).toEqual([{ day: "2026-12-16", steps: 9000, device: "Apple Watch" }]);
  });

  it("treats the iPhone as a phone, not a wearable", () => {
    expect(isPhoneSource({ sourceName: "Tango's iPhone", sourceId: "com.apple.health.X" })).toBe(true);
    expect(isPhoneSource({ sourceName: "Oura", sourceId: "com.ouraring.oura" })).toBe(false);
  });
});
