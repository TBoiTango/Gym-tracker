import { describe, expect, it } from "vitest";
import { classifySplit, monthlyTotals, shiftMonth, isValidMonth } from "@/lib/stats/monthly";

const TZ = "America/Los_Angeles";

describe("classifySplit", () => {
  it("reads split names from titles", () => {
    expect(classifySplit("Push Day A")).toBe("push");
    expect(classifySplit("Pull Day B")).toBe("pull");
    expect(classifySplit("Legs Day")).toBe("legs");
    expect(classifySplit("Upper A")).toBe("upper");
    expect(classifySplit("Lower Body Day")).toBe("lower");
    expect(classifySplit("Push strength")).toBe("push");
    expect(classifySplit("Back Day")).toBe("pull");
    expect(classifySplit("Chest Day")).toBe("push");
    expect(classifySplit("Full Body")).toBe("full");
    expect(classifySplit(null)).toBe("other");
  });
});

describe("months", () => {
  it("shifts across years", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", -11)).toBe("2026-01");
  });
  it("validates", () => {
    expect(isValidMonth("2026-12")).toBe(true);
    expect(isValidMonth("2026-13")).toBe(false);
    expect(isValidMonth("x")).toBe(false);
  });
});

describe("monthlyTotals", () => {
  const acts = [
    { type: "run", title: "Run", started_at: "2026-12-02T15:00:00Z", duration_s: 1800, distance_m: 5000 },
    { type: "run", title: "Run", started_at: "2026-12-03T15:00:00Z", duration_s: 1200, distance_m: null },
    // 10pm Dec 31 in LA is Jan 1 UTC — belongs to December locally.
    { type: "swim", title: "Swim", started_at: "2027-01-01T06:00:00Z", duration_s: 2400, distance_m: 1500 },
    { type: "strength", title: "Push Day A", started_at: "2026-12-02T20:00:00Z", duration_s: 3600, distance_m: null },
    { type: "strength", title: "Legs Day", started_at: "2026-12-05T20:00:00Z", duration_s: 3000, distance_m: null },
    { type: "brick", title: "Brick", started_at: "2026-12-06T16:00:00Z", duration_s: 5400, distance_m: null },
    { type: "bike", title: "Ride", started_at: "2026-11-20T16:00:00Z", duration_s: 3600, distance_m: 30000 },
  ];
  const segs = [
    { started_at: "2026-12-06T16:00:00Z", type: "bike", duration_s: 3600, distance_m: 32000 },
    { started_at: "2026-12-06T16:00:00Z", type: "transition", duration_s: 120, distance_m: null },
    { started_at: "2026-12-06T16:00:00Z", type: "run", duration_s: 1680, distance_m: 5000 },
  ];
  const t = monthlyTotals(acts, segs, ["2026-11", "2026-12"], TZ);
  const dec = t.get("2026-12")!;

  it("sums known distances and flags missing ones instead of counting zero", () => {
    expect(dec.sports.run.sessions).toBe(3);         // 2 runs + brick run leg
    expect(dec.sports.run.metres).toBe(10000);
    expect(dec.sports.run.missingDistance).toBe(1);
  });
  it("uses the local date for month boundaries", () => {
    expect(dec.sports.swim.metres).toBe(1500);
  });
  it("counts brick legs toward their sport", () => {
    expect(dec.sports.bike.metres).toBe(32000);
    expect(t.get("2026-11")!.sports.bike.metres).toBe(30000);
  });
  it("counts strength by split", () => {
    expect(dec.strength).toBe(2);
    expect(dec.split.push).toBe(1);
    expect(dec.split.legs).toBe(1);
  });
  it("counts sessions and active days", () => {
    expect(dec.count).toBe(6);
    expect(dec.activeDays).toBe(5); // Dec 2, 3, 5, 6, 31
  });
  it("leaves distance unknown for a sport with no distances", () => {
    expect(t.get("2026-11")!.sports.swim.metres).toBeNull();
  });
});

describe("rangeTotals", () => {
  it("totals a Monday–Sunday week by local date with weighted run pace inputs", async () => {
    const { rangeTotals } = await import("@/lib/stats/monthly");
    const acts = [
      { type: "run", title: "Run", started_at: "2026-12-14T15:00:00Z", duration_s: 1800, distance_m: 5000 },   // Mon
      { type: "run", title: "Run", started_at: "2026-12-16T15:00:00Z", duration_s: 600, distance_m: null },    // no distance
      { type: "run", title: "Run", started_at: "2026-12-21T15:00:00Z", duration_s: 1800, distance_m: 5000 },   // next week
      { type: "strength", title: "Pull Day", started_at: "2026-12-15T02:00:00Z", duration_s: 3000, distance_m: null }, // Dec 14, 6pm in LA
    ];
    const w = rangeTotals(acts, [], "America/Los_Angeles", "2026-12-14", "2026-12-20");
    expect(w.sports.run.sessions).toBe(2);
    expect(w.sports.run.metres).toBe(5000);
    expect(w.sports.run.pacedSeconds).toBe(1800);
    expect(w.strength).toBe(1);
    expect(w.split.pull).toBe(1);
    expect(w.count).toBe(3);
  });
});
