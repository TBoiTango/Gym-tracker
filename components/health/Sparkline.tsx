// A small server-rendered line chart for daily values. Gaps in the data stay
// gaps (no line is drawn across days with nothing recorded).
import type { Point } from "@/lib/health/metrics";
import { addDays, type ISODate } from "@/lib/plan/dates";

export default function Sparkline({
  points, from, to, className = "text-accent-400", height = 36, goal, label, gapDays = 2,
}: {
  points: Point[]; from: ISODate; to: ISODate; className?: string; height?: number; goal?: number | null; label: string;
  /** Points further apart than this many days are not joined. */
  gapDays?: number;
}) {
  if (!points.length) return null;
  const width = 200;
  const span = Math.max(1, (Date.parse(to) - Date.parse(from)) / 86_400_000);
  const vals = points.map((p) => p.value).concat(goal != null ? [goal] : []);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.12;
  lo -= pad; hi += pad;
  const x = (d: ISODate) => ((Date.parse(d) - Date.parse(from)) / 86_400_000 / span) * width;
  const y = (v: number) => height - ((v - lo) / (hi - lo)) * height;

  // Split into runs of consecutive days so missing days aren't bridged (allow one missing day).
  const runs: Point[][] = [];
  for (const p of points) {
    const last = runs.at(-1)?.at(-1);
    if (last && p.day <= addDays(last.day, gapDays)) runs.at(-1)!.push(p);
    else runs.push([p]);
  }
  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className={`h-9 w-full ${className}`} role="img" aria-label={label}>
      {goal != null && <line x1={0} x2={width} y1={y(goal)} y2={y(goal)} stroke="currentColor" strokeOpacity={0.35} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
      {runs.map((run, i) =>
        run.length === 1 ? (
          <circle key={i} cx={x(run[0].day)} cy={y(run[0].value)} r={1.8} fill="currentColor" />
        ) : (
          <polyline key={i} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"
            points={run.map((p) => `${x(p.day).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ")} />
        ),
      )}
    </svg>
  );
}
