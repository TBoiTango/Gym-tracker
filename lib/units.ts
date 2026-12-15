// Unit handling. Everything is STORED in base units (metres, seconds, kilograms)
// and only converted for display. Missing values stay null and display as "—",
// never as zero.
import type { UnitSystem } from "./preferences";

export const M_PER_MILE = 1609.344;
export const M_PER_YARD = 0.9144;
export const KG_PER_LB = 0.45359237;

export const metresToMiles = (m: number) => m / M_PER_MILE;
export const milesToMetres = (mi: number) => mi * M_PER_MILE;
export const metresToYards = (m: number) => m / M_PER_YARD;
export const yardsToMetres = (yd: number) => yd * M_PER_YARD;
export const kgToLb = (kg: number) => kg / KG_PER_LB;
export const lbToKg = (lb: number) => lb * KG_PER_LB;

const DASH = "—";
const isNum = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n);

/** Land distance (run, bike): miles or km. */
export function formatDistance(metres: number | null | undefined, units: UnitSystem, digits = 1): string {
  if (!isNum(metres)) return DASH;
  return units === "imperial"
    ? `${metresToMiles(metres).toFixed(digits)} mi`
    : `${(metres / 1000).toFixed(digits)} km`;
}

/** Pool / swim distance: yards or metres, whole numbers. */
export function formatSwimDistance(metres: number | null | undefined, units: UnitSystem): string {
  if (!isNum(metres)) return DASH;
  return units === "imperial"
    ? `${Math.round(metresToYards(metres)).toLocaleString("en-US")} yd`
    : `${Math.round(metres).toLocaleString("en-US")} m`;
}

export function formatWeight(kg: number | null | undefined, units: UnitSystem): string {
  if (!isNum(kg)) return DASH;
  return units === "imperial" ? `${Math.round(kgToLb(kg))} lb` : `${Math.round(kg * 10) / 10} kg`;
}

/** 3725 → "1:02:05", 605 → "10:05". */
export function formatDuration(seconds: number | null | undefined): string {
  if (!isNum(seconds) || seconds < 0) return DASH;
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/**
 * Weighted pace over many activities: total time ÷ total distance — never an
 * average of per-activity averages. Returns seconds per mile/km, or null.
 */
export function weightedPace(
  items: { seconds: number | null; metres: number | null }[],
  units: UnitSystem
): number | null {
  let secs = 0;
  let metres = 0;
  for (const it of items) {
    if (isNum(it.seconds) && isNum(it.metres) && it.metres > 0) {
      secs += it.seconds;
      metres += it.metres;
    }
  }
  if (metres === 0) return null;
  const unitMetres = units === "imperial" ? M_PER_MILE : 1000;
  return secs / (metres / unitMetres);
}

export function formatPace(secPerUnit: number | null, units: UnitSystem): string {
  if (!isNum(secPerUnit)) return DASH;
  return `${formatDuration(secPerUnit)} /${units === "imperial" ? "mi" : "km"}`;
}

/** Swim pace per 100 yd / 100 m, weighted like weightedPace. */
export function weightedSwimPace(
  items: { seconds: number | null; metres: number | null }[],
  units: UnitSystem
): number | null {
  let secs = 0;
  let metres = 0;
  for (const it of items) {
    if (isNum(it.seconds) && isNum(it.metres) && it.metres > 0) {
      secs += it.seconds;
      metres += it.metres;
    }
  }
  if (metres === 0) return null;
  const per100 = units === "imperial" ? 100 * M_PER_YARD : 100;
  return secs / (metres / per100);
}
