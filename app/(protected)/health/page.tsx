// Health — everything read from Apple Health, next to your training.
//   ?r=30|90|365   range for the charts (default 90 days)
// Fitness and fatigue from training load, recovery (sleep, resting HR, HRV,
// respiratory rate, blood oxygen), fitness
// (VO₂ max, active energy, exercise minutes), weekly training against
// recovery, and opt-in weight tracking. Private: nothing here is shared.
import Link from "next/link";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/plan/server";
import { addDays, mondayOf, todayIn } from "@/lib/plan/dates";
import {
  display, METRIC_INFO, summarize, trailingAverage, weeklyTraining,
  type MetricKey, type Point,
} from "@/lib/health/metrics";
import { healthSettings, loadMetrics } from "@/lib/health/server";
import Sparkline from "@/components/health/Sparkline";
import { latestLabel, Trend } from "@/components/health/HealthSnapshot";
import { kgToLb } from "@/lib/units";
import { deleteAllWeight, deleteMetricDay, deleteWeightDay, logMetric, logWeight, setWeightTracking } from "./actions";
import BackLink from "@/components/shell/BackLink";
import FitnessFatigue from "@/components/health/FitnessFatigue";

const RANGES = [30, 90, 365] as const;
const SAVED: Record<string, string> = {
  "weight-on": "Weight tracking is on. Weight from Apple Health comes in on the next sync.",
  "weight-off": "Weight tracking is off. Past entries are kept until you delete them.",
  weight: "Weight saved.",
  "weight-deleted": "Entry deleted.",
  "weight-cleared": "All weight data deleted and tracking turned off.",
  vo2max: "VO₂ max saved.",
  hrv: "HRV saved.",
  "vo2max-deleted": "Entry deleted.",
  "hrv-deleted": "Entry deleted.",
};
const ERRORS: Record<string, string> = {
  weight: "Enter a weight and a date that isn't in the future.",
  goal: "That goal doesn't look right.",
  vo2max: "Enter a VO₂ max between 10 and 95, on a date that isn't in the future.",
  hrv: "Enter an HRV between 1 and 300 ms, on a date that isn't in the future.",
};
// Metrics you can type in yourself, for watches that don't share them with Apple Health (Garmin, Oura).
const ENTRY: Partial<Record<MetricKey, { hint: string; placeholder: string }>> = {
  vo2max: { hint: "On a Garmin: Garmin Connect → Performance Stats → VO₂ Max. It changes slowly, so once a week is plenty.", placeholder: "e.g. 52" },
  hrv: { hint: "On a Garmin: Garmin Connect → HRV Status. Enter last night's value, or the 7-day average once a week.", placeholder: "ms" },
};

const GROUPS: { title: string; note: string; items: { key: MetricKey; color: string }[] }[] = [
  {
    title: "Recovery",
    note: "Compared with your own normal (the 30 days before this week), not with other people.",
    items: [
      { key: "sleep_min", color: "text-swim-400" },
      { key: "resting_hr", color: "text-run-400" },
      { key: "hrv", color: "text-bike-400" },
      { key: "respiratory_rate", color: "text-gray-300" },
      { key: "spo2", color: "text-gray-300" },
    ],
  },
  {
    title: "Fitness and Activity",
    note: "",
    items: [
      { key: "vo2max", color: "text-accent-400" },
      { key: "active_kcal", color: "text-strength-400" },
      { key: "exercise_min", color: "text-run-400" },
    ],
  },
];

const fmtDay = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const hm = (min: number) => `${Math.floor(min / 60)}h ${Math.round(min % 60)}m`;

export default async function HealthPage({ searchParams }: { searchParams: { r?: string; saved?: string; error?: string } }) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const { supabase, user, today, tz, units } = ctx;
  const range = (RANGES as readonly number[]).includes(Number(searchParams.r)) ? Number(searchParams.r) : 90;
  const from = addDays(today, -range);

  const weeks = Array.from({ length: 8 }, (_, i) => addDays(mondayOf(today), (i - 7) * 7));
  const [settings, metrics, { data: acts }] = await Promise.all([
    healthSettings(supabase, user.id),
    loadMetrics(supabase, user.id, today, Math.max(range, 400)),
    supabase.from("activities").select("started_at, duration_s").eq("user_id", user.id)
      .gte("started_at", new Date(Date.parse(weeks[0] + "T00:00:00Z") - 86_400_000).toISOString()),
  ]);
  const inRange = (pts: Point[] | undefined) => (pts ?? []).filter((p) => p.day >= from);
  const week = weeklyTraining(acts ?? [], metrics, weeks, (iso) => todayIn(tz, new Date(iso)));
  const maxHours = Math.max(1, ...week.map((w) => w.hours));
  const anyData = Object.values(metrics).some((v) => v?.length);

  // Last night's sleep stages.
  const night = metrics.sleep_min?.at(-1) ?? null;
  const stage = (k: MetricKey) => (night ? metrics[k]?.find((p) => p.day === night.day)?.value ?? null : null);
  const stages = night
    ? ([["Deep", stage("sleep_deep_min"), "bg-swim-600"], ["Core", stage("sleep_core_min"), "bg-swim-400"], ["REM", stage("sleep_rem_min"), "bg-bike-400"], ["Awake", stage("sleep_awake_min"), "bg-gray-500"]] as const)
    : [];
  const stageTotal = stages.reduce((t, [, v]) => t + (v ?? 0), 0);

  // VO₂ max change over the range.
  const vo2 = inRange(metrics.vo2max);
  const vo2Change = vo2.length >= 2 ? vo2.at(-1)!.value - vo2[0].value : null;

  // Weight.
  const weightPts = metrics.weight_kg ?? [];
  const weightShown = (kg: number) => (units === "imperial" ? kgToLb(kg) : kg);
  const wUnit = units === "imperial" ? "lb" : "kg";
  const weightAvg = trailingAverage(weightPts, 7);
  const weightNow = weightAvg.at(-1) ?? null;
  const weightThen = weightAvg.find((p) => p.day >= from) ?? null;
  const { data: manualRows } = await supabase.from("health_daily").select("day, value, source").eq("user_id", user.id)
    .eq("metric", "weight_kg").order("day", { ascending: false }).limit(10);

  const { data: entryRows } = await supabase.from("health_daily").select("day, metric, value").eq("user_id", user.id)
    .eq("source", "manual").in("metric", ["vo2max", "hrv"]).order("day", { ascending: false }).limit(40);

  const input = "w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2.5 text-sm text-white focus:border-accent-500 focus:outline-none";

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6 md:max-w-3xl">
      <div>
        <BackLink fallback={"/stats"} className="text-xs font-semibold text-gray-500 hover:text-gray-300" />
        <h1 className="mt-1 text-2xl font-bold">Health</h1>
        <p className="mt-0.5 text-sm text-gray-400">
          {settings.connected
            ? settings.metricsSyncedAt
              ? `Updated ${new Date(settings.metricsSyncedAt).toLocaleString("en-US", { timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}. Updates automatically whenever you open the iPhone app.`
              : "Open the iPhone app to read your health data from Apple Health. It updates automatically after that."
            : "Private to you. Connect Apple Health in the iPhone app to fill this in."}
        </p>
      </div>

      {searchParams.saved && SAVED[searchParams.saved] && (
        <p className="rounded-xl border border-green-700/40 bg-green-900/20 px-4 py-2 text-sm text-green-300">{SAVED[searchParams.saved]}</p>
      )}
      {searchParams.error && ERRORS[searchParams.error] && (
        <p className="rounded-xl border border-red-700/40 bg-red-900/20 px-4 py-2 text-sm text-red-300">{ERRORS[searchParams.error]}</p>
      )}

      {!settings.connected && !anyData && (
        <Link href="/settings#apple-health" className="block rounded-2xl border border-accent-500/40 bg-accent-500/10 px-4 py-3 text-sm text-accent-200">
          Connect Apple Health →
          <span className="block text-xs text-gray-400">In the Workout Buddy iPhone app: Settings → Apple Health. Each item has its own switch in Apple&apos;s permission sheet.</span>
        </Link>
      )}

      <nav className="flex gap-1 rounded-xl border border-gray-800 bg-gray-900 p-1 text-sm" aria-label="Chart range">
        {RANGES.map((r) => (
          <Link key={r} href={`/health?r=${r}`} aria-current={r === range ? "page" : undefined}
            className={`flex-1 rounded-lg py-1.5 text-center font-medium ${r === range ? "bg-gray-800 text-white" : "text-gray-400 hover:text-white"}`}>
            {r === 365 ? "1 year" : `${r} days`}
          </Link>
        ))}
      </nav>

      <FitnessFatigue supabase={supabase} userId={user.id} today={today} tz={tz} range={range} metrics={metrics} />

      {/* ── Training against recovery ─────────────────────────────────────── */}
      <section className="rounded-2xl border border-gray-800 bg-gray-900 p-4">
        <h2 className="text-sm font-semibold">Training and Recovery, Last 8 Weeks</h2>
        <p className="text-xs text-gray-500">Hours trained each week next to that week&apos;s average resting heart rate, HRV and sleep. Rising resting HR or falling HRV during a hard block can mean you need more rest.</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-gray-500">
                <th className="py-1 pr-2 font-medium">Week of</th>
                <th className="py-1 pr-2 font-medium">Training</th>
                <th className="py-1 pr-2 text-right font-medium">Rest HR</th>
                <th className="py-1 pr-2 text-right font-medium">HRV</th>
                <th className="py-1 text-right font-medium">Sleep</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {week.map((w) => (
                <tr key={w.week} className="border-t border-gray-800/70">
                  <td className="py-1.5 pr-2 text-gray-400">{new Date(w.week + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}</td>
                  <td className="py-1.5 pr-2">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-20 overflow-hidden rounded-full bg-gray-800">
                        <div className="h-full rounded-full bg-accent-500" style={{ width: `${(w.hours / maxHours) * 100}%` }} />
                      </div>
                      <span>{w.sessions ? `${w.hours}h` : "–"}</span>
                    </div>
                  </td>
                  <td className="py-1.5 pr-2 text-right">{w.restingHr != null ? Math.round(w.restingHr) : <span className="text-gray-600">n/a</span>}</td>
                  <td className="py-1.5 pr-2 text-right">{w.hrv != null ? Math.round(w.hrv) : <span className="text-gray-600">n/a</span>}</td>
                  <td className="py-1.5 text-right">{w.sleepMin != null ? hm(w.sleepMin) : <span className="text-gray-600">n/a</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {GROUPS.map((g) => (
        <section key={g.title} className="space-y-2">
          <div>
            <h2 className="text-sm font-semibold">{g.title}</h2>
            {g.note && <p className="text-xs text-gray-500">{g.note}</p>}
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            {g.items.map(({ key, color }) => {
              const info = METRIC_INFO[key];
              const all = metrics[key] ?? [];
              const s = summarize(all, today);
              const v = s.latest ? display(key, s.latest.value) : null;
              const a7 = s.avg7 != null ? display(key, s.avg7) : null;
              const a30 = s.avg30 != null ? display(key, s.avg30) : null;
              return (
                <article key={key} id={key} className="scroll-mt-20 rounded-2xl border border-gray-800 bg-gray-900 p-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400">{info.label}</h3>
                    {s.latest && <span className="text-[11px] text-gray-500">{latestLabel(s.latest, today)}</span>}
                  </div>
                  {v ? (
                    <>
                      <p className="mt-0.5 text-2xl font-bold tabular-nums">{v.value}<span className="ml-1 text-sm font-medium text-gray-400">{v.unit}</span></p>
                      <p className="text-xs"><Trend metric={key} delta={s.delta} /></p>
                      <Sparkline points={inRange(all)} from={from} to={today} className={color} label={`${info.label}, last ${range} days`} />
                      <p className="mt-1 text-[11px] text-gray-500">
                        7-day average {a7 ? `${a7.value}${a7.unit ? ` ${a7.unit}` : ""}` : "n/a"} · normal {a30 ? `${a30.value}${a30.unit ? ` ${a30.unit}` : ""}` : "n/a"}
                      </p>
                      {key === "vo2max" && vo2Change != null && (
                        <p className="text-[11px] text-gray-400">{vo2Change >= 0 ? "Up" : "Down"} {Math.abs(vo2Change).toFixed(1)} over this range</p>
                      )}
                      {key === "sleep_min" && night && stageTotal > 0 && (
                        <div className="mt-2">
                          <div className="flex h-2 overflow-hidden rounded-full bg-gray-800">
                            {stages.map(([label, val, cls]) => val ? <div key={label} className={cls} style={{ width: `${(val / stageTotal) * 100}%` }} /> : null)}
                          </div>
                          <p className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-gray-400">
                            {stages.map(([label, val]) => val ? <span key={label}>{label} {hm(val)}</span> : null)}
                          </p>
                        </div>
                      )}
                      {info.about && (
                        <details className="mt-1 text-[11px] text-gray-500">
                          <summary className="cursor-pointer">About This</summary>
                          <p className="mt-1">{info.about}</p>
                        </details>
                      )}
                    </>
                  ) : (
                    <p className="mt-1 text-sm text-gray-500">
                      Unavailable
                      <span className="block text-xs text-gray-600">{info.about || "No data from Apple Health yet."}</span>
                    </p>
                  )}
                  {ENTRY[key] && (() => {
                    const mine = (entryRows ?? []).filter((r) => r.metric === key).slice(0, 5);
                    return (
                      <details className="mt-2 border-t border-gray-800 pt-2" open={searchParams.error === key || !v}>
                        <summary className="cursor-pointer text-xs font-semibold text-gray-300">Enter It Yourself</summary>
                        <p className="mt-1 text-[11px] text-gray-500">{ENTRY[key]!.hint}</p>
                        <form action={logMetric} className="mt-2 flex gap-2">
                          <input type="hidden" name="metric" value={key} />
                          <input type="date" name="day" defaultValue={today} max={today} className={`${input} w-40`} aria-label="Date" />
                          <input name="value" inputMode="decimal" required placeholder={ENTRY[key]!.placeholder} className={input} aria-label={`${info.label} value`} />
                          <button className="shrink-0 rounded-xl bg-accent-500 px-4 text-sm font-semibold text-on-color hover:bg-accent-400">Log</button>
                        </form>
                        {mine.length > 0 && (
                          <ul className="mt-2 divide-y divide-gray-800 text-xs">
                            {mine.map((r) => (
                              <li key={r.day} className="flex items-center justify-between py-1.5">
                                <span className="text-gray-400">{fmtDay(r.day)}</span>
                                <span className="flex items-center gap-3">
                                  <span className="tabular-nums">{display(key, Number(r.value)).value} {info.unit}</span>
                                  <form action={deleteMetricDay}>
                                    <input type="hidden" name="metric" value={key} />
                                    <input type="hidden" name="day" value={r.day} />
                                    <button className="text-gray-500 hover:text-red-400" aria-label={`Delete ${info.label} for ${fmtDay(r.day)}`}>Delete</button>
                                  </form>
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </details>
                    );
                  })()}
                </article>
              );
            })}
          </div>
        </section>
      ))}

      {/* ── Weight (opt-in) ───────────────────────────────────────────────── */}
      <section id="weight" className="scroll-mt-20 rounded-2xl border border-gray-800 bg-gray-900 p-4">
        <h2 className="text-sm font-semibold">Weight</h2>
        {!settings.trackWeight ? (
          <form action={setWeightTracking} className="mt-2 space-y-3">
            <p className="text-xs text-gray-500">Off. Turn it on to read weight and body fat from Apple Health and log weight yourself. Private to you, never shared with groups.</p>
            <input type="hidden" name="track_weight" value="on" />
            <label className="block">
              <span className="mb-1 block text-xs text-gray-400">Goal weight ({wUnit}, optional)</span>
              <input name="goal" inputMode="decimal" className={input} placeholder="Leave empty for no goal" />
            </label>
            <button className="w-full rounded-xl bg-accent-500 py-2.5 text-sm font-semibold text-on-color hover:bg-accent-400">Turn On Weight Tracking</button>
            {weightPts.length > 0 && (
              <p className="text-xs text-gray-500">You have {weightPts.length} past entr{weightPts.length === 1 ? "y" : "ies"} saved.</p>
            )}
          </form>
        ) : (
          <div className="mt-2 space-y-3">
            {weightNow ? (
              <div>
                <p className="text-2xl font-bold tabular-nums">
                  {weightShown(weightNow.value).toFixed(1)}<span className="ml-1 text-sm font-medium text-gray-400">{wUnit}</span>
                </p>
                <p className="text-xs text-gray-400">
                  7-day average
                  {weightThen && weightThen.day !== weightNow.day && ` · ${weightShown(weightNow.value) - weightShown(weightThen.value) >= 0 ? "+" : "−"}${Math.abs(weightShown(weightNow.value) - weightShown(weightThen.value)).toFixed(1)} ${wUnit} since ${fmtDay(weightThen.day)}`}
                  {settings.weightGoalKg != null && ` · goal ${weightShown(settings.weightGoalKg).toFixed(1)} ${wUnit}`}
                </p>
                <Sparkline
                  points={inRange(weightAvg).map((p) => ({ day: p.day, value: weightShown(p.value) }))}
                  from={from} to={today} className="text-accent-400" height={48}
                  goal={settings.weightGoalKg != null ? weightShown(settings.weightGoalKg) : null}
                  label={`Weight, 7-day average, last ${range} days`}
                />
              </div>
            ) : (
              <p className="text-sm text-gray-500">No weight yet. Log one below, or weigh in on a scale that writes to Apple Health.</p>
            )}

            <form action={logWeight} className="flex gap-2">
              <input type="date" name="day" defaultValue={today} max={today} className={`${input} w-40`} aria-label="Date" />
              <input name="weight" inputMode="decimal" required placeholder={`Weight (${wUnit})`} className={input} aria-label={`Weight in ${wUnit}`} />
              <button className="shrink-0 rounded-xl bg-accent-500 px-4 text-sm font-semibold text-on-color hover:bg-accent-400">Log</button>
            </form>

            {(manualRows ?? []).length > 0 && (
              <ul className="divide-y divide-gray-800 text-sm">
                {(manualRows ?? []).map((r) => (
                  <li key={r.day} className="flex items-center justify-between py-1.5">
                    <span className="text-gray-400">{fmtDay(r.day)}</span>
                    <span className="flex items-center gap-3">
                      <span className="tabular-nums">{weightShown(Number(r.value)).toFixed(1)} {wUnit}</span>
                      <span className="text-[11px] text-gray-600">{r.source === "manual" ? "logged" : "Apple Health"}</span>
                      <form action={deleteWeightDay}>
                        <input type="hidden" name="day" value={r.day} />
                        <button className="text-xs text-gray-500 hover:text-red-400" aria-label={`Delete weight for ${fmtDay(r.day)}`}>Delete</button>
                      </form>
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <details className="text-xs text-gray-400">
              <summary className="cursor-pointer text-gray-500">Goal and Settings</summary>
              <form action={setWeightTracking} className="mt-2 space-y-2">
                <input type="hidden" name="track_weight" value="on" />
                <label className="block">
                  <span className="mb-1 block">Goal weight ({wUnit}, optional)</span>
                  <input name="goal" inputMode="decimal" className={input}
                    defaultValue={settings.weightGoalKg != null ? weightShown(settings.weightGoalKg).toFixed(1) : ""} />
                </label>
                <button className="rounded-lg border border-gray-700 px-3 py-1.5 font-semibold text-gray-200 hover:border-gray-500">Save Goal</button>
              </form>
              <form action={setWeightTracking} className="mt-3">
                <button className="rounded-lg border border-gray-700 px-3 py-1.5 font-semibold text-gray-300 hover:border-gray-500">Turn Off Weight Tracking</button>
                <span className="ml-2 text-gray-500">Keeps past entries.</span>
              </form>
              <form action={deleteAllWeight} className="mt-3">
                <button className="rounded-lg border border-red-800/60 px-3 py-1.5 font-semibold text-red-300 hover:border-red-600">Delete All Weight Data</button>
                <span className="ml-2 text-gray-500">Can&apos;t be undone. Apple Health keeps its own copy.</span>
              </form>
            </details>
          </div>
        )}
      </section>

      <p className="text-center text-[11px] text-gray-600">
        Health data is private to you and is never shared with groups. Download or delete it in Settings.
      </p>
    </main>
  );
}
