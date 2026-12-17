// Title Case for labels and workout names: every word capitalized except
// short connecting words (a, the, and, of, to, in…), which stay lowercase
// unless they start the label or follow a colon. Words that already have
// capitals inside them (IRONMAN, VO₂, iPhone) and units (km, mi, min) are
// left as they are.
const SMALL = new Set(["a", "an", "the", "and", "or", "nor", "but", "of", "to", "in", "on", "at", "for", "by", "vs", "vs.", "per", "with", "from", "as", "into", "via"]);
const UNITS = new Set(["km", "mi", "m", "min", "s", "h", "yd", "kg", "lb", "kcal", "bpm", "rpe"]);

function capWord(core: string, smallOk: boolean): string {
  if (/[A-Z]/.test(core.slice(1))) return core;
  if (UNITS.has(core.toLowerCase().replace(/[^a-z]/g, "")) && /^[a-z]+$/.test(core)) return core;
  return core
    .split("-")
    .map((p, i) => (smallOk || i > 0) && SMALL.has(p.toLowerCase()) ? p : p.charAt(0).toUpperCase() + p.slice(1))
    .join("-");
}

export function titleCase(text: string): string {
  let start = true;
  return text.split(" ").map((w) => {
    const m = w.match(/^([^A-Za-z]*)([A-Za-z].*?)([^A-Za-z₂]*)$/);
    if (!m) return w;
    const [, lead, core, trail] = m;
    const out = lead + capWord(core, !start) + trail;
    start = /:$/.test(w);
    return out;
  }).join(" ");
}
