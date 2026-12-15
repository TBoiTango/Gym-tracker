// Discipline colour system — the single place that maps a training discipline to
// its colour and label. Class strings are written out in full so Tailwind keeps them.

export type Discipline = "bike" | "swim" | "run" | "strength" | "recovery";

export const DISCIPLINES: Record<
  Discipline,
  { label: string; text: string; bg: string; bgSoft: string; border: string; hex: string }
> = {
  bike:     { label: "Cycling",  text: "text-bike-400",     bg: "bg-bike-500",     bgSoft: "bg-bike-500/10",     border: "border-bike-500/40",     hex: "#3b82f6" },
  swim:     { label: "Swimming", text: "text-swim-400",     bg: "bg-swim-500",     bgSoft: "bg-swim-500/10",     border: "border-swim-500/40",     hex: "#14b8a6" },
  run:      { label: "Running",  text: "text-run-400",      bg: "bg-run-500",      bgSoft: "bg-run-500/10",      border: "border-run-500/40",      hex: "#10b981" },
  strength: { label: "Strength", text: "text-strength-400", bg: "bg-strength-500", bgSoft: "bg-strength-500/10", border: "border-strength-500/40", hex: "#8b5cf6" },
  recovery: { label: "Recovery", text: "text-recovery-400", bg: "bg-recovery-500", bgSoft: "bg-recovery-500/10", border: "border-recovery-500/40", hex: "#f59e0b" },
};

export const DISCIPLINE_ORDER: Discipline[] = ["swim", "bike", "run", "strength", "recovery"];
