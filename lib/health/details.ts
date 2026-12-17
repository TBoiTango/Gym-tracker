// Per-workout detail recorded by a device: the heart-rate trace and laps.
// Pure functions, shared by the iPhone app (which builds them from HealthKit
// samples), the sync route (which checks them again) and the activity page.
//
// Nothing here is estimated: a trace is the device's own samples averaged
// into time buckets, and zones are only worked out from a max heart rate the
// athlete entered.

/** [seconds from the workout start, bpm] */
export type HrPoint = [number, number];
export type Lap = { start_s: number; duration_s: number; distance_m: number | null };

export const MAX_HR_POINTS = 720;
export const MAX_LAPS = 200;

/**
 * Average heart-rate samples into equal time buckets (at least 10 s, wider for
 * long workouts so there are at most MAX_HR_POINTS points).
 */
export function bucketHeartRate(
  samples: { t: number; bpm: number }[],
  startMs: number,
  endMs: number,
  maxPoints = MAX_HR_POINTS,
): HrPoint[] {
  const span = Math.max(1, (endMs - startMs) / 1000);
  const width = Math.max(10, Math.ceil(span / maxPoints / 5) * 5);
  const sums = new Map<number, { s: number; n: number }>();
  for (const { t, bpm } of samples) {
    if (!Number.isFinite(t) || !Number.isFinite(bpm) || bpm <= 20 || bpm >= 250) continue;
    const off = (t - startMs) / 1000;
    if (off < 0 || off > span) continue;
    const b = Math.floor(off / width);
    const cur = sums.get(b) ?? { s: 0, n: 0 };
    cur.s += bpm; cur.n += 1;
    sums.set(b, cur);
  }
  return Array.from(sums.entries())
    .sort((a, b) => a[0] - b[0])
    .slice(0, maxPoints)
    .map(([b, { s, n }]) => [b * width, Math.round(s / n)] as HrPoint);
}

/** Keep only well-formed points, in order. Returns null when nothing usable is left. */
export function cleanHr(v: unknown): HrPoint[] | null {
  if (!Array.isArray(v)) return null;
  const out: HrPoint[] = [];
  let last = -1;
  for (const p of v.slice(0, MAX_HR_POINTS)) {
    if (!Array.isArray(p) || p.length !== 2) continue;
    const [t, bpm] = p;
    if (typeof t !== "number" || typeof bpm !== "number" || !Number.isFinite(t) || !Number.isFinite(bpm)) continue;
    if (t < 0 || t > 7 * 86400 || t <= last || bpm <= 20 || bpm >= 250) continue;
    out.push([Math.round(t), Math.round(bpm)]);
    last = t;
  }
  return out.length >= 2 ? out : null;
}

export function cleanLaps(v: unknown): Lap[] | null {
  if (!Array.isArray(v)) return null;
  const out: Lap[] = [];
  for (const l of v.slice(0, MAX_LAPS)) {
    if (!l || typeof l !== "object") continue;
    const { start_s, duration_s, distance_m } = l as Record<string, unknown>;
    if (typeof start_s !== "number" || !Number.isFinite(start_s) || start_s < 0 || start_s > 7 * 86400) continue;
    if (typeof duration_s !== "number" || !Number.isFinite(duration_s) || duration_s <= 0 || duration_s > 7 * 86400) continue;
    const d = typeof distance_m === "number" && Number.isFinite(distance_m) && distance_m > 0 && distance_m < 1_000_000
      ? Math.round(distance_m * 10) / 10 : null;
    out.push({ start_s: Math.round(start_s), duration_s: Math.round(duration_s), distance_m: d });
  }
  return out.length ? out : null;
}

/** Zone bounds as a share of max heart rate (the common five-zone model). */
export const ZONES = [
  { name: "Z1", label: "Recovery",  from: 0.5, to: 0.6 },
  { name: "Z2", label: "Endurance", from: 0.6, to: 0.7 },
  { name: "Z3", label: "Tempo",     from: 0.7, to: 0.8 },
  { name: "Z4", label: "Threshold", from: 0.8, to: 0.9 },
  { name: "Z5", label: "Max",       from: 0.9, to: Infinity },
] as const;

/**
 * Seconds spent in each zone. Each point stands for the time until the next
 * point (capped at 2 minutes, so a gap in the recording isn't counted).
 * Time below 50 % of max isn't in any zone.
 */
export function timeInZones(hr: HrPoint[], hrMax: number): { seconds: number[]; below: number } {
  const seconds = ZONES.map(() => 0);
  let below = 0;
  for (let i = 0; i < hr.length; i++) {
    const next = hr[i + 1]?.[0];
    const dt = next != null ? Math.min(120, next - hr[i][0]) : Math.min(120, i > 0 ? hr[i][0] - hr[i - 1][0] : 10);
    const pct = hr[i][1] / hrMax;
    const z = ZONES.findIndex((zn) => pct >= zn.from && pct < zn.to);
    if (z >= 0) seconds[z] += dt; else below += dt;
  }
  return { seconds, below };
}

/** Bpm range of each zone for a max heart rate. */
export function zoneRanges(hrMax: number): { name: string; label: string; lo: number; hi: number | null }[] {
  return ZONES.map((z) => ({
    name: z.name, label: z.label,
    lo: Math.round(z.from * hrMax),
    hi: Number.isFinite(z.to) ? Math.round(z.to * hrMax) - 1 : null,
  }));
}
