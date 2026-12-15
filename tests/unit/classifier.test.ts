import { describe, expect, it } from "vitest";
import { runClassifierTests } from "@/lib/exercise-classifier";
import { parseTheme } from "@/lib/preferences";

describe("exercise classifier", () => {
  it("passes its built-in known-exercise checks", () => {
    expect(runClassifierTests()).toEqual([]);
  });
});

describe("theme preference", () => {
  it("defaults to dark for anything unexpected", () => {
    expect(parseTheme(undefined)).toBe("dark");
    expect(parseTheme("neon")).toBe("dark");
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("system")).toBe("system");
  });
});
