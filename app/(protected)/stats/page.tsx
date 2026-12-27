// Stats tab — a month-at-a-glance summary in the spirit of Apple/Google Health:
// distance per sport, strength sessions by split, a 12-month trend and the year so far.
//   ?m=YYYY-MM (month shown, default this month)   ?metric=swim|bike|run|strength|other|steps
// The selected tile opens that sport's workouts for the month (with heart rate
// and calories when a device recorded them) and its 12-month trend.
import { redirect } from "next/navigation";
import { activityLabel } from "@/lib/activity-types";
import Link from "next/link";
import { getContext } from "@/lib/plan/server";
import {
  isValidMonth, monthlyTotals, shiftMonth, SPLIT_LABEL,
  type MonthTotals, type Sport, type SplitKey,
} from "@/lib/stats/monthly";
import { formatMinutes } from "@/lib/plan/format";
import { addDays, formatDay, todayIn } from "@/lib/plan/dates";
import { formatDuration } from "@/lib/units";
import { metresToMiles, metresToYards } from "@/lib/units";
import type { UnitSystem } from "@/lib/preferences";
import PageTour from "@/components/shell/PageTour";

type Metric = Sport | "strength" | "other";
type View = Metric | "steps";
const METRICS: Metric[] = ["swim", "bike", "run", "strength", "other"];
const META: Record<Metric, { label: string; noun: string; text: string; bar: string; dot: string }> = {
  swim:     { label: "Swim",     noun: "swim",    text: "text-swim-400",     bar: "bg-swim-500",     dot: "bg-swim-500" },
  bike:     { label: "Bike",     noun: "ride",    text: "text-bike-400",     bar: "bg-bike-500",     dot: "bg-bike-500" },
  run:      { label: "Run",      noun: "run",     text: "text-run-400",      bar: "bg-run-500",      dot: "bg-run-500" },
  strength: { label: "Strength", noun: "workout", text: "text-strength-400", bar: "bg-strength-500", dot: "bg-strength-500" },
  other:    { label: "Other Training", noun: "session", text: "text-recovery-400", bar: "bg-recovery-500", dot: "bg-recovery-500" },
};

type Act = {
  id: string; type: string; title: string | null; started_at: string; duration_s: number | null; distance_m: number | null;
  avg_hr: number | null; max_hr: number | null; energy_kcal: number | null; environment: string | null;
};
const inMetric = (a: Act, m: Metric, brickSports: Map<string, Set<string>>) =>
  m === "other" ? !["swim", "bike", "run", "strength", "brick"].includes(a.type)
  : a.type === m || (a.type === "brick" && (brickSports.get(a.id)?.has(m) ?? false));

/** Heart rate averaged over the time of sessions that recorded it (weighted by duration). */
function weightedHr(list: Act[]): number | null {
  let s = 0, t = 0;
  for (const a of list) if (a.avg_hr != null && a.duration_s) { s += a.avg_hr * a.duration_s; t += a.duration_s; }
  return t ? Math.round(s / t) : null;
}

/** Distance in display units: swim in yd/m, land in mi/km. */
function dist(metres: number | null, sport: Sport, units: UnitSystem): { value: string; unit: string } | null {
  if (metres == null) return null;
  if (sport === "swim") {
    return units === "imperial"
      ? { value: Math.round(metresToYards(metres)).toLocaleString("en-US"), unit: "yd" }
      : { value: Math.round(metres).toLocaleString("en-US"), unit: "m" };
  }
  const v = units === "imperial" ? metresToMiles(metres) : metres / 1000;
  return { value: v >= 100 ? Math.round(v).toLocaleString("en-US") : v.toFixed(1), unit: units === "imperial" ? "mi" : "km" };
}
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const monthName = (m: string, style: "long" | "short" | "narrow" = "long", withYear = false) =>
  new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-US", { month: style, ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });

/** Value plotted on the trend chart (null = month has sessions but no distance). */
function metricValue(t: MonthTotals, m: Metric, units: UnitSystem): number | null {
  if (m === "strength") return t.strength;
  if (m === "other") return t.other;
  const s = t.sports[m];
  if (s.metres == null) return s.sessions ? null : 0;
  if (m === "swim") return units === "imperial" ? metresToYards(s.metres) : s.metres;
  return units === "imperial" ? metresToMiles(s.metres) : s.metres / 1000;
}

export default async function StatsPage({ searchParams }: { searchParams: { m?: string; metric?: string } }) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const { supabase, user, today, tz, units } = ctx;

  const thisMonth = today.slice(0, 7);
  const month = isValidMonth(searchParams.m) && searchParams.m <= thisMonth ? searchParams.m : thisMonth;
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(month, i - 11)); // oldest → selected

  // Daily steps for the 12 months shown (only days Apple Health had data for).
  const { data: stepRows } = await supabase.from("daily_steps").select("day, steps, device")
    .eq("user_id", user.id).gte("day", `${months[0]}-01`).lte("day", `${month}-31`).order("day");
  const stepAll = (stepRows ?? []) as { day: string; steps: number; device: string | null }[];
  const stepDays = stepAll.filter((r) => r.day.startsWith(month));
  // Name the source when most days came from one wearable (e.g. "from Oura").
  const deviceCounts = new Map<string, number>();
  stepDays.forEach((r) => { if (r.device) deviceCounts.set(r.device, (deviceCounts.get(r.device) ?? 0) + 1); });
  const topDevice = Array.from(deviceCounts).sort((a, b) => b[1] - a[1])[0];
  const stepSource = topDevice && topDevice[1] * 2 > stepDays.length ? topDevice[0] : "Apple Health";
  const stepAvg = stepDays.length ? Math.round(stepDays.reduce((t, r) => t + r.steps, 0) / stepDays.length) : null;
  // Big number: the latest day (today, or the last day of a past month). Under it: the 7 days up to it.
  const stepAnchor = month === thisMonth ? today : addDays(`${shiftMonth(month, 1)}-01`, -1);
  const stepWeek = stepAll.filter((r) => r.day >= addDays(stepAnchor, -6) && r.day <= stepAnchor);
  const stepLatest = stepWeek.length ? stepWeek[stepWeek.length - 1] : null;
  const stepWeekAvg = stepWeek.length ? Math.round(stepWeek.reduce((t, r) => t + r.steps, 0) / stepWeek.length) : null;
  const stepLatestLabel = !stepLatest ? "" : stepLatest.day === today ? "today"
    : stepLatest.day === addDays(today, -1) ? "yesterday" : formatDay(stepLatest.day, { weekday: "short", month: "short", day: "numeric" });

  // Fetch a day either side of the window so every time zone is covered.
  const from = new Date(`${months[0]}-01T00:00:00Z`); from.setUTCDate(from.getUTCDate() - 1);
  const to = new Date(`${shiftMonth(month, 1)}-01T00:00:00Z`); to.setUTCDate(to.getUTCDate() + 1);

  const { data: acts } = await supabase
    .from("activities").select("id, type, title, started_at, duration_s, distance_m, avg_hr, max_hr, energy_kcal, environment")
    .eq("user_id", user.id).gte("started_at", from.toISOString()).lt("started_at", to.toISOString());
  const activities = (acts ?? []) as Act[];
  const brickStart = new Map(activities.filter((a) => a.type === "brick").map((a) => [a.id, a.started_at]));
  const { data: segs } = brickStart.size
    ? await supabase.from("activity_segments").select("activity_id, type, duration_s, distance_m").in("activity_id", Array.from(brickStart.keys()))
    : { data: [] };
  const segments = (segs ?? []).map((s) => ({ ...s, started_at: brickStart.get(s.activity_id)! }));

  const totals = monthlyTotals(activities, segments, months, tz);
  const cur = totals.get(month)!;
  const prev = totals.get(months[10])!;

  const showSteps = searchParams.metric === "steps";
  const metric: Metric = METRICS.includes(searchParams.metric as Metric)
    ? (searchParams.metric as Metric)
    : (METRICS.find((m) => (m === "strength" ? cur.strength : m === "other" ? cur.other : cur.sports[m].sessions) > 0) ?? "run");

  // Workouts of the selected sport in the selected month, newest first.
  const brickSports = new Map<string, Set<string>>();
  for (const sg of segments) brickSports.set(sg.activity_id, (brickSports.get(sg.activity_id) ?? new Set()).add(sg.type));
  const monthActs = activities
    .filter((a) => todayIn(tz, new Date(a.started_at)).slice(0, 7) === month && inMetric(a, metric, brickSports))
    .sort((a, b) => b.started_at.localeCompare(a.started_at));
  const mSeconds = monthActs.reduce((n, a) => n + (a.duration_s ?? 0), 0);
  const kcalActs = monthActs.filter((a) => a.energy_kcal != null && a.duration_s);
  const mKcal = kcalActs.length ? kcalActs.reduce((n, a) => n + a.energy_kcal!, 0) : null;
  const mKcalH = mKcal != null ? Math.round(mKcal / (kcalActs.reduce((n, a) => n + a.duration_s!, 0) / 3600)) : null;
  const mHr = weightedHr(monthActs);
  const mMaxHr = monthActs.reduce<number | null>((m, a) => (a.max_hr != null && (m == null || a.max_hr > m) ? a.max_hr : m), null);
  const actDist = (a: Act) => {
    if (a.distance_m == null || a.type === "strength") return null;
    const d = dist(a.distance_m, a.type === "swim" ? "swim" : "run", units);
    return d ? `${d.value} ${d.unit}` : null;
  };
  const dayLabel = (iso: string) => new Date(iso).toLocaleDateString("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" });

  // Year to date (calendar year of the selected month).
  const year = month.slice(0, 4);
  const ytd = months.filter((m) => m.startsWith(year)).map((m) => totals.get(m)!);
  const ytdSport = (s: Sport) => {
    const known = ytd.map((t) => t.sports[s].metres).filter((v): v is number => v != null);
    return { metres: known.length ? known.reduce((a, b) => a + b, 0) : null, sessions: ytd.reduce((n, t) => n + t.sports[s].sessions, 0) };
  };

  // "Other Training" this month, by type: "3 HYROX · 2 Yoga & Mobility".
  const otherByType = new Map<string, number>();
  for (const a of activities) {
    if (todayIn(tz, new Date(a.started_at)).slice(0, 7) !== month || !inMetric(a, "other", brickSports)) continue;
    const l = activityLabel(a.type);
    otherByType.set(l, (otherByType.get(l) ?? 0) + 1);
  }
  const otherBreakdown = Array.from(otherByType).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([l, n]) => `${n} ${l}`).join(" · ");

  const view: View = showSteps ? "steps" : metric;
  const href = (m: string, mt: View = view) => `/stats?m=${m}&metric=${mt}`;

  // Steps detail: every day of the month up to the latest, and each month's daily average.
  const stepByDay = new Map(stepAll.map((r) => [r.day, r.steps]));
  const monthDays: string[] = [];
  for (let d = `${month}-01`; d <= stepAnchor; d = addDays(d, 1)) monthDays.push(d);
  const stepMax = Math.max(1, ...stepDays.map((r) => r.steps));
  const stepBest = stepDays.reduce<{ day: string; steps: number } | null>((b, r) => (!b || r.steps > b.steps ? r : b), null);
  const stepTotal = stepDays.length ? stepDays.reduce((t, r) => t + r.steps, 0) : null;
  const stepTrend = months.map((m) => {
    const rows = stepAll.filter((r) => r.day.startsWith(m));
    return { m, v: rows.length ? Math.round(rows.reduce((t, r) => t + r.steps, 0) / rows.length) : null };
  });
  const stepTrendMax = Math.max(1, ...stepTrend.map((t) => t.v ?? 0));
  const shortDay = (d: string) => formatDay(d, { weekday: "short", month: "short", day: "numeric" });
  const splits = (Object.keys(SPLIT_LABEL) as SplitKey[]).filter((k) => cur.split[k] > 0);
  const maxSplit = Math.max(1, ...splits.map((k) => cur.split[k]));

  const trend = months.map((m) => ({ m, v: metricValue(totals.get(m)!, metric, units) }));
  const maxTrend = Math.max(1e-9, ...trend.map((t) => t.v ?? 0));
  const trendUnit = metric === "strength" ? "workouts" : metric === "other" ? "sessions" : metric === "swim" ? (units === "imperial" ? "yd" : "m") : units === "imperial" ? "mi" : "km";
  const fmtTrend = (v: number | null) => v == null ? "—" : metric === "strength" || metric === "other" || metric === "swim" ? Math.round(v).toLocaleString("en-US") : v.toFixed(1);

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6 md:max-w-3xl">
      {/* Month switcher */}
      <header className="flex items-center justify-between" data-tour="month">
        <Link href={href(shiftMonth(month, -1))} aria-label="Previous month" className="grid h-11 w-11 place-items-center rounded-full text-xl text-gray-400 hover:bg-gray-900 hover:text-white">‹</Link>
        <div className="text-center">
          <h1 className="text-2xl font-semibold tracking-tight">{monthName(month, "long")}</h1>
          <p className="text-xs text-gray-500">{year}{month === thisMonth && " · so far"}</p>
        </div>
        {month < thisMonth ? (
          <Link href={href(shiftMonth(month, 1))} aria-label="Next month" className="grid h-11 w-11 place-items-center rounded-full text-xl text-gray-400 hover:bg-gray-900 hover:text-white">›</Link>
        ) : <span className="h-11 w-11" aria-hidden />}
      </header>

      {/* Headline */}
      <div className="grid grid-cols-3 divide-x divide-gray-800 rounded-2xl border border-gray-800 bg-gray-900 py-3 text-center">
        <div><p className="tabular text-xl font-semibold">{cur.activeDays}</p><p className="text-[11px] text-gray-500">active days</p></div>
        <div><p className="tabular text-xl font-semibold">{cur.seconds ? formatMinutes(cur.seconds) : "—"}</p><p className="text-[11px] text-gray-500">training time</p></div>
        <div><p className="tabular text-xl font-semibold">{cur.count}</p><p className="text-[11px] text-gray-500">sessions</p></div>
      </div>

      {/* Sport tiles */}
      <section className="grid grid-cols-2 gap-3" data-tour="tiles">
        {(["swim", "run", "bike"] as Sport[]).map((s) => {
          const t = cur.sports[s];
          const d = dist(t.metres, s, units);
          const p = dist(prev.sports[s].metres, s, units);
          return (
            <Link key={s} href={href(month, s)} scroll={false} aria-current={metric === s ? "true" : undefined} className={`rounded-2xl border bg-gray-900 p-4 transition-colors hover:border-gray-600 ${metric === s ? "border-accent-500 ring-1 ring-accent-500" : "border-gray-800"}`}>
              <p className={`flex items-center gap-1.5 text-xs font-semibold ${META[s].text}`}><span className={`h-1.5 w-1.5 rounded-full ${META[s].dot}`} />{META[s].label}</p>
              <p className="mt-2 tabular text-3xl font-semibold tracking-tight">
                {d ? d.value : t.sessions ? "—" : "0"}
                <span className="ml-1 text-sm font-medium text-gray-400">{d?.unit ?? (s === "swim" ? (units === "imperial" ? "yd" : "m") : units === "imperial" ? "mi" : "km")}</span>
              </p>
              <p className="mt-1 text-xs text-gray-500">
                {t.sessions ? `${plural(t.sessions, META[s].noun)} · ${formatMinutes(t.seconds) ?? "—"}` : `No ${META[s].noun}s yet`}
              </p>
              {t.missingDistance > 0 && t.sessions > 0 && <p className="mt-0.5 text-[11px] text-gray-500">{t.missingDistance} without distance</p>}
              <p className="mt-2 text-[11px] text-gray-600">{monthName(months[10], "short")}: {p ? `${p.value} ${p.unit}` : prev.sports[s].sessions ? "—" : "none"}</p>
            </Link>
          );
        })}

        <Link href={href(month, "strength")} scroll={false} aria-current={metric === "strength" ? "true" : undefined} className={`rounded-2xl border bg-gray-900 p-4 transition-colors hover:border-gray-600 ${metric === "strength" ? "border-accent-500 ring-1 ring-accent-500" : "border-gray-800"}`}>
          <p className={`flex items-center gap-1.5 text-xs font-semibold ${META.strength.text}`}><span className={`h-1.5 w-1.5 rounded-full ${META.strength.dot}`} />Strength</p>
          <p className="mt-2 tabular text-3xl font-semibold tracking-tight">{cur.strength}<span className="ml-1 text-sm font-medium text-gray-400">{cur.strength === 1 ? "workout" : "workouts"}</span></p>
          <p className="mt-1 text-xs text-gray-500">
            {splits.length ? splits.slice(0, 3).map((k) => `${cur.split[k]} ${SPLIT_LABEL[k].toLowerCase()}`).join(" · ") : "None logged yet"}
          </p>
          <p className="mt-2 text-[11px] text-gray-600">{monthName(months[10], "short")}: {prev.strength}</p>
        </Link>

        <Link href={href(month, "other")} scroll={false} aria-current={metric === "other" ? "true" : undefined} className={`rounded-2xl border bg-gray-900 p-4 transition-colors hover:border-gray-600 ${metric === "other" ? "border-accent-500 ring-1 ring-accent-500" : "border-gray-800"}`}>
          <p className={`flex items-center gap-1.5 text-xs font-semibold ${META.other.text}`}><span className={`h-1.5 w-1.5 rounded-full ${META.other.dot}`} />Other Training</p>
          <p className="mt-2 tabular text-3xl font-semibold tracking-tight">{cur.other}<span className="ml-1 text-sm font-medium text-gray-400">{cur.other === 1 ? "session" : "sessions"}</span></p>
          <p className="mt-1 text-xs text-gray-500">{otherBreakdown || "HYROX, CrossFit, yoga, walks and the rest"}</p>
          <p className="mt-2 text-[11px] text-gray-600">{monthName(months[10], "short")}: {prev.other}</p>
        </Link>

        {stepAvg != null || stepLatest ? (
          <Link href={href(month, "steps")} scroll={false} aria-current={showSteps ? "true" : undefined} className={`flex flex-col justify-between rounded-2xl border bg-gray-900 p-4 transition-colors hover:border-gray-600 ${showSteps ? "border-accent-500 ring-1 ring-accent-500" : "border-gray-800"}`}>
            <p className="text-xs font-semibold text-gray-400">Daily Steps</p>
            <p className="mt-2 tabular text-3xl font-semibold tracking-tight">
              {stepLatest ? stepLatest.steps.toLocaleString("en-US") : "—"}
              {stepLatest && <span className="ml-1 text-sm font-medium text-gray-400">{stepLatestLabel}</span>}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              {stepWeekAvg != null ? <>7-day avg {stepWeekAvg.toLocaleString("en-US")}</> : "No steps in the last 7 days"} · from {stepSource}
            </p>
            {stepAvg != null && (
              <p className="mt-2 text-[11px] text-gray-600">{monthName(month, "short")} avg {stepAvg.toLocaleString("en-US")} · {plural(stepDays.length, "day")}</p>
            )}
          </Link>
        ) : (
          <Link href={href(month, "steps")} scroll={false} aria-current={showSteps ? "true" : undefined} className={`flex flex-col justify-between rounded-2xl border border-dashed p-4 hover:border-gray-600 ${showSteps ? "border-accent-500" : "border-gray-800"}`}>
            <p className="text-xs font-semibold text-gray-400">Daily Steps</p>
            <p className="tabular text-3xl font-semibold text-gray-600">—</p>
            <p className="text-[11px] text-gray-500">No steps from Apple Health for this month. They sync with your workouts in the iPhone app.</p>
          </Link>
        )}
      </section>

      <Link href="/health" data-tour="health" className="flex items-center justify-between rounded-2xl border border-gray-800 bg-gray-900 px-4 py-3 hover:border-gray-600">
        <span>
          <span className="block text-sm font-semibold">Health</span>
          <span className="block text-xs text-gray-500">Fitness and fatigue, sleep, resting heart rate, HRV, VO₂ max and weight</span>
        </span>
        <span className="text-gray-500">→</span>
      </Link>

      <Link href="/stats/records" data-tour="records" className="flex items-center justify-between rounded-2xl border border-gray-800 bg-gray-900 px-4 py-3 hover:border-gray-600">
        <span>
          <span className="block text-sm font-semibold">Personal Records</span>
          <span className="block text-xs text-gray-500">Longest and fastest swims, rides and runs, and your biggest week</span>
        </span>
        <span className="text-gray-500">→</span>
      </Link>

      <Link href="/stats/energy" data-tour="energy" className="flex items-center justify-between rounded-2xl border border-gray-800 bg-gray-900 px-4 py-3 hover:border-gray-600">
        <span>
          <span className="block text-sm font-semibold">Daily Calories</span>
          <span className="block text-xs text-gray-500">What you burn a day (TDEE), and a target to reach a goal weight</span>
        </span>
        <span className="text-gray-500">→</span>
      </Link>

      {/* The selected tile: its workouts this month, then its 12-month trend */}
      {showSteps ? (
      <section id="detail" data-tour="detail" className="space-y-4 rounded-2xl border border-gray-800 bg-gray-900 p-4">
        <h2 className="text-sm font-semibold text-gray-300">Daily Steps · {monthName(month)}</h2>

        <dl className="grid grid-cols-3 gap-2 text-center">
          <div><dt className="text-[11px] text-gray-500">Daily Avg</dt><dd className="tabular font-semibold">{stepAvg != null ? stepAvg.toLocaleString("en-US") : "—"}</dd></div>
          <div><dt className="text-[11px] text-gray-500">Best Day</dt><dd className="tabular font-semibold">{stepBest ? stepBest.steps.toLocaleString("en-US") : "—"}</dd></div>
          <div><dt className="text-[11px] text-gray-500">Total</dt><dd className="tabular font-semibold">{stepTotal != null ? stepTotal.toLocaleString("en-US") : "—"}</dd></div>
        </dl>
        {stepDays.length > 0 && (
          <p className="-mt-2 text-center text-[11px] text-gray-500">
            {plural(stepDays.length, "day")} recorded{stepDays.length < monthDays.length && <> of {monthDays.length}</>} · from {stepSource}
          </p>
        )}

        {stepDays.length === 0 ? (
          <p className="text-sm text-gray-500">No steps from Apple Health in {monthName(month)}.</p>
        ) : (
          <ul className="-mx-1 divide-y divide-gray-800">
            {[...monthDays].reverse().map((d) => {
              const n = stepByDay.get(d);
              return (
                <li key={d} className="grid grid-cols-[6.5rem_1fr_4.5rem] items-center gap-3 px-1 py-2 text-sm">
                  <span className="text-xs text-gray-400">{d === today ? "Today" : shortDay(d)}</span>
                  <span className="h-2 rounded-full bg-gray-800">
                    {n != null && <span className="block h-2 rounded-full bg-accent-500" style={{ width: `${Math.max(2, (n / stepMax) * 100)}%` }} />}
                  </span>
                  <span className={`tabular text-right ${n != null ? "font-semibold" : "text-xs text-gray-600"}`}>{n != null ? n.toLocaleString("en-US") : "No data"}</span>
                </li>
              );
            })}
          </ul>
        )}

        <div className="border-t border-gray-800 pt-3">
          <p className="mb-3 text-xs text-gray-500">
            Daily average, last 12 months · <span className="tabular text-base font-semibold text-gray-200">{stepTrend[11].v != null ? stepTrend[11].v.toLocaleString("en-US") : "—"}</span> in {monthName(month, "short")}
          </p>
          <div className="flex h-28 items-end gap-1.5">
            {stepTrend.map(({ m, v }) => (
              <Link key={m} href={href(m)} scroll={false} className="group flex h-full flex-1 flex-col items-center justify-end gap-1" style={{ minHeight: 0 }} title={`${monthName(m, "short", true)}: ${v != null ? v.toLocaleString("en-US") : "no data"}`}>
                {v != null && (
                  <span className={`w-full rounded-md bg-accent-500 ${m === month ? "" : "opacity-45 group-hover:opacity-80"}`} style={{ height: `${Math.max(4, (v / stepTrendMax) * 100)}%` }} />
                )}
                <span className={`text-[10px] ${m === month ? "font-semibold text-white" : "text-gray-600"}`}>{monthName(m, "narrow")}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>
      ) : (
      <section id="detail" data-tour="detail" className="space-y-4 rounded-2xl border border-gray-800 bg-gray-900 p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className={`text-sm font-semibold ${META[metric].text}`}>{metric === "other" ? "Walk & Other" : META[metric].label} · {monthName(month)}</h2>
          {metric === "strength" && <Link href="/stats/lifting" className="text-xs text-gray-400 hover:text-white">Lifting Records →</Link>}
        </div>

        <dl className="grid grid-cols-4 gap-2 text-center">
          <div><dt className="text-[11px] text-gray-500">Time</dt><dd className="tabular font-semibold">{mSeconds ? formatMinutes(mSeconds) : "—"}</dd></div>
          <div><dt className="text-[11px] text-gray-500">Avg HR</dt><dd className="tabular font-semibold">{mHr ?? "—"}</dd></div>
          <div><dt className="text-[11px] text-gray-500">Peak HR</dt><dd className="tabular font-semibold">{mMaxHr ?? "—"}</dd></div>
          <div><dt className="text-[11px] text-gray-500">Active kcal</dt><dd className="tabular font-semibold">{mKcal != null ? mKcal.toLocaleString("en-US") : "—"}</dd></div>
        </dl>
        {mKcalH != null && (
          <p className="-mt-2 text-center text-[11px] text-gray-500">
            {mKcalH} kcal/h on average{kcalActs.length < monthActs.length && <> · calories recorded on {kcalActs.length} of {monthActs.length}</>}
          </p>
        )}

        {monthActs.length === 0 ? (
          <p className="text-sm text-gray-500">No {metric === "other" ? "sessions" : `${META[metric].noun}s`} in {monthName(month)}.</p>
        ) : (
          <ul className="-mx-1 divide-y divide-gray-800">
            {monthActs.map((a) => {
              const d = actDist(a);
              const kh = a.energy_kcal != null && a.duration_s ? Math.round(a.energy_kcal / (a.duration_s / 3600)) : null;
              return (
                <li key={a.id}>
                  <Link href={`/train/activity/${a.id}`} className="flex items-center justify-between gap-3 rounded-lg px-1 py-2.5 hover:bg-gray-800/60">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        {a.title ?? (metric === "other" ? activityLabel(a.type) : META[metric].label)}
                        {a.environment === "indoor" && <span className="ml-1.5 text-[11px] font-normal text-gray-500">indoor</span>}
                      </p>
                      <p className="text-[11px] text-gray-500">
                        {dayLabel(a.started_at)} · {a.duration_s ? formatDuration(a.duration_s) : "—"}{d && <> · {d}</>}
                      </p>
                    </div>
                    <div className="shrink-0 text-right text-[11px] leading-4 text-gray-400 tabular">
                      <p>{a.avg_hr != null ? <><span className="text-red-400">♥</span> {a.avg_hr}{a.max_hr != null && <span className="text-gray-500"> / {a.max_hr}</span>}</> : <span className="text-gray-600">no HR</span>}</p>
                      <p>{a.energy_kcal != null ? <>{a.energy_kcal} kcal{kh != null && <span className="text-gray-500"> · {kh}/h</span>}</> : <span className="text-gray-600">no kcal</span>}</p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        {metric === "strength" && splits.length > 0 && (
          <div className="border-t border-gray-800 pt-3">
            <p className="mb-2 text-xs font-semibold text-gray-400">Split</p>
            <ul className="space-y-2.5">
              {splits.map((k) => (
                <li key={k} className="grid grid-cols-[4.5rem_1fr_2rem] items-center gap-3 text-sm">
                  <span className="text-gray-300">{SPLIT_LABEL[k]}</span>
                  <span className="h-2 rounded-full bg-gray-800">
                    <span className="block h-2 rounded-full bg-strength-500" style={{ width: `${(cur.split[k] / maxSplit) * 100}%` }} />
                  </span>
                  <span className="tabular text-right font-semibold">{cur.split[k]}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="border-t border-gray-800 pt-3">
          <p className="mb-3 text-xs text-gray-500">
            Last 12 months · <span className={`tabular text-base font-semibold ${META[metric].text}`}>{fmtTrend(trend[11].v)}</span> {trendUnit} in {monthName(month, "short")}
          </p>
          <div className="flex h-28 items-end gap-1.5">
            {trend.map(({ m, v }) => (
              <Link key={m} href={href(m)} scroll={false} className="group flex h-full flex-1 flex-col items-center justify-end gap-1" style={{ minHeight: 0 }} title={`${monthName(m, "short", true)}: ${fmtTrend(v)} ${trendUnit}`}>
                <span className={`w-full rounded-md ${v ? META[metric].bar : "bg-gray-800"} ${m === month ? "" : "opacity-45 group-hover:opacity-80"}`}
                  style={{ height: `${v ? Math.max(4, (v / maxTrend) * 100) : 3}%` }} />
                <span className={`text-[10px] ${m === month ? "font-semibold text-white" : "text-gray-600"}`}>{monthName(m, "narrow")}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>
      )}

      {/* Year to date */}
      <section className="rounded-2xl border border-gray-800 bg-gray-900 p-4" data-tour="year">
        <h2 className="mb-3 text-sm font-semibold">{year} So Far</h2>
        <dl className="grid grid-cols-4 gap-2 text-center">
          {(["swim", "bike", "run"] as Sport[]).map((s) => {
            const y = ytdSport(s);
            const d = dist(y.metres, s, units);
            return (
              <div key={s}>
                <dt className={`text-[11px] font-semibold ${META[s].text}`}>{META[s].label}</dt>
                <dd className="tabular mt-1 font-semibold">{d ? d.value : y.sessions ? "—" : "0"}<span className="ml-0.5 text-[11px] text-gray-500">{d?.unit ?? ""}</span></dd>
                <dd className="text-[11px] text-gray-500">{y.sessions}×</dd>
              </div>
            );
          })}
          <div>
            <dt className={`text-[11px] font-semibold ${META.strength.text}`}>Strength</dt>
            <dd className="tabular mt-1 font-semibold">{ytd.reduce((n, t) => n + t.strength, 0)}</dd>
            <dd className="text-[11px] text-gray-500">workouts</dd>
          </div>
        </dl>
      </section>
      <PageTour id="stats" steps={[
        { target: "month", title: "Pick a Month", body: "Use the arrows to move between months. Everything below follows the month you pick." },
        { target: "tiles", title: "Totals by Sport", body: "Distance, time and sessions for swim, bike, run, strength and more. Tap a tile, steps included, to see the details and trend below." },
        { target: "health", title: "Health", body: "Sleep, resting heart rate, HRV, VO₂ max and weight from Apple Health, shown next to your training." },
        { target: "records", title: "Personal Records", body: "Your longest and fastest swims, rides and runs from every workout you have logged." },
        { target: "energy", title: "Daily Calories", body: "An estimate of the calories you burn each day from your movement and workouts, with a target for a goal weight." },
        { target: "detail", title: "The Details", body: "Every workout for the sport you picked this month, then a 12-month trend. Tap a bar to jump to that month." },
        { target: "year", title: "Year So Far", body: "Your running totals for the year." },
      ]} />
    </main>
  );
}
