// Structured swim sets. The prescribed total must always equal the sum of the
// segments, so totals are built from segments, never typed separately.

export interface SwimSegment {
  label: string;       // "Easy freestyle warm-up"
  reps: number;        // 4
  distance_m: number;  // per rep, e.g. 50
  rest_s?: number;     // rest between reps
  stroke?: string;     // "freestyle"
}

export const segmentTotal = (s: SwimSegment) => s.reps * s.distance_m;
export const swimTotal = (segs: SwimSegment[]) => segs.reduce((t, s) => t + segmentTotal(s), 0);

/**
 * The template's swim pattern: 100 warm-up, 4×50, n×100, 100 cool-down.
 * 700 → 100 + 4×50 + 3×100 + 100. Any remainder under 100 becomes its own
 * easy segment so the sum is always exact.
 */
export function buildSwimSets(total_m: number, kind: "endurance" | "technique" = "endurance"): SwimSegment[] {
  if (total_m < 300) {
    return [{ label: "Easy freestyle", reps: 1, distance_m: total_m, stroke: "freestyle" }];
  }
  if (total_m < 400) {
    // Too short for the 4×50 block: warm-up, steady middle, cool-down.
    return [
      { label: "Easy freestyle warm-up", reps: 1, distance_m: 100, stroke: "freestyle" },
      { label: "Steady freestyle", reps: 1, distance_m: total_m - 200, stroke: "freestyle" },
      { label: "Easy cool-down", reps: 1, distance_m: 100, stroke: "freestyle" },
    ];
  }
  const segs: SwimSegment[] = [
    { label: kind === "technique" ? "Easy warm-up" : "Easy freestyle warm-up", reps: 1, distance_m: 100, stroke: "freestyle" },
    { label: kind === "technique" ? "Controlled freestyle" : "Freestyle", reps: 4, distance_m: 50, rest_s: 25, stroke: "freestyle" },
  ];
  const main = total_m - 400; // after warm-up, 4×50 and cool-down
  const hundreds = Math.floor(main / 100);
  const remainder = main - hundreds * 100;
  if (hundreds > 0) {
    segs.push({ label: kind === "technique" ? "Relaxed freestyle" : "Freestyle", reps: hundreds, distance_m: 100, rest_s: 25, stroke: "freestyle" });
  }
  if (remainder > 0) segs.push({ label: "Easy freestyle", reps: 1, distance_m: remainder, stroke: "freestyle" });
  segs.push({ label: "Easy cool-down", reps: 1, distance_m: 100, stroke: "freestyle" });
  return segs;
}

/** The pool unit sets are written in. Distances are always stored in metres. */
export type SwimUnit = "m" | "yd";
export const M_PER_YD = 0.9144;
/** Metres → whole pool units (100 yd is stored as 91.44 m and shown as 100 again). */
export const toUnit = (m: number, unit: SwimUnit) => Math.round(unit === "yd" ? m / M_PER_YD : m);
export const fromUnit = (v: number, unit: SwimUnit) => Math.round((unit === "yd" ? v * M_PER_YD : v) * 100) / 100;

export function describeSegment(s: SwimSegment, unit: SwimUnit = "m"): string {
  const per = `${toUnit(s.distance_m, unit)} ${unit}`;
  const dist = s.reps > 1 ? `${s.reps} × ${per}` : per;
  return `${dist} ${s.label.toLowerCase()}${s.rest_s ? ` · ${s.rest_s}s rest` : ""}`;
}
