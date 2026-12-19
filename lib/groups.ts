// Groups — shared types and pure helpers (no database access here).
import { addDays, firstOfMonth, mondayOf, type ISODate } from "@/lib/plan/dates";
import { formatDistance, formatDuration, formatSwimDistance, metresToMiles, weightedPace, weightedSwimPace } from "@/lib/units";
import type { UnitSystem } from "@/lib/preferences";

export type GroupRole = "owner" | "admin" | "member";

export type ShareKey =
  | "share_workouts" | "share_distance" | "share_duration" | "share_heart" | "share_plan" | "share_routine" | "share_steps" | "share_health";
export type ShareSettings = Record<ShareKey, boolean>;

/** What a member can switch on or off for each group. Order = order on screen. */
export const SHARE_CATEGORIES: { key: ShareKey; label: string; detail: string }[] = [
  { key: "share_workouts", label: "Workouts", detail: "That you trained, which sport and when. Turn this off to hide all of the below too." },
  { key: "share_distance", label: "Distance and Pace", detail: "Miles, yards and pace for swims, rides and runs." },
  { key: "share_duration", label: "Time", detail: "How long each workout took and your total training time." },
  { key: "share_heart", label: "Heart Rate and Power", detail: "Average and max heart rate, and power, when recorded." },
  { key: "share_plan", label: "Plan Progress", detail: "Your plan's name, your race date and how many key workouts you've done." },
  { key: "share_routine", label: "Today's Workout and Weekly Routine", detail: "What's on your plan today and this week, which ones you've done, and blocks like Vacation (by name)." },
  { key: "share_steps", label: "Daily Steps", detail: "Today's steps and your daily average this week, from Apple Health." },
  { key: "share_health", label: "Sleep and Recovery", detail: "Last night's sleep and your weekly average, resting heart rate, HRV and VO₂ max, from Apple Health when available." },
];

/** Starting switches when creating or joining a group: everything on, shown on the screen before
 *  the member confirms, so training partners see the full picture. Each can be switched off. */
export const DEFAULT_SHARE: ShareSettings = {
  share_workouts: true, share_distance: true, share_duration: true, share_heart: true, share_plan: true,
  share_routine: true, share_steps: true, share_health: true,
};

/** The share switches as arguments for the *_v2 group functions. */
export function shareArgs(s: ShareSettings) {
  return {
    p_share_workouts: s.share_workouts, p_share_distance: s.share_distance, p_share_duration: s.share_duration,
    p_share_heart: s.share_heart, p_share_plan: s.share_plan, p_share_routine: s.share_routine, p_share_steps: s.share_steps,
    p_share_health: s.share_health,
  };
}

/** Read the share checkboxes from a submitted form (unchecked boxes are absent). */
export function shareFromForm(fd: FormData): ShareSettings {
  const out = {} as ShareSettings;
  for (const c of SHARE_CATEGORIES) out[c.key] = fd.get(c.key) === "on";
  return out;
}

export const REACTIONS = [
  { kind: "clap", emoji: "👏", label: "Clap" },
  { kind: "fire", emoji: "🔥", label: "Fire" },
  { kind: "strong", emoji: "💪", label: "Strong" },
] as const;
export type ReactionKind = (typeof REACTIONS)[number]["kind"];
export const isReaction = (k: unknown): k is ReactionKind => REACTIONS.some((r) => r.kind === k);

export type BoardPeriod = "week" | "month";

/** Inclusive local-date range for the leaderboard, from the start of the period up to today. */
export function boardRange(period: BoardPeriod, today: ISODate): { from: ISODate; to: ISODate } {
  return { from: period === "month" ? firstOfMonth(today) : mondayOf(today), to: today };
}

export interface BoardRow {
  user_id: string;
  member_name: string;
  is_me: boolean;
  shares_workouts: boolean;
  active_days: number | null;
  sessions: number | null;
  duration_s: number | null;
  swim_m: number | null;
  bike_m: number | null;
  run_m: number | null;
  key_done: number | null;
  key_required: number | null;
}

/**
 * Consistency ranking: most active days, then most sessions, then most time.
 * Members who don't share workouts are listed last with no rank.
 * Ties share a rank (1, 2, 2, 4).
 */
export function rankBoard(rows: BoardRow[]): (BoardRow & { rank: number | null })[] {
  const sharing = rows.filter((r) => r.shares_workouts);
  const hidden = rows.filter((r) => !r.shares_workouts);
  const key = (r: BoardRow) => [r.active_days ?? 0, r.sessions ?? 0, Number(r.duration_s ?? 0)];
  sharing.sort((a, b) => {
    const ka = key(a), kb = key(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return kb[i] - ka[i];
    return a.member_name.localeCompare(b.member_name);
  });
  const ranked = sharing.map((r) => ({ ...r, rank: 0 as number | null }));
  ranked.forEach((r, i) => {
    const prev = ranked[i - 1];
    const same = prev && key(prev).every((v, j) => v === key(r)[j]);
    r.rank = same ? prev.rank : i + 1;
  });
  return [...ranked, ...hidden.map((r) => ({ ...r, rank: null }))];
}

/** "just now", "12 min ago", "3 h ago", "Yesterday", "Mon 14 Dec". */
export function timeAgo(iso: string, now: Date = new Date(), timeZone?: string): string {
  const t = new Date(iso);
  const s = Math.round((now.getTime() - t.getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  const localDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone });
  const today = localDay(now);
  if (localDay(t) === today) return `${Math.floor(s / 3600)} h ago`;
  if (localDay(t) === addDays(today, -1)) return "Yesterday";
  return t.toLocaleDateString("en-US", { timeZone, weekday: "short", month: "short", day: "numeric" });
}

export const ROLE_LABEL: Record<GroupRole, string> = { owner: "Owner", admin: "Admin", member: "Member" };

/** Friendly messages for errors the database functions raise. */
export function groupErrorMessage(code: string | undefined): string | null {
  switch (code) {
    case "invite": return "That invite link isn't valid any more. Ask for a new one.";
    case "full": return "That group is full (50 members).";
    case "limit": return "You're in the maximum of 20 groups.";
    case "owner": return "Hand ownership to another member before you leave, or remove everyone else first.";
    case "name": return "Give the group a name (up to 60 characters).";
    case "event": return "Give the event a title, date and time.";
    case "comment": return "Comments can be 1–500 characters.";
    case "allowed": return "You don't have permission to do that.";
    case "save": return "Something went wrong. Try again.";
    default: return null;
  }
}

// ── Feed card figures ───────────────────────────────────────────────────────

export interface FeedFigures {
  type: string;
  duration_s: number | null;
  distance_m: number | null;
  avg_hr: number | null;
  avg_power_w: number | null;
}

/**
 * The short figures shown on a feed card, e.g. ["5.0 mi", "30:00", "6:02 /mi", "♥ 150"].
 * Missing values are left out rather than shown as zero; pace uses total time ÷ distance.
 */
export function feedFigures(a: FeedFigures, units: UnitSystem): string[] {
  const out: string[] = [];
  const dist = a.distance_m != null && a.distance_m > 0 ? Number(a.distance_m) : null;
  const secs = a.duration_s != null && a.duration_s > 0 ? a.duration_s : null;
  if (dist != null) out.push(a.type === "swim" ? formatSwimDistance(dist, units) : formatDistance(dist, units));
  if (secs != null) out.push(formatDuration(secs));
  if (dist != null && secs != null) {
    if (a.type === "run" || a.type === "walk" || a.type === "hike") {
      const p = weightedPace([{ seconds: secs, metres: dist }], units);
      if (p != null) out.push(`${formatDuration(p)} /${units === "imperial" ? "mi" : "km"}`);
    } else if (a.type === "swim") {
      const p = weightedSwimPace([{ seconds: secs, metres: dist }], units);
      if (p != null) out.push(`${formatDuration(p)} /100${units === "imperial" ? "yd" : "m"}`);
    } else if (a.type === "bike") {
      const hours = secs / 3600;
      const speed = units === "imperial" ? metresToMiles(dist) / hours : dist / 1000 / hours;
      out.push(`${speed.toFixed(1)} ${units === "imperial" ? "mph" : "km/h"}`);
    }
  }
  if (a.avg_hr != null) out.push(`♥ ${a.avg_hr}`);
  if (a.avg_power_w != null) out.push(`${a.avg_power_w} W`);
  return out;
}
