import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getContext, WORKOUT_COLUMNS, type PlannedWorkout } from "@/lib/plan/server";
import { formatDay } from "@/lib/plan/dates";
import { targetSummary, STATUS_CLASS, STATUS_LABEL } from "@/lib/plan/format";
import { describeSegment, swimTotal, toUnit, type SwimSegment, type SwimUnit } from "@/lib/plan/swim";
import { disciplineStyle } from "@/lib/disciplines";
import { formatDuration, formatDistance, formatSwimDistance } from "@/lib/units";
import type { Exercise } from "@/types";
import WorkoutFields from "@/components/plan/WorkoutFields";
import PageTour from "@/components/shell/PageTour";
import { deleteWorkout, moveWorkout, setWorkoutStatus, startPlannedStrength, updateWorkout } from "../../actions";
import BackLink from "@/components/shell/BackLink";

const ENV_LABEL: Record<string, string> = { indoor: "Indoor", outdoor: "Outdoor", pool: "Pool", open_water: "Open Water" };

export default async function PlannedWorkoutPage({ params, searchParams }: { params: { id: string }; searchParams: { saved?: string } }) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const { supabase, user, units, today } = ctx;

  const { data } = await supabase.from("planned_workouts").select(WORKOUT_COLUMNS).eq("id", params.id).eq("user_id", user.id).maybeSingle();
  if (!data) notFound();
  const w = data as PlannedWorkout;
  const d = disciplineStyle(w.discipline);

  const [{ data: activity }, { data: events }] = await Promise.all([
    w.completed_activity_id
      ? supabase.from("activities").select("id, type, source, started_at, duration_s, distance_m, avg_hr, rpe, notes, strength_session_id").eq("id", w.completed_activity_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("planned_workout_events").select("kind, detail, created_at").eq("planned_workout_id", w.id).order("created_at", { ascending: false }).limit(10),
  ]);

  const steps = w.steps as
    | { kind: "swim"; unit?: SwimUnit; pool_length_m?: number; segments: SwimSegment[] }
    | { kind: "strength"; muscle_focus: string; exercises: Exercise[] }
    | null;
  const swimUnit: SwimUnit = steps?.kind === "swim" ? steps.unit ?? "m" : "m";
  const editLink = "text-xs font-semibold text-accent-300 hover:underline";

  const canStartStrength = w.discipline === "strength" && w.status !== "completed";
  const canLog = w.discipline !== "strength" && w.status !== "completed";
  const btn = "rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors";

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
      <BackLink fallback={`/plan?d=${w.scheduled_date}#${w.scheduled_date}`} className="text-sm text-gray-400 hover:text-white" />

      <header className={`rounded-2xl border ${d.border} ${d.bgSoft} p-4`}>
        <p className={`text-xs font-semibold uppercase tracking-wider ${d.text}`}>
          {d.label}{w.environment && <> · {ENV_LABEL[w.environment] ?? w.environment}</>}{!w.required && " · optional"}
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">{w.title}</h1>
        <p className="mt-1 text-sm text-gray-300">
          {formatDay(w.scheduled_date, { weekday: "long", month: "long", day: "numeric" })}
          {w.plan_week && <> · Plan week {w.plan_week}</>}
        </p>
        {w.scheduled_date !== w.original_date && (
          <p className="mt-1 text-xs text-gray-400">Moved from {formatDay(w.original_date)}</p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {targetSummary(w, units) && <span className="tabular text-lg font-bold">{targetSummary(w, units)}</span>}
          <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STATUS_CLASS[w.status]}`}>{STATUS_LABEL[w.status]}</span>
        </div>
        {w.intensity && <p className="mt-2 text-sm text-gray-300">{w.intensity}</p>}
      </header>

      {searchParams.saved === "sets" && <p className="rounded-xl border border-run-500/40 bg-run-500/10 px-4 py-2 text-sm text-run-400">Saved.</p>}

      {/* Primary action */}
      {canStartStrength && (
        <form action={startPlannedStrength.bind(null, w.id)} data-tour="start">
          <button className="w-full rounded-xl bg-accent-500 py-3.5 font-semibold text-on-color hover:bg-accent-600">
            {w.scheduled_date === today ? "Start Workout" : "Start This Workout Now"}
          </button>
        </form>
      )}
      {canLog && (
        <Link href={`/train/log?planned=${w.id}`} data-tour="log" className={`block w-full rounded-xl ${d.bg} py-3.5 text-center font-semibold text-on-color`}>
          Log This Workout
        </Link>
      )}

      {w.instructions && <p className="whitespace-pre-line text-sm text-gray-300">{w.instructions}</p>}

      {/* Structured steps */}
      {steps?.kind === "swim" && steps.segments?.length > 0 && (
        <section className="rounded-2xl border border-gray-800 bg-gray-900 p-4">
          <div className="mb-2 flex items-baseline justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
              Sets{steps.pool_length_m && <> · {toUnit(steps.pool_length_m, swimUnit)} {swimUnit} pool</>}
            </p>
            <Link href={`/plan/workout/${w.id}/sets`} data-tour="sets" className={editLink}>Edit Sets</Link>
          </div>
          <ol className="space-y-1.5 text-sm">
            {steps.segments.map((s, i) => <li key={i} className="tabular">{describeSegment(s, swimUnit)}</li>)}
          </ol>
          <p className="mt-3 border-t border-gray-800 pt-2 text-sm font-semibold">
            Total {formatSwimDistance(swimTotal(steps.segments), swimUnit === "yd" ? "imperial" : "metric")}
          </p>
        </section>
      )}
      {steps?.kind === "strength" && steps.exercises?.length > 0 && (
        <section className="rounded-2xl border border-gray-800 bg-gray-900 p-4">
          <div className="mb-2 flex items-baseline justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">{steps.muscle_focus}</p>
            <Link href={`/plan/workout/${w.id}/sets`} data-tour="sets" className={editLink}>Edit Exercises</Link>
          </div>
          <ol className="divide-y divide-gray-800 text-sm">
            {steps.exercises.map((e, i) => (
              <li key={i} className="flex items-baseline justify-between gap-3 py-2">
                <span>{e.name}</span>
                <span className="tabular shrink-0 text-gray-400">{e.sets} × {e.rep_range}</span>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-xs text-gray-500">You can swap or skip exercises during the workout.</p>
        </section>
      )}

      {(w.discipline === "swim" || w.discipline === "strength") && !(steps?.kind === "swim" && steps.segments?.length) && !(steps?.kind === "strength" && steps.exercises?.length) && (
        <Link href={`/plan/workout/${w.id}/sets`} className="block rounded-2xl border border-dashed border-gray-700 p-4 text-center text-sm font-semibold text-gray-300 hover:border-gray-500">
          {w.discipline === "swim" ? "+ Add swim sets" : "+ Add exercises"}
        </Link>
      )}

      {/* What actually happened */}
      {activity && (
        <section className="rounded-2xl border border-run-500/40 bg-run-500/5 p-4 text-sm">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-run-400">Completed</p>
          <p>
            {formatDuration(activity.duration_s)}
            {activity.distance_m != null && <> · {activity.type === "swim" ? formatSwimDistance(activity.distance_m, units) : formatDistance(activity.distance_m, units)}</>}
            {activity.avg_hr != null && <> · {activity.avg_hr} bpm avg</>}
            {activity.rpe != null && <> · RPE {activity.rpe}</>}
          </p>
          {activity.notes && <p className="mt-1 text-gray-400">{activity.notes}</p>}
          {activity.strength_session_id && (
            <Link href={`/workout/${activity.strength_session_id}/summary`} className="mt-2 inline-block text-xs underline">View Session</Link>
          )}
        </section>
      )}

      {/* Status */}
      {w.status !== "completed" && (
        <section className="space-y-2" data-tour="status">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Mark as</p>
          <div className="grid grid-cols-3 gap-2">
            {(["completed", "partial", "skipped"] as const).map((s) => (
              <form key={s} action={setWorkoutStatus.bind(null, w.id, s)}>
                <button disabled={w.status === s} className={`${btn} w-full ${w.status === s ? "border-gray-500 text-white" : "border-gray-700 text-gray-300 hover:border-gray-500"}`}>
                  {STATUS_LABEL[s]}
                </button>
              </form>
            ))}
          </div>
          {w.status !== "planned" && (
            <form action={setWorkoutStatus.bind(null, w.id, "planned")}>
              <button className="text-xs text-gray-500 underline">Reset to Planned</button>
            </form>
          )}
          <p className="text-xs text-gray-500">"Done" here records completion without workout data. Use Log for times and distances.</p>
        </section>
      )}

      {/* Move */}
      {w.status !== "completed" && (
        <form action={moveWorkout.bind(null, w.id)} className="flex items-end gap-2" data-tour="move">
          <label className="flex-1">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-500">Move to</span>
            <input type="date" name="date" defaultValue={w.scheduled_date} required className="w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2.5 text-white" />
          </label>
          <button className={`${btn} border-gray-700 text-gray-200 hover:border-gray-500`}>Move</button>
        </form>
      )}

      {/* Edit */}
      <details className="rounded-2xl border border-gray-800 bg-gray-900" data-tour="edit">
        <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Edit Workout</summary>
        <form action={updateWorkout.bind(null, w.id)} className="space-y-4 border-t border-gray-800 p-4">
          <WorkoutFields units={units} initial={w} />
          {steps?.kind === "swim" && <p className="text-xs text-gray-500">Changing the distance clears the structured sets so the total never disagrees with them.</p>}
          <button className="w-full rounded-xl bg-accent-500 py-3 font-semibold text-on-color hover:bg-accent-600">Save Changes</button>
        </form>
      </details>

      {w.status !== "completed" && (
        <details className="rounded-2xl border border-gray-800">
          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-gray-400">Remove from Plan</summary>
          <form action={deleteWorkout.bind(null, w.id)} className="border-t border-gray-800 p-4">
            <button className="w-full rounded-xl border border-red-500/40 py-2.5 text-sm font-semibold text-red-400 hover:bg-red-500/10">
              Yes, Remove This Workout
            </button>
          </form>
        </details>
      )}

      {events && events.length > 0 && (
        <section>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-gray-500">History</p>
          <ul className="space-y-1 text-xs text-gray-500">
            {events.map((e, i) => {
              const det = (e.detail ?? {}) as Record<string, string>;
              const when = new Date(e.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
              const text =
                e.kind === "moved" ? `Moved ${formatDay(det.from)} → ${formatDay(det.to)}` :
                e.kind === "status" ? (det.unlinked ? "Workout unlinked" : det.auto ? `Marked ${STATUS_LABEL[det.to] ?? det.to} by an imported workout` : `Marked ${STATUS_LABEL[det.to] ?? det.to}`) :
                e.kind === "created" ? "Added" : "Edited";
              return <li key={i}>{when} · {text}</li>;
            })}
          </ul>
        </section>
      )}

      <PageTour id="plan-workout" steps={[
        { target: "start", title: "Start the Workout", body: "Opens the workout tracker with every exercise loaded. Log weight and reps as you go; a rest timer runs between sets." },
        { target: "log", title: "Log It When You Are Done", body: "Enter time, distance and how it felt. If your watch syncs to Apple Health, the workout links up on its own and this fills in for you." },
        { target: "sets", title: "Change the Details", body: "Swap exercises or change sets, reps and swim intervals for this one session." },
        { target: "status", title: "Done, Partly Done or Skipped", body: "A quick way to mark the session without entering any data." },
        { target: "move", title: "Move It", body: "Pick another date and the workout moves there. Nothing else in the plan changes." },
        { target: "edit", title: "Edit Workout", body: "Change the title, duration, distance, intensity or notes." },
      ]} />
    </main>
  );
}
