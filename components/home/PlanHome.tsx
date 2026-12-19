// Home for athletes with a training plan: today's workouts, a snapshot of this
// week (planned vs done, distance and time per sport), and a look at tomorrow.
import Link from "next/link";
import { addDays, currentTrainingWeek, formatDay, mondayOf, type ISODate } from "@/lib/plan/dates";
import { WORKOUT_COLUMNS, type PlanRow, type PlannedWorkout } from "@/lib/plan/server";
import { formatMinutes, STATUS_CLASS, STATUS_LABEL, targetSummary } from "@/lib/plan/format";
import { disciplineStyle } from "@/lib/disciplines";
import { rangeTotals, type Sport } from "@/lib/stats/monthly";
import { formatPace, metresToMiles, metresToYards } from "@/lib/units";
import { todayIn } from "@/lib/plan/dates";
import type { UnitSystem } from "@/lib/preferences";
import type { createServerClient } from "@/lib/supabase/server";
import { startPlannedStrength } from "@/app/(protected)/plan/actions";
import GoalsCard from "@/components/home/GoalsCard";
import HealthSnapshot from "@/components/health/HealthSnapshot";
import { daysBetween } from "@/lib/plan/dates";
import WeekDayPicker, { type Day } from "@/components/home/WeekDayPicker";

type Supa = ReturnType<typeof createServerClient>;
type Props = { supabase: Supa; userId: string; plan: PlanRow; today: ISODate; tz: string; units: UnitSystem };

const SPORTS: { key: Sport; label: string }[] = [
  { key: "swim", label: "Swim" }, { key: "bike", label: "Bike" }, { key: "run", label: "Run" },
];

function distance(metres: number | null, sport: Sport, units: UnitSystem): { v: string; u: string } {
  const u = sport === "swim" ? (units === "imperial" ? "yd" : "m") : units === "imperial" ? "mi" : "km";
  if (metres == null) return { v: "—", u };
  if (sport === "swim") return { v: Math.round(units === "imperial" ? metresToYards(metres) : metres).toLocaleString("en-US"), u };
  return { v: (units === "imperial" ? metresToMiles(metres) : metres / 1000).toFixed(1), u };
}

const canStart = (w: PlannedWorkout) => {
  const steps = w.steps as { kind?: string; exercises?: unknown[] } | null;
  return w.discipline === "strength" && steps?.kind === "strength" && !!steps.exercises?.length;
};

export default async function PlanHome({ supabase, userId, plan, today, tz, units }: Props) {
  const monday = mondayOf(today);
  const sunday = addDays(monday, 6);
  const tomorrow = addDays(today, 1);
  const lastDay = tomorrow > sunday ? tomorrow : sunday;

  // A day's margin either side of the week in UTC covers every time zone.
  const from = new Date(`${monday}T00:00:00Z`); from.setUTCDate(from.getUTCDate() - 1);
  const to = new Date(`${sunday}T00:00:00Z`); to.setUTCDate(to.getUTCDate() + 2);

  const [{ data: wRows }, { data: aRows }] = await Promise.all([
    supabase.from("planned_workouts").select(WORKOUT_COLUMNS)
      .eq("user_id", userId).or(`plan_id.eq.${plan.id},plan_id.is.null`)
      .gte("scheduled_date", monday).lte("scheduled_date", lastDay)
      .order("scheduled_date").order("sort"),
    supabase.from("activities").select("id, type, title, started_at, duration_s, distance_m, planned_workout_id")
      .eq("user_id", userId).gte("started_at", from.toISOString()).lt("started_at", to.toISOString()),
  ]);
  const workouts = (wRows ?? []) as PlannedWorkout[];
  const activities = aRows ?? [];
  const brickStart = new Map(activities.filter((a) => a.type === "brick").map((a) => [a.id, a.started_at]));
  const { data: segs } = brickStart.size
    ? await supabase.from("activity_segments").select("activity_id, type, duration_s, distance_m").in("activity_id", Array.from(brickStart.keys()))
    : { data: [] };
  const segments = (segs ?? []).map((s) => ({ ...s, started_at: brickStart.get(s.activity_id)! }));

  const week = rangeTotals(activities, segments, tz, monday, sunday);
  const weekWorkouts = workouts.filter((w) => w.scheduled_date <= sunday);
  const required = weekWorkouts.filter((w) => w.required);
  const done = required.filter((w) => w.status === "completed" || w.status === "partial").length;
  const plannedSecs = weekWorkouts.filter((w) => w.status !== "skipped").reduce((t, w) => t + (w.duration_s ?? 0), 0);
  const todays = workouts.filter((w) => w.scheduled_date === today);
  const tomorrows = workouts.filter((w) => w.scheduled_date === tomorrow);
  const trainingWeek = currentTrainingWeek(plan, today);
  const unplanned = activities
    .filter((a) => !a.planned_workout_id)
    .map((a) => ({ ...a, day: todayIn(tz, new Date(a.started_at)) }));
  const daysToRace = plan.race_date && plan.race_date >= today ? daysBetween(today, plan.race_date) : null;
  const runPace = week.sports.run.pacedMetres > 0
    ? week.sports.run.pacedSeconds / (units === "imperial" ? metresToMiles(week.sports.run.pacedMetres) : week.sports.run.pacedMetres / 1000)
    : null;

  const weekDays: Day[] = Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((day) => ({
    day,
    letter: formatDay(day, { weekday: "narrow" }),
    label: formatDay(day, { weekday: "long", month: "short", day: "numeric" }),
    past: day < today,
    items: [
      ...weekWorkouts.filter((w) => w.scheduled_date === day).map((w) => {
        const d = disciplineStyle(w.discipline);
        const filled = w.status === "completed" || w.status === "partial";
        const summary = targetSummary(w, units);
        return {
          id: w.id,
          href: `/plan/workout/${w.id}`,
          title: w.title,
          sub: [d.label, summary, w.required ? null : "optional"].filter(Boolean).join(" · "),
          text: d.text,
          dot: filled ? d.bg : w.status === "skipped" ? "bg-gray-700" : `border ${d.border}`,
          status: w.status === "planned" ? null : STATUS_LABEL[w.status],
        };
      }),
      ...unplanned.filter((a) => a.day === day).map((a) => {
        const d = disciplineStyle(a.type);
        return {
          id: a.id,
          href: `/train/activity/${a.id}`,
          title: a.title ?? d.label,
          sub: [d.label, formatMinutes(a.duration_s ?? 0)].filter(Boolean).join(" · "),
          text: d.text,
          dot: d.bg,
          status: "Logged",
        };
      }),
    ],
  }));

  return (
    <>
      {/* ── Today ─────────────────────────────────────────────────────────── */}
      <section className="rounded-3xl border border-gray-800 bg-gray-900 p-5" data-tour="today">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
              Today · {formatDay(today, { weekday: "long", month: "short", day: "numeric" })}
            </p>
            <p className="mt-1 truncate text-sm text-gray-400">
              {plan.name} · {trainingWeek === 0 ? `starts ${formatDay(plan.start_date, { weekday: "short", month: "short", day: "numeric" })}` : `week ${trainingWeek}`}
            </p>
          </div>
          {daysToRace !== null ? (
            <Link href="/plan" className="shrink-0 text-right" title={plan.race_name ?? "Race"}>
              <span className="tabular block text-2xl font-semibold leading-none">{daysToRace}</span>
              <span className="block text-[11px] text-gray-500">days to race</span>
            </Link>
          ) : (
            <Link href="/plan" className="shrink-0 text-xs font-semibold text-gray-400 hover:text-white">Plan →</Link>
          )}
        </div>

        {todays.length === 0 ? (
          <div className="mt-4">
            <p className="text-xl font-semibold tracking-tight">{trainingWeek === 0 ? "Before the Plan Starts" : "Rest Day"}</p>
            <p className="mt-1 text-sm text-gray-400">
              {trainingWeek === 0 ? "Train however you like. Anything you log still counts toward this week." : "Nothing scheduled. Recover well."}
            </p>
            <Link href="/train/log" className="mt-4 block rounded-xl border border-gray-700 py-3 text-center text-sm font-semibold text-gray-200 hover:border-gray-500">
              Log an Activity
            </Link>
          </div>
        ) : (
          <ul className="mt-4 space-y-3">
            {todays.map((w) => {
              const d = disciplineStyle(w.discipline);
              const summary = targetSummary(w, units);
              const open = w.status === "planned";
              return (
                <li key={w.id} className="rounded-2xl border border-gray-800 bg-gray-950/60 p-4">
                  <Link href={`/plan/workout/${w.id}`} className="block" style={{ minHeight: 0 }}>
                    <p className={`flex items-center gap-1.5 text-xs font-semibold ${d.text}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${d.bg}`} />{d.label}
                      {!w.required && <span className="font-normal text-gray-500">· optional</span>}
                    </p>
                    <p className="mt-1 text-lg font-semibold leading-tight">{w.title}</p>
                    {summary && <p className="tabular mt-0.5 text-sm text-gray-400">{summary}</p>}
                  </Link>
                  {open ? (
                    canStart(w) ? (
                      <form action={startPlannedStrength.bind(null, w.id)} className="mt-3">
                        <button className="w-full rounded-xl bg-accent-500 py-3 font-semibold text-on-color hover:bg-accent-600">Start Workout</button>
                      </form>
                    ) : (
                      <Link href={`/train/log?planned=${w.id}`} className="mt-3 block rounded-xl bg-accent-500 py-3 text-center font-semibold text-on-color hover:bg-accent-600">
                        Log It
                      </Link>
                    )
                  ) : (
                    <span className={`mt-3 inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STATUS_CLASS[w.status]}`}>{STATUS_LABEL[w.status]}</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ── This week ─────────────────────────────────────────────────────── */}
      <section className="rounded-3xl border border-gray-800 bg-gray-900 p-5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-semibold">This Week</h2>
          <p className="text-xs text-gray-500">
            {formatDay(monday, { month: "short", day: "numeric" })} – {formatDay(sunday, { month: "short", day: "numeric" })}
          </p>
        </div>

        {/* Day strip: tap a day to see (and open) its workouts */}
        <div data-tour="days"><WeekDayPicker today={today} days={weekDays} /></div>

        {/* Planned vs done */}
        {required.length > 0 ? (
          <div className="mt-4">
            <div className="flex items-baseline justify-between text-sm">
              <span><span className="tabular text-2xl font-semibold">{done}</span><span className="text-gray-500"> / {required.length} key workouts</span></span>
              <span className="tabular text-xs text-gray-500">{formatMinutes(week.seconds) ?? "0m"} of {formatMinutes(plannedSecs) ?? "—"} planned</span>
            </div>
            <div className="mt-2 h-1.5 rounded-full bg-gray-800">
              <div className="h-1.5 rounded-full bg-accent-500" style={{ width: `${Math.min(100, (done / required.length) * 100)}%` }} />
            </div>
          </div>
        ) : (
          <p className="mt-4 text-sm text-gray-400">
            <span className="tabular text-2xl font-semibold text-white">{week.count}</span> {week.count === 1 ? "session" : "sessions"}
            <span className="text-gray-500"> · {formatMinutes(week.seconds) ?? "0m"} training</span>
          </p>
        )}

        {/* Per-sport numbers */}
        <dl className="mt-5 grid grid-cols-2 gap-2.5" data-tour="week-numbers">
          {SPORTS.map(({ key, label }) => {
            const t = week.sports[key];
            const d = distance(t.metres, key, units);
            const st = disciplineStyle(key);
            return (
              <div key={key} className="rounded-2xl bg-gray-950/60 px-3.5 py-3">
                <dt className={`text-xs font-semibold ${st.text}`}>{label}</dt>
                <dd className="tabular mt-1 text-2xl font-semibold tracking-tight">
                  {t.sessions ? d.v : "0"}<span className="ml-1 text-xs font-medium text-gray-500">{d.u}</span>
                </dd>
                <dd className="tabular text-[11px] text-gray-500">
                  {t.sessions ? `${formatMinutes(t.seconds) ?? "—"}${key === "run" && runPace ? ` · ${formatPace(runPace, units)}` : ""}` : "—"}
                </dd>
              </div>
            );
          })}
          <div className="rounded-2xl bg-gray-950/60 px-3.5 py-3">
            <dt className={`text-xs font-semibold ${disciplineStyle("strength").text}`}>Strength</dt>
            <dd className="tabular mt-1 text-2xl font-semibold tracking-tight">{week.strength}<span className="ml-1 text-xs font-medium text-gray-500">{week.strength === 1 ? "session" : "sessions"}</span></dd>
            <dd className="tabular text-[11px] text-gray-500">
              {week.strength ? (["push", "pull", "legs", "upper", "lower", "full"] as const).filter((k) => week.split[k]).map((k) => `${week.split[k]} ${k}`).join(" · ") || "—" : "—"}
            </dd>
          </div>
        </dl>
        <Link href="/stats" className="mt-4 block text-center text-xs font-semibold text-gray-500 hover:text-gray-300">Monthly Stats →</Link>
      </section>

      <div data-tour="health" className="empty:hidden"><HealthSnapshot supabase={supabase} userId={userId} today={today} /></div>

      <div data-tour="goals" className="empty:hidden"><GoalsCard supabase={supabase} userId={userId} planId={plan.id} today={today} tz={tz} units={units} /></div>

      {/* ── Tomorrow ──────────────────────────────────────────────────────── */}
      <section className="rounded-3xl border border-gray-800 bg-gray-900/60 p-5" data-tour="tomorrow">
        <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
          Tomorrow · {formatDay(tomorrow, { weekday: "long", month: "short", day: "numeric" })}
        </p>
        {tomorrows.length === 0 ? (
          <p className="mt-2 text-sm text-gray-400">
            {tomorrow < plan.start_date ? "Nothing planned yet." : "Rest day."}
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {tomorrows.map((w) => {
              const d = disciplineStyle(w.discipline);
              const summary = targetSummary(w, units);
              return (
                <li key={w.id}>
                  <Link href={`/plan/workout/${w.id}`} className="flex items-center gap-3 rounded-xl px-1 py-1.5 hover:bg-gray-800/50">
                    <span className={`h-8 w-1 shrink-0 rounded-full ${d.bg}`} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{w.title}{!w.required && <span className="ml-1.5 text-xs font-normal text-gray-500">optional</span>}</span>
                      <span className="block truncate text-xs text-gray-400"><span className={d.text}>{d.label}</span>{summary && <> · {summary}</>}</span>
                    </span>
                    <span className="text-gray-600">›</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
