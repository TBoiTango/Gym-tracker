// Heart-rate trace, time in zones and laps for one workout. Server component:
// plain SVG, no chart library. Shows only what a device recorded.
import { timeInZones, zoneRanges, type HrPoint, type Lap } from "@/lib/health/details";
import { formatDistance, formatDuration, formatSwimDistance } from "@/lib/units";
import type { UnitSystem } from "@/lib/preferences";

const ZONE_BG = ["bg-gray-500", "bg-swim-500", "bg-run-500", "bg-yellow-500", "bg-red-500"];

function clock(s: number): string {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${String(m).padStart(2, "0")}` : `${m}m`;
}

export function HeartRateChart({ hr, avg, max }: { hr: HrPoint[]; avg: number | null; max: number | null }) {
  const W = 320, H = 120, P = 4;
  const end = hr[hr.length - 1][0] || 1;
  const vals = hr.map((p) => p[1]);
  const lo = Math.max(30, Math.floor((Math.min(...vals) - 5) / 10) * 10);
  const hi = Math.ceil((Math.max(...vals) + 5) / 10) * 10;
  const x = (t: number) => P + (t / end) * (W - 2 * P);
  const y = (b: number) => P + (1 - (b - lo) / Math.max(1, hi - lo)) * (H - 2 * P);
  // Break the line where the recording has a gap of more than 2 minutes.
  let d = "";
  hr.forEach(([t, b], i) => { d += `${i === 0 || t - hr[i - 1][0] > 120 ? "M" : "L"}${x(t).toFixed(1)},${y(b).toFixed(1)}`; });
  const ticks = [0, 0.5, 1].map((f) => Math.round(f * end));
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-32 w-full" role="img" aria-label={`Heart rate over the workout, ${lo} to ${hi} bpm`} preserveAspectRatio="none">
        {[lo, Math.round((lo + hi) / 2), hi].map((b) => (
          <line key={b} x1={P} x2={W - P} y1={y(b)} y2={y(b)} className="stroke-gray-800" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        ))}
        {avg != null && avg > lo && avg < hi && (
          <line x1={P} x2={W - P} y1={y(avg)} y2={y(avg)} className="stroke-gray-500" strokeDasharray="4 4" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        )}
        <path d={d} fill="none" className="stroke-red-400" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption className="mt-1 flex justify-between text-[11px] text-gray-500 tabular">
        {ticks.map((t, i) => <span key={i}>{clock(t)}</span>)}
      </figcaption>
      <p className="mt-1 text-[11px] text-gray-500">
        {lo}–{hi} bpm{avg != null && <> · dashed line = average {avg}</>}{max != null && <> · peak {max}</>}
      </p>
    </figure>
  );
}

export function ZonesCard({ hr, hrMax, form }: { hr: HrPoint[]; hrMax: number | null; form: React.ReactNode }) {
  if (hrMax == null) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-gray-400">Time in heart-rate zones needs your max heart rate. Use the highest number you&apos;ve seen in a hard race or test, not an age formula.</p>
        {form}
      </div>
    );
  }
  const { seconds, below } = timeInZones(hr, hrMax);
  const total = Math.max(1, seconds.reduce((a, b) => a + b, 0) + below);
  const ranges = zoneRanges(hrMax);
  return (
    <div className="space-y-2">
      <ul className="space-y-1.5">
        {ranges.map((z, i) => (
          <li key={z.name} className="grid grid-cols-[5.5rem_1fr_3.5rem] items-center gap-2 text-sm">
            <span><span className="font-semibold">{z.name}</span> <span className="text-[11px] text-gray-500">{z.lo}{z.hi ? `–${z.hi}` : "+"}</span></span>
            <span className="h-2 rounded-full bg-gray-800">
              <span className={`block h-2 rounded-full ${ZONE_BG[i]}`} style={{ width: `${(seconds[i] / total) * 100}%` }} />
            </span>
            <span className="tabular text-right text-gray-300">{seconds[i] ? formatDuration(Math.round(seconds[i])) : "—"}</span>
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-gray-500">
        Zones from your max HR of {hrMax} bpm.{below > 30 && <> {formatDuration(Math.round(below))} below Z1.</>}
      </p>
      <details className="text-xs text-gray-500">
        <summary className="cursor-pointer">Change max heart rate</summary>
        <div className="mt-2">{form}</div>
      </details>
    </div>
  );
}

export function LapsTable({ laps, type, units }: { laps: Lap[]; type: string; units: UnitSystem }) {
  const fmtDist = (m: number | null) => (type === "swim" ? formatSwimDistance(m, units) : formatDistance(m, units, 2));
  const anyDist = laps.some((l) => l.distance_m != null);
  return (
    <table className="w-full text-sm tabular">
      <thead className="text-left text-[11px] uppercase tracking-wider text-gray-500">
        <tr><th className="py-1 font-medium">Lap</th><th className="py-1 font-medium">Time</th>{anyDist && <th className="py-1 text-right font-medium">Distance</th>}</tr>
      </thead>
      <tbody className="divide-y divide-gray-800">
        {laps.map((l, i) => (
          <tr key={i}>
            <td className="py-1.5 text-gray-400">{i + 1}</td>
            <td className="py-1.5">{formatDuration(l.duration_s)}</td>
            {anyDist && <td className="py-1.5 text-right">{fmtDist(l.distance_m)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
