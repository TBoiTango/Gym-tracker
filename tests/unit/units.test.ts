import { describe, expect, it } from "vitest";
import {
  formatDistance, formatSwimDistance, formatWeight, formatDuration,
  weightedPace, formatPace, weightedSwimPace, milesToMetres, lbToKg, kgToLb,
} from "@/lib/units";

describe("distance", () => {
  it("formats land distance in both systems", () => {
    expect(formatDistance(milesToMetres(13.1), "imperial")).toBe("13.1 mi");
    expect(formatDistance(21097.5, "metric")).toBe("21.1 km");
  });
  it("formats swim distance as whole yards/metres", () => {
    expect(formatSwimDistance(700, "metric")).toBe("700 m");
    expect(formatSwimDistance(700, "imperial")).toBe("766 yd");
    expect(formatSwimDistance(1931, "metric")).toBe("1,931 m"); // 70.3 swim
  });
  it("shows missing values as a dash, never zero", () => {
    expect(formatDistance(null, "metric")).toBe("—");
    expect(formatSwimDistance(undefined, "imperial")).toBe("—");
    expect(formatWeight(null, "imperial")).toBe("—");
    expect(formatDuration(null)).toBe("—");
    expect(formatPace(null, "metric")).toBe("—");
  });
  it("keeps zero as a real value", () => {
    expect(formatDistance(0, "metric")).toBe("0.0 km");
  });
});

describe("weight", () => {
  it("round-trips lb and kg", () => {
    expect(kgToLb(lbToKg(205))).toBeCloseTo(205, 10);
    expect(formatWeight(lbToKg(205), "imperial")).toBe("205 lb");
    expect(formatWeight(lbToKg(205), "metric")).toBe("93 kg");
  });
});

describe("duration", () => {
  it("formats minutes and hours", () => {
    expect(formatDuration(605)).toBe("10:05");
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(formatDuration(0)).toBe("0:00");
  });
});

describe("weighted pace", () => {
  it("uses total time ÷ total distance, not the mean of averages", () => {
    // 1 mile in 8:00 and 5 miles in 50:00 → 58 min / 6 mi = 9:40 /mi.
    // (Averaging the two paces would wrongly give 9:00 /mi.)
    const pace = weightedPace(
      [
        { seconds: 480, metres: milesToMetres(1) },
        { seconds: 3000, metres: milesToMetres(5) },
      ],
      "imperial"
    );
    expect(formatPace(pace, "imperial")).toBe("9:40 /mi");
  });
  it("ignores activities with missing time or distance", () => {
    const pace = weightedPace(
      [
        { seconds: 300, metres: 1000 },
        { seconds: null, metres: 5000 },
        { seconds: 900, metres: null },
      ],
      "metric"
    );
    expect(formatPace(pace, "metric")).toBe("5:00 /km");
  });
  it("returns null when there is no usable data", () => {
    expect(weightedPace([], "metric")).toBeNull();
    expect(weightedPace([{ seconds: 600, metres: 0 }], "metric")).toBeNull();
  });
  it("computes swim pace per 100 m", () => {
    const pace = weightedSwimPace([{ seconds: 840, metres: 700 }], "metric");
    expect(formatDuration(pace)).toBe("2:00");
  });
});
