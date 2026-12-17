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
