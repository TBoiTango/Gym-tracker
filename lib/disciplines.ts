// Discipline colour system — the single place that maps a training discipline to
// its colour and label. Class strings are written out in full so Tailwind keeps them.

export type Discipline = "bike" | "swim" | "run" | "strength" | "recovery" | "brick" | "other";

export const DISCIPLINES: Record<
  Discipline,
  { label: string; text: string; bg: string; bgSoft: string; border: string; hex: string }
> = {
  bike:     { label: "Cycling",  text: "text-bike-400",     bg: "bg-bike-500",     bgSoft: "bg-bike-500/10",     border: "border-bike-500/40",     hex: "#7798df" },
  swim:     { label: "Swimming", text: "text-swim-400",     bg: "bg-swim-500",     bgSoft: "bg-swim-500/10",     border: "border-swim-500/40",     hex: "#84c7d2" },
  run:      { label: "Running",  text: "text-run-400",      bg: "bg-run-500",      bgSoft: "bg-run-500/10",      border: "border-run-500/40",      hex: "#8bcbad" },
  strength: { label: "Strength", text: "text-strength-400", bg: "bg-strength-500", bgSoft: "bg-strength-500/10", border: "border-strength-500/40", hex: "#9f97bf" },
  recovery: { label: "Recovery", text: "text-recovery-400", bg: "bg-recovery-500", bgSoft: "bg-recovery-500/10", border: "border-recovery-500/40", hex: "#ddb578" },
  // Brick = bike then run; shown in the cycling colour with a run-coloured edge where space allows.
  brick:    { label: "Brick",    text: "text-bike-300",     bg: "bg-bike-400",     bgSoft: "bg-bike-400/10",     border: "border-bike-400/40",     hex: "#94aee6" },
  other:    { label: "Other",    text: "text-gray-300",     bg: "bg-gray-500",     bgSoft: "bg-gray-500/10",     border: "border-gray-500/40",     hex: "#6a707c" },
};

export const DISCIPLINE_ORDER: Discipline[] = ["swim", "bike", "run", "strength", "brick", "recovery", "other"];

/** Style for any activity/discipline string, falling back to "other". */
export const disciplineStyle = (d: string | null | undefined) =>
  DISCIPLINES[(d as Discipline)] ?? DISCIPLINES.other;
