// Home-screen health snapshot: last night's sleep, resting heart rate, HRV and
// VO₂ max, each against your own 30-day normal. Missing values say so (never
// zero). Links to the full Health page.
import Link from "next/link";
import { display, METRIC_INFO, summarize, type MetricKey, type Point } from "@/lib/health/metrics";
import { healthSettings, loadMetrics } from "@/lib/health/server";
import { addDays, type ISODate } from "@/lib/plan/dates";
import type { createServerClient } from "@/lib/supabase/server";
import Sparkline from "./Sparkline";

const TILES: { key: MetricKey; short: string; color: string }[] = [
  { key: "sleep_min", short: "Sleep", color: "text-swim-400" },
  { key: "resting_hr", short: "Resting HR", color: "text-run-400" },
  { key: "hrv", short: "HRV", color: "text-bike-400" },
  { key: "vo2max", short: "VO₂ Max", color: "text-accent-400" },
];

export function Trend({ metric, delta }: { metric: MetricKey; delta: number | null }) {
  if (delta == null) return <span className="text-gray-500">building your normal</span>;
  const info = METRIC_INFO[metric];
  const shown = metric.startsWith("sleep_") ? `${Math.round(Math.abs(delta))} min` : `${Math.abs(delta).toFixed(info.decimals)}${info.unit === "%" ? "%" : ` ${info.unit}`}`;
  const tiny = Math.abs(delta) < (metric.startsWith("sleep_") ? 10 : info.decimals ? 0.5 : 1);
  if (tiny) return <span className="text-gray-400">about your normal</span>;
  const good = info.better == null ? null : (delta > 0) === (info.better === "up");
  return (
    <span className={good == null ? "text-gray-300" : good ? "text-green-400" : "text-amber-400"}>
      {delta > 0 ? "▲" : "▼"} {shown} vs normal
    </span>
  );
}

export function latestLabel(p: Point | null, today: ISODate) {
  if (!p) return "";
  if (p.day === today) return "today";
  if (p.day === addDays(today, -1)) return "yesterday";
  return new Date(p.day + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export default async function HealthSnapshot({
  supabase, userId, today,
}: { supabase: ReturnType<typeof createServerClient>; userId: string; today: ISODate }) {
  const [settings, metrics] = await Promise.all([
    healthSettings(supabase, userId),
    loadMetrics(supabase, userId, today, 40, TILES.map((t) => t.key)),
  ]);
  const any = TILES.some((t) => metrics[t.key]?.length);
  if (!any && !settings.connected) {
    return (
      <Link href="/settings#apple-health" className="block rounded-2xl border border-gray-800 bg-gray-900 px-4 py-3 text-sm text-gray-400 hover:border-gray-700">
        <span className="font-semibold text-gray-200">Health Snapshot</span>
        <span className="block text-xs">Connect Apple Health in the iPhone app to see sleep, resting heart rate, HRV and VO₂ max next to your training.</span>
      </Link>
    );
  }
  const from = addDays(today, -14);
  return (
    <section className="rounded-2xl border border-gray-800 bg-gray-900 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-200">Health Snapshot</h2>
        <Link href="/health" className="text-xs font-medium text-accent-400 hover:text-accent-300">See All →</Link>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {TILES.map((t) => {
          const pts = metrics[t.key] ?? [];
          const s = summarize(pts, today);
          const v = s.latest ? display(t.key, s.latest.value) : null;
          return (
            <Link key={t.key} href={`/health#${t.key}`} className="rounded-xl border border-gray-800 bg-gray-950/50 p-3 hover:border-gray-700">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{t.short}</p>
              {v ? (
                <>
                  <p className="mt-0.5 text-lg font-bold tabular-nums">
                    {v.value}<span className="ml-1 text-xs font-medium text-gray-400">{v.unit}</span>
                  </p>
                  <p className="text-[11px] text-gray-500">{latestLabel(s.latest, today)}</p>
                  <Sparkline points={pts.filter((p) => p.day >= from)} from={from} to={today} className={t.color} label={`${t.short}, last two weeks`} />
                  <p className="text-[11px]"><Trend metric={t.key} delta={s.delta} /></p>
                </>
              ) : (
                <p className="mt-1 text-xs text-gray-500">Unavailable</p>
              )}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
