// Fitness, fatigue and form on the Health page, from the training you've
// logged and, when Apple Health has them, your HRV and resting heart rate.
// Read-only: it never changes your plan.
import { addDays, todayIn, type ISODate } from "@/lib/plan/dates";
import { activityLoad, formState, loadSeries, type HrRef, type LoadPoint, type LoadSource } from "@/lib/stats/load";
import { summarize, type MetricKey, type Point } from "@/lib/health/metrics";
import type { createServerClient } from "@/lib/supabase/server";

type Supa = ReturnType<typeof createServerClient>;

// Days run before the chart starts so fitness isn't shown climbing from zero.
const WARMUP = 60;

function Chart({ points, label }: { points: LoadPoint[]; label: string }) {
  const w = 200, h = 56;
  const hi = Math.max(10, ...points.map((p) => Math.max(p.fitness, p.fatigue))) * 1.1;
  const x = (i: number) => (points.length > 1 ? (i / (points.length - 1)) * w : 0);
  const y = (v: number) => h - (v / hi) * h;
  const line = (k: "fitness" | "fatigue") => points.map((p, i) => `${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-16 w-full" role="img" aria-label={label}>
      <polyline points={line("fatigue")} fill="none" stroke="currentColor" className="text-run-400" strokeWidth={1.5} strokeOpacity={0.8} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <polyline points={line("fitness")} fill="none" stroke="currentColor" className="text-accent-400" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

const STATE_STYLE = {
  fresh: "border-green-600/40 bg-green-900/20 text-green-300",
  balanced: "border-gray-700 bg-gray-800/60 text-gray-200",
  building: "border-amber-600/40 bg-amber-900/20 text-amber-200",
  strained: "border-red-600/40 bg-red-900/20 text-red-300",
} as const;

export default async function FitnessFatigue({ supabase, userId, today, tz, range, metrics }: {
  supabase: Supa; userId: string; today: ISODate; tz: string; range: number;
  metrics: Partial<Record<MetricKey, Point[]>>;
}) {
  const start = addDays(today, -(range + WARMUP));
  const since = new Date(`${start}T00:00:00Z`); since.setUTCDate(since.getUTCDate() - 1);
  const yearAgo = new Date(`${addDays(today, -365)}T00:00:00Z`);
  const [{ data: acts }, { data: prof }, { data: peak }] = await Promise.all([
    supabase.from("activities").select("type, started_at, duration_s, avg_hr, rpe")
      .eq("user_id", userId).gte("started_at", since.toISOString()).limit(5000),
    supabase.from("profiles").select("hr_max").eq("user_id", userId).maybeSingle(),
    supabase.from("activities").select("max_hr").eq("user_id", userId).not("max_hr", "is", null)
      .gte("started_at", yearAgo.toISOString()).order("max_hr", { ascending: false }).limit(1),
  ]);

  // Max HR: yours if you set it, else the highest a device recorded this year.
  const setMax = (prof?.hr_max as number | null) ?? null;
  const seenMax = (peak?.[0]?.max_hr as number | undefined) ?? null;
  const max = setMax ?? (seenMax != null && seenMax >= 140 ? seenMax : null);
  const rest = summarize(metrics.resting_hr ?? [], today).avg30 ?? summarize(metrics.resting_hr ?? [], today).avg7;
  const hrRef: HrRef | null = max ? { max, rest: rest ?? null } : null;

  const daily = new Map<ISODate, number>();
  const count: Record<LoadSource, number> = { hr: 0, rpe: 0, time: 0 };
  let firstDay: ISODate | null = null;
  for (const a of acts ?? []) {
    const day = todayIn(tz, new Date(a.started_at));
    if (day < start || day > today) continue;
    const l = activityLoad({ type: a.type, seconds: a.duration_s, avgHr: a.avg_hr, rpe: a.rpe }, hrRef);
    if (!l) continue;
    daily.set(day, (daily.get(day) ?? 0) + l.load);
    if (day >= addDays(today, -range)) count[l.source]++;
    if (!firstDay || day < firstDay) firstDay = day;
  }

  const header = (
    <div>
      <h2 className="text-sm font-semibold">Fitness and Fatigue</h2>
      <p className="text-xs text-gray-500">Fitness is your training load over about 6 weeks, fatigue over about 1 week. Form is the gap between them.</p>
    </div>
  );
  if (!firstDay) {
    return (
      <section className="rounded-2xl border border-gray-800 bg-gray-900 p-4" data-tour="load">
        {header}
        <p className="mt-2 text-sm text-gray-500">Unavailable. Log a timed workout to start tracking.</p>
      </section>
    );
  }

  const series = loadSeries(daily, start, today);
  const shown = series.filter((p) => p.day >= addDays(today, -range));
  const now = series.at(-1)!;
  const weekAgo = series.at(-8) ?? series[0];
  const ramp = now.fitness - weekAgo.fitness;

  const hrv = summarize(metrics.hrv ?? [], today);
  const rhr = summarize(metrics.resting_hr ?? [], today);
  const state = formState(now.form, {
    hrvLowPct: hrv.delta != null && hrv.avg30 ? (-hrv.delta / hrv.avg30) * 100 : null,
    restHrUp: rhr.delta,
  });
  const total = count.hr + count.rpe + count.time;
  const young = firstDay > addDays(today, -42);
  const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(Math.round(v))}`;

  return (
    <section className="space-y-3 rounded-2xl border border-gray-800 bg-gray-900 p-4" data-tour="load">
      {header}
      <dl className="grid grid-cols-3 gap-2 text-center">
        <div><dt className="text-[11px] text-accent-400">Fitness</dt><dd className="tabular text-xl font-bold">{Math.round(now.fitness)}</dd></div>
        <div><dt className="text-[11px] text-run-400">Fatigue</dt><dd className="tabular text-xl font-bold">{Math.round(now.fatigue)}</dd></div>
        <div><dt className="text-[11px] text-gray-400">Form</dt><dd className="tabular text-xl font-bold">{signed(now.form)}</dd></div>
      </dl>
      <p className={`rounded-xl border px-3 py-2 text-sm ${STATE_STYLE[state.key]}`}>
        <span className="font-semibold">{state.label}.</span> {state.note}
      </p>
      <div>
        <Chart points={shown} label={`Fitness and fatigue, last ${range} days`} />
        <p className="mt-1 flex gap-4 text-[11px] text-gray-500">
          <span><span className="text-accent-400">━</span> Fitness</span>
          <span><span className="text-run-400">━</span> Fatigue</span>
          <span className="ml-auto">Fitness {signed(ramp)} in 7 days</span>
        </p>
      </div>
      {ramp > 8 && (
        <p className="text-xs text-amber-300">Fitness is climbing fast. Building more than about 5 to 8 a week raises the risk of injury and burnout.</p>
      )}
      <p className="text-[11px] leading-relaxed text-gray-500">
        {young && "Builds up over about 6 weeks of logged training, so early numbers read low. "}
        {total > 0 && <>Last {range} days: load from heart rate on {count.hr}, effort rating on {count.rpe}, and estimated from duration and workout type on {count.time} of {total} workouts. </>}
        {hrRef
          ? setMax
            ? `Uses your max heart rate of ${setMax}${hrRef.rest != null ? ` and resting heart rate of ${Math.round(hrRef.rest)}` : ""}.`
            : `Uses ${seenMax}, the highest heart rate your devices recorded this year, as max. Set your own under Time in Zones on a workout with heart rate for better accuracy.`
          : "Set your max heart rate under Time in Zones on a workout with heart rate so heart rate can be used."}
      </p>
    </section>
  );
}
