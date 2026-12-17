// Plan tab — the athlete's training calendar.
//   ?view=week (default) | month | phases     ?d=YYYY-MM-DD (any day in the period)
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  addDays, addMonths, currentTrainingWeek, daysBetween, firstOfMonth, formatDay,
  isValidISODate, mondayOf, parseISODate, weekdayIndex, type ISODate,
} from "@/lib/plan/dates";
import { getActivePlan, getContext, templateWeeksStatus, WORKOUT_COLUMNS, type PlannedWorkout } from "@/lib/plan/server";
import { formatMinutes } from "@/lib/plan/format";
import { disciplineStyle } from "@/lib/disciplines";
import { TEMPLATES } from "@/lib/templates/la-quinta-2027";
import WorkoutRow from "@/components/plan/WorkoutRow";
import { createPlanFromTemplate } from "./actions";

type Supa = NonNullable<Awaited<ReturnType<typeof getContext>>>["supabase"];
type View = "week" | "month" | "phases";

export default async function PlanPage({ searchParams }: { searchParams: { view?: string; d?: string } }) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const { supabase, user, today, units } = ctx;

  const plan = await getActivePlan(supabase, user.id);
  if (!plan) return <NoPlan today={today} />;

  const view: View = searchParams.view === "month" || searchParams.view === "phases" ? searchParams.view : "week";
  // Before the plan starts, open on week 1 instead of an empty current week.
  const notStarted = today < plan.start_date;
  const anchor: ISODate = isValidISODate(searchParams.d) ? searchParams.d : notStarted ? plan.start_date : today;

  const week = currentTrainingWeek(plan, today);
  const daysToRace = plan.race_date ? daysBetween(today, plan.race_date) : null;

  const { data: phases } = await supabase
    .from("plan_phases").select("id, name, start_date, end_date, hours_min, hours_max, notes")
    .eq("plan_id", plan.id).order("start_date");
  const currentPhase = (phases ?? []).find((p) => p.start_date <= today && today <= p.end_date);
  const grow = await templateWeeksStatus(supabase, plan);

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6 md:max-w-3xl">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold tracking-tight">{plan.name}</h1>
          <p className="mt-0.5 text-sm text-gray-400">
            {week === 0
              ? `Starts ${formatDay(plan.start_date, { weekday: "long", month: "short", day: "numeric" })}`
              : `Week ${week}`}
            {currentPhase && <> · {currentPhase.name}</>}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Link href="/plan/blocks" className="rounded-lg border border-gray-700 px-3 py-2 text-xs font-semibold text-gray-300 hover:border-gray-500">
            Blocks
          </Link>
          <Link href="/plan/settings" className="rounded-lg border border-gray-700 px-3 py-2 text-xs font-semibold text-gray-300 hover:border-gray-500">
            Plan settings
          </Link>
        </div>
      </div>

      {grow && (
        <Link href="/plan/settings#more-weeks" className="block rounded-xl border border-accent-500/40 bg-accent-500/10 px-4 py-3 text-sm text-gray-200 hover:border-accent-500">
          Weeks {grow.have + 1}–{grow.total} of your plan are ready. <span className="font-semibold text-accent-300">Add them →</span>
        </Link>
      )}

      {plan.status === "paused" && (
        <p className="rounded-xl border border-recovery-500/40 bg-recovery-500/10 px-4 py-3 text-sm text-recovery-400">
          This plan is paused. Workouts stay on the calendar but nothing moves until you resume it in Plan settings.
        </p>
      )}

      {plan.race_date && daysToRace !== null && daysToRace >= 0 && (
        <div className="flex items-center justify-between rounded-2xl border border-gray-800 bg-gray-900 px-4 py-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">{plan.race_name ?? "Race"}</p>
            <p className="text-sm text-gray-400">
              {formatDay(plan.race_date, { month: "long", day: "numeric", year: "numeric" })}
              {plan.race_date_provisional && <span className="ml-1.5 rounded bg-recovery-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-recovery-400">provisional</span>}
            </p>
          </div>
          <p className="text-right">
            <span className="tabular text-2xl font-bold">{daysToRace}</span>
            <span className="block text-xs text-gray-500">days to go</span>
          </p>
        </div>
      )}

      {notStarted && view === "week" && mondayOf(anchor) === mondayOf(plan.start_date) && (
        <p className="rounded-xl border border-gray-800 bg-gray-900 px-4 py-3 text-sm text-gray-300">
          Your plan starts {formatDay(plan.start_date, { weekday: "long", month: "short", day: "numeric" })}. Here&apos;s week 1. Tap any workout to see the details; on the day, open it and tap Start or Log.
        </p>
      )}

      {/* View switch */}
      <nav className="grid grid-cols-3 rounded-xl border border-gray-800 bg-gray-900 p-1 text-sm font-semibold">
        {(["week", "month", "phases"] as View[]).map((v) => (
          <Link
            key={v}
            href={`/plan?view=${v}&d=${anchor}`}
            className={`flex items-center justify-center rounded-lg capitalize ${view === v ? "bg-gray-800 text-white" : "text-gray-400 hover:text-gray-200"}`}
          >
            {v}
          </Link>
        ))}
      </nav>

      {view === "week" && <WeekView supabase={supabase} planId={plan.id} anchor={anchor} today={today} units={units} userId={user.id} />}
      {view === "month" && <MonthView supabase={supabase} planId={plan.id} anchor={anchor} today={today} userId={user.id} />}
      {view === "phases" && <PhasesView supabase={supabase} planId={plan.id} phases={phases ?? []} today={today} />}

      <Link href="/plan/split" className="block text-center text-xs text-gray-500 hover:text-gray-300">
        Strength split (AI-generated days) →
      </Link>
    </main>
  );
}

// ── Week ────────────────────────────────────────────────────────────────────
async function WeekView({ supabase, planId, anchor, today, units, userId }: { supabase: Supa; planId: string; anchor: ISODate; today: ISODate; units: "imperial" | "metric"; userId: string }) {
  const monday = mondayOf(anchor);
  const sunday = addDays(monday, 6);

  const [{ data: rows }, { data: weekMeta }, { data: weekBlocks }] = await Promise.all([
    supabase.from("planned_workouts").select(WORKOUT_COLUMNS)
      .eq("user_id", userId).or(`plan_id.eq.${planId},plan_id.is.null`).gte("scheduled_date", monday).lte("scheduled_date", sunday)
      .order("scheduled_date").order("sort"),
    supabase.from("plan_weeks").select("week_number, label, is_recovery, notes").eq("plan_id", planId),
    supabase.from("plan_blocks").select("id, name, kind, start_date, end_date, note")
      .eq("plan_id", planId).lte("start_date", sunday).gte("end_date", monday).order("start_date"),
  ]);
  const workouts = (rows ?? []) as PlannedWorkout[];
  const contentWeek = workouts.find((w) => w.plan_week != null)?.plan_week ?? null;
  const meta = (weekMeta ?? []).find((m) => m.week_number === contentWeek);

  const required = workouts.filter((w) => w.required);
  const doneCount = required.filter((w) => w.status === "completed" || w.status === "partial").length;
  const plannedSeconds = workouts.filter((w) => w.status !== "skipped").reduce((t, w) => t + (w.duration_s ?? 0), 0);

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <Link href={`/plan?view=week&d=${addDays(monday, -7)}`} className="grid h-11 w-11 place-items-center rounded-lg text-gray-400 hover:text-white" aria-label="Previous week">‹</Link>
        <div className="text-center">
          <p className="font-semibold">
            {formatDay(monday, { month: "short", day: "numeric" })} – {formatDay(sunday, { month: "short", day: "numeric" })}
          </p>
          <p className="text-xs text-gray-500">
            {contentWeek ? `Plan week ${contentWeek}` : "No plan week"}
            {meta?.label && <> · {meta.label}</>}
          </p>
        </div>
        <Link href={`/plan?view=week&d=${addDays(monday, 7)}`} className="grid h-11 w-11 place-items-center rounded-lg text-gray-400 hover:text-white" aria-label="Next week">›</Link>
      </div>

      {workouts.length > 0 && (
        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-xl border border-gray-800 bg-gray-900 py-2">
            <p className="tabular text-lg font-bold">{doneCount}/{required.length}</p>
            <p className="text-[11px] text-gray-500">required done</p>
          </div>
          <div className="rounded-xl border border-gray-800 bg-gray-900 py-2">
            <p className="tabular text-lg font-bold">{formatMinutes(plannedSeconds) ?? "—"}</p>
            <p className="text-[11px] text-gray-500">planned time</p>
          </div>
        </div>
      )}
      {meta?.notes && <p className="rounded-xl bg-gray-900 px-3 py-2 text-xs text-gray-400">{meta.notes}</p>}
      {(weekBlocks ?? []).map((b) => (
        <Link key={b.id} href="/plan/blocks" className="block rounded-xl border border-recovery-500/40 bg-recovery-500/10 px-3 py-2 text-sm text-recovery-400 hover:border-recovery-500">
          <span className="font-semibold">{b.name}</span>
          <span className="text-xs"> · {formatDay(b.start_date, { month: "short", day: "numeric" })} – {formatDay(b.end_date, { month: "short", day: "numeric" })} · {b.kind === "off" ? "Time off" : b.kind === "modified" ? "Modified routine" : "Lighter"}</span>
          {b.note && <span className="mt-0.5 block text-xs text-gray-400">{b.note}</span>}
        </Link>
      ))}

      <ol className="space-y-3">
        {Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((day) => {
          const list = workouts.filter((w) => w.scheduled_date === day);
          const isToday = day === today;
          return (
            <li key={day} id={day}>
              <div className="mb-1.5 flex items-center justify-between">
                <p className={`text-xs font-semibold uppercase tracking-wider ${isToday ? "text-white" : "text-gray-500"}`}>
                  {formatDay(day, { weekday: "long", month: "short", day: "numeric" })}
                  {isToday && <span className="ml-2 rounded-full bg-accent-500 px-2 py-0.5 text-[10px] text-on-color">Today</span>}
                </p>
                <Link href={`/plan/new?date=${day}`} className="text-xs text-gray-500 hover:text-gray-300" aria-label={`Add workout on ${day}`}>+ Add</Link>
              </div>
              {list.length ? (
                <div className="space-y-2">{list.map((w) => <WorkoutRow key={w.id} w={w} units={units} />)}</div>
              ) : (
                <p className="rounded-xl border border-dashed border-gray-800 px-3 py-2.5 text-xs text-gray-500">Rest day</p>
              )}
            </li>
          );
        })}
      </ol>

      {workouts.length > 0 && (
        <p className="text-center text-xs text-gray-500">
          Need to repeat this week or push the plan back? Use <Link href={`/plan/settings?week=${monday}`} className="underline">Plan settings</Link>.
        </p>
      )}
    </section>
  );
}

// ── Month ───────────────────────────────────────────────────────────────────
async function MonthView({ supabase, planId, anchor, today, userId }: { supabase: Supa; planId: string; anchor: ISODate; today: ISODate; userId: string }) {
  const first = firstOfMonth(anchor);
  const nextFirst = addMonths(first, 1);
  const gridStart = mondayOf(first);
  const gridEnd = addDays(mondayOf(addDays(nextFirst, -1)), 6);

  const { data } = await supabase.from("planned_workouts")
    .select("id, scheduled_date, discipline, status, required")
    .eq("user_id", userId).or(`plan_id.eq.${planId},plan_id.is.null`).gte("scheduled_date", gridStart).lte("scheduled_date", gridEnd);
  const rows = data ?? [];
  const days: ISODate[] = [];
  for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) days.push(d);

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <Link href={`/plan?view=month&d=${addMonths(first, -1)}`} className="grid h-11 w-11 place-items-center rounded-lg text-gray-400 hover:text-white" aria-label="Previous month">‹</Link>
        <p className="font-semibold">{parseISODate(first).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}</p>
        <Link href={`/plan?view=month&d=${nextFirst}`} className="grid h-11 w-11 place-items-center rounded-lg text-gray-400 hover:text-white" aria-label="Next month">›</Link>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-gray-500">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <div key={i}>{d}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {days.map((day) => {
          const list = rows.filter((r) => r.scheduled_date === day);
          const inMonth = day >= first && day < nextFirst;
          const allDone = list.length > 0 && list.filter((r) => r.required).every((r) => r.status === "completed" || r.status === "partial");
          return (
            <Link
              key={day}
              href={`/plan?view=week&d=${day}#${day}`}
              className={`flex min-h-[56px] flex-col items-center gap-1 rounded-lg border p-1 ${
                day === today ? "border-accent-500" : "border-gray-800"
              } ${inMonth ? "bg-gray-900" : "bg-transparent opacity-40"}`}
            >
              <span className={`tabular text-xs ${allDone ? "text-run-400" : "text-gray-300"}`}>{Number(day.slice(8))}</span>
              <span className="flex flex-wrap justify-center gap-0.5">
                {list.map((r) => (
                  <span
                    key={r.id}
                    className={`h-1.5 w-1.5 rounded-full ${disciplineStyle(r.discipline).bg} ${r.status === "skipped" ? "opacity-30" : ""}`}
                  />
                ))}
              </span>
            </Link>
          );
        })}
      </div>
      <Legend />
    </section>
  );
}

function Legend() {
  const items = ["swim", "bike", "run", "strength"] as const;
  return (
    <div className="flex flex-wrap justify-center gap-3 text-[11px] text-gray-400">
      {items.map((k) => (
        <span key={k} className="flex items-center gap-1">
          <span className={`h-2 w-2 rounded-full ${disciplineStyle(k).bg}`} /> {disciplineStyle(k).label}
        </span>
      ))}
    </div>
  );
}

// ── Phases + milestones ─────────────────────────────────────────────────────
async function PhasesView({ supabase, planId, phases, today }: {
  supabase: Supa; planId: string; today: ISODate;
  phases: { id: string; name: string; start_date: string; end_date: string; hours_min: number | null; hours_max: number | null; notes: string | null }[];
}) {
  const { data: milestones } = await supabase
    .from("milestones").select("id, target_month, discipline, target_text, status")
    .eq("plan_id", planId).order("target_month");
  const months = Array.from(new Set((milestones ?? []).map((m) => m.target_month)));

  return (
    <section className="space-y-6">
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">Training phases</p>
        <ol className="space-y-2">
          {phases.map((p) => {
            const current = p.start_date <= today && today <= p.end_date;
            const past = p.end_date < today;
            return (
              <li key={p.id} className={`rounded-xl border px-4 py-3 ${current ? "border-accent-500/60 bg-accent-500/5" : "border-gray-800 bg-gray-900"} ${past ? "opacity-60" : ""}`}>
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-semibold">{p.name}{current && <span className="ml-2 text-xs text-accent-400">now</span>}</p>
                  <p className="tabular shrink-0 text-xs text-gray-400">
                    {p.hours_min != null ? `${p.hours_min}–${p.hours_max} h/wk` : "Reduced"}
                  </p>
                </div>
                <p className="text-xs text-gray-500">
                  {formatDay(p.start_date, { month: "short", day: "numeric", year: "numeric" })} – {formatDay(p.end_date, { month: "short", day: "numeric", year: "numeric" })}
                </p>
                {p.notes && <p className="mt-1 text-xs text-gray-400">{p.notes}</p>}
              </li>
            );
          })}
        </ol>
        <p className="mt-2 text-xs text-gray-500">Hours are provisional targets, not mandatory weekly workloads.</p>
      </div>

      {months.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">Endurance milestones</p>
          <div className="overflow-hidden rounded-xl border border-gray-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-900 text-gray-500">
                <tr>
                  <th className="px-3 py-2 font-semibold">Month</th>
                  <th className="px-3 py-2 font-semibold text-swim-400">Long swim</th>
                  <th className="px-3 py-2 font-semibold text-bike-400">Long bike</th>
                  <th className="px-3 py-2 font-semibold text-run-400">Long run</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800">
                {months.map((m) => {
                  const cell = (d: string) => (milestones ?? []).find((x) => x.target_month === m && x.discipline === d);
                  return (
                    <tr key={m} className={m === firstOfMonth(today) ? "bg-accent-500/5" : ""}>
                      <td className="px-3 py-2 text-gray-300">{parseISODate(m).toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" })}</td>
                      {(["swim", "bike", "run"] as const).map((d) => {
                        const c = cell(d);
                        return <td key={d} className={`px-3 py-2 ${c?.status === "done" ? "text-run-400" : "text-gray-300"}`}>{c?.target_text ?? "—"}{c?.status === "done" && " ✓"}</td>;
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-gray-500">Milestones depend on fitness, recovery and available time — edit them as training evolves.</p>
        </div>
      )}
    </section>
  );
}

// ── No plan yet ─────────────────────────────────────────────────────────────
function NoPlan({ today }: { today: ISODate }) {
  const t = TEMPLATES[0];
  const nextMonday = weekdayIndex(today) === 0 ? today : addDays(mondayOf(today), 7);
  const defaultStart = t.default_start_date >= today ? t.default_start_date : nextMonday;
  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Plan</h1>
        <p className="mt-0.5 text-sm text-gray-400">Set up a training plan to fill your calendar</p>
      </div>

      <Link href="/plan/choose" className="block rounded-2xl border border-accent-500/50 bg-accent-500/10 p-4 hover:border-accent-500">
        <span className="font-semibold">Choose a training plan</span>
        <span className="mt-0.5 block text-sm text-gray-400">
          Sprint, Olympic, 70.3 and Ironman triathlon · 5K, 10K, half marathon and marathon · Hyrox. Beginner or intermediate, built back from your race date.
        </span>
      </Link>

      <form action={createPlanFromTemplate} className="space-y-4 rounded-2xl border border-gray-800 bg-gray-900 p-4">
        <input type="hidden" name="template_key" value={t.key} />
        <div>
          <p className="font-semibold">{t.name}</p>
          <p className="mt-1 text-sm text-gray-400">{t.description}</p>
          <p className="mt-2 text-xs text-gray-500">
            8-week foundation block, annual phase roadmap and monthly milestones. Everything is editable after it's created.
          </p>
        </div>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-300">Start date (week 1 begins that Monday)</span>
          <input type="date" name="start_date" defaultValue={defaultStart} required className="w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2.5 text-white" />
        </label>
        <button className="w-full rounded-xl bg-accent-500 py-3 font-semibold text-on-color hover:bg-accent-600">
          Create plan
        </button>
      </form>

      <Link href="/plan/import" className="block rounded-2xl border border-gray-800 p-4 text-sm text-gray-300 hover:border-gray-600">
        <span className="font-semibold">Import a plan file</span>
        <span className="block text-xs text-gray-500">From a coach, a friend, or a plan you exported</span>
      </Link>

      <Link href="/plan/split" className="block rounded-2xl border border-gray-800 p-4 text-sm text-gray-300 hover:border-gray-600">
        <span className="font-semibold">Strength split</span>
        <span className="block text-xs text-gray-500">View your AI-generated lifting days</span>
      </Link>
    </main>
  );
}
