import { describe, it, expect } from "vitest";
import { heaviestSet } from "@/lib/workout/heaviest-set";

describe("heaviestSet", () => {
  it("picks the heaviest set, not the last", () => {
    expect(heaviestSet([135, 155, 175, 155], [10, 8, 5, 8])).toEqual({ weight: 175, reps: 5 });
  });
  it("breaks ties at the same weight by more reps", () => {
    expect(heaviestSet([135, 155, 155], [10, 8, 6])).toEqual({ weight: 155, reps: 8 });
  });
  it("handles missing reps and empty logs", () => {
    expect(heaviestSet([100, 120], [10])).toEqual({ weight: 120, reps: 0 });
    expect(heaviestSet([], [])).toBeNull();
    expect(heaviestSet(null, null)).toBeNull();
  });
});
