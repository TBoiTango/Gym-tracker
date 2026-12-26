/** The heaviest set from a logged exercise: most weight, and the most reps at that weight. */
export function heaviestSet(
  weights: readonly (number | null | undefined)[] | null | undefined,
  reps: readonly (number | null | undefined)[] | null | undefined,
): { weight: number; reps: number } | null {
  if (!weights?.length) return null;
  let best: { weight: number; reps: number } | null = null;
  weights.forEach((w, i) => {
    const weight = Number(w) || 0;
    const r = Number(reps?.[i]) || 0;
    if (!best || weight > best.weight || (weight === best.weight && r > best.reps)) {
      best = { weight, reps: r };
    }
  });
  return best;
}
