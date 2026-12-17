// Discipline colour system — the single place that maps a training discipline to
// its colour and label. Class strings are written out in full so Tailwind keeps them.

import { ACTIVITY, type ActivityType } from "@/lib/activity-types";

export type Discipline = ActivityType;
type Style = { label: string; text: string; bg: string; bgSoft: string; border: string; hex: string };

const HYBRID: Omit<Style, "label">  = { text: "text-hybrid-400",  bg: "bg-hybrid-500",  bgSoft: "bg-hybrid-500/10",  border: "border-hybrid-500/40",  hex: "#e5916c" };
const FLOW: Omit<Style, "label">    = { text: "text-flow-400",    bg: "bg-flow-500",    bgSoft: "bg-flow-500/10",    border: "border-flow-500/40",    hex: "#b59bbd" };
const OUTDOOR: Omit<Style, "label"> = { text: "text-outdoor-400", bg: "bg-outdoor-500", bgSoft: "bg-outdoor-500/10", border: "border-outdoor-500/40", hex: "#abbd8b" };
const SPORTS: Omit<Style, "label">  = { text: "text-sports-400",  bg: "bg-sports-500",  bgSoft: "bg-sports-500/10",  border: "border-sports-500/40",  hex: "#ce8ea9" };
const SWIMLIKE: Omit<Style, "label"> = { text: "text-swim-400", bg: "bg-swim-500", bgSoft: "bg-swim-500/10", border: "border-swim-500/40", hex: "#84c7d2" };

export const DISCIPLINES: Record<Discipline, Style> = {
  bike:     { label: "Cycling",  text: "text-bike-400",     bg: "bg-bike-500",     bgSoft: "bg-bike-500/10",     border: "border-bike-500/40",     hex: "#7798df" },
  swim:     { label: "Swimming", text: "text-swim-400",     bg: "bg-swim-500",     bgSoft: "bg-swim-500/10",     border: "border-swim-500/40",     hex: "#84c7d2" },
  run:      { label: "Running",  text: "text-run-400",      bg: "bg-run-500",      bgSoft: "bg-run-500/10",      border: "border-run-500/40",      hex: "#8bcbad" },
  strength: { label: "Strength", text: "text-strength-400", bg: "bg-strength-500", bgSoft: "bg-strength-500/10", border: "border-strength-500/40", hex: "#9f97bf" },
  recovery: { label: "Recovery", text: "text-recovery-400", bg: "bg-recovery-500", bgSoft: "bg-recovery-500/10", border: "border-recovery-500/40", hex: "#ddb578" },
  // Brick = bike then run; shown in the cycling colour with a run-coloured edge where space allows.
  brick:    { label: "Brick",    text: "text-bike-300",     bg: "bg-bike-400",     bgSoft: "bg-bike-400/10",     border: "border-bike-400/40",     hex: "#94aee6" },
  other:    { label: "Other",    text: "text-gray-300",     bg: "bg-gray-500",     bgSoft: "bg-gray-500/10",     border: "border-gray-500/40",     hex: "#6a707c" },
  hyrox:    { label: ACTIVITY.hyrox.label, ...HYBRID },
  crossfit: { label: ACTIVITY.crossfit.label, ...HYBRID },
  // Rowing shares the water colour.
  row:      { label: ACTIVITY.row.name, ...SWIMLIKE },
  walk:     { label: ACTIVITY.walk.name, ...OUTDOOR },
  hike:     { label: ACTIVITY.hike.name, ...OUTDOOR },
  climb:    { label: ACTIVITY.climb.name, ...OUTDOOR },
  sports:   { label: ACTIVITY.sports.name, ...SPORTS },
  soccer:   { label: ACTIVITY.soccer.name, ...SPORTS },
  mobility: { label: ACTIVITY.mobility.name, ...FLOW },
  pilates:  { label: ACTIVITY.pilates.name, ...FLOW },
};

export const DISCIPLINE_ORDER: Discipline[] = [
  "swim", "bike", "run", "strength", "brick", "hyrox", "crossfit", "row",
  "walk", "hike", "climb", "sports", "mobility", "pilates", "recovery", "other",
];

/** Style for any activity/discipline string, falling back to "other". */
export const disciplineStyle = (d: string | null | undefined) =>
  DISCIPLINES[(d as Discipline)] ?? DISCIPLINES.other;
