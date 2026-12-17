// Edit the structure of a planned workout: a swim's sets or a strength
// workout's exercises. Other disciplines go back to the workout page.
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getContext, WORKOUT_COLUMNS, type PlannedWorkout } from "@/lib/plan/server";
import { toUnit, type SwimSegment, type SwimUnit } from "@/lib/plan/swim";
import { disciplineStyle } from "@/lib/disciplines";
import { formatDay } from "@/lib/plan/dates";
import type { Exercise } from "@/types";
import { StrengthEditor, SwimSetsEditor, type ExerciseRow, type SwimRow } from "@/components/plan/SetsEditor";
import { saveStrengthExercises, saveSwimSets } from "../../../actions";
import BackLink from "@/components/shell/BackLink";

export default async function EditSetsPage({ params, searchParams }: { params: { id: string }; searchParams: { error?: string } }) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const { supabase, user, units } = ctx;
  const { data } = await supabase.from("planned_workouts").select(WORKOUT_COLUMNS).eq("id", params.id).eq("user_id", user.id).maybeSingle();
  if (!data) notFound();
  const w = data as PlannedWorkout;
  if (w.discipline !== "swim" && w.discipline !== "strength") redirect(`/plan/workout/${w.id}`);
  const d = disciplineStyle(w.discipline);

  const steps = w.steps as
    | { kind: "swim"; unit?: SwimUnit; pool_length_m?: number; segments: SwimSegment[] }
    | { kind: "strength"; muscle_focus: string; exercises: Exercise[] }
    | null;

  const swimUnit: SwimUnit = steps?.kind === "swim" ? steps.unit ?? "m" : units === "imperial" ? "yd" : "m";
  const swimRows: SwimRow[] = steps?.kind === "swim"
    ? steps.segments.map((s) => ({
        label: s.label, reps: String(s.reps), distance: String(toUnit(s.distance_m, swimUnit)),
        rest_s: s.rest_s ? String(s.rest_s) : "", stroke: s.stroke ?? "",
      }))
    : [];
  const exRows: ExerciseRow[] = steps?.kind === "strength"
    ? steps.exercises.map((e) => ({
        name: e.name, sets: String(e.sets), rep_range: e.rep_range, rest_seconds: String(e.rest_seconds ?? 90), coaching_note: e.coaching_note ?? "",
      }))
    : [];

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
      <div>
        <BackLink fallback={`/plan/workout/${w.id}`} className="text-sm text-gray-400 hover:text-white" />
        <p className={`mt-2 text-xs font-semibold uppercase tracking-wider ${d.text}`}>{formatDay(w.scheduled_date, { weekday: "long", month: "long", day: "numeric" })}</p>
        <h1 className="text-2xl font-bold tracking-tight">{w.discipline === "swim" ? "Edit Sets" : "Edit Exercises"}</h1>
        <p className="text-sm text-gray-400">{w.title}</p>
      </div>

      {searchParams.error && <p className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm text-red-400" role="alert">{searchParams.error}</p>}

      {w.discipline === "swim" ? (
        <form action={saveSwimSets.bind(null, w.id)} className="space-y-4">
          <SwimSetsEditor initial={swimRows} unit={swimUnit}
            pool={steps?.kind === "swim" && steps.pool_length_m ? String(toUnit(steps.pool_length_m, swimUnit)) : ""} />
          <p className="text-xs text-gray-500">The workout&apos;s distance becomes the total of these sets.</p>
          <button className={`w-full rounded-xl ${d.bg} py-3.5 font-semibold text-on-color`}>Save Sets</button>
        </form>
      ) : (
        <form action={saveStrengthExercises.bind(null, w.id)} className="space-y-4">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-300">Focus</span>
            <input name="focus" maxLength={80} defaultValue={steps?.kind === "strength" ? steps.muscle_focus : ""} placeholder="e.g. Legs and core"
              className="w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2.5 text-white" />
          </label>
          <StrengthEditor initial={exRows} />
          <p className="text-xs text-gray-500">Start workout uses this list. You can still swap or skip exercises during the session.</p>
          <button className={`w-full rounded-xl ${d.bg} py-3.5 font-semibold text-on-color`}>Save Exercises</button>
        </form>
      )}
    </main>
  );
}
