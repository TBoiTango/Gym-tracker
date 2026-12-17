// Lifting records — best weight per exercise and most-trained exercises.
// (Moved off the main Stats page, which now shows monthly totals.)
import { redirect } from "next/navigation";
import Link from "next/link";
import { createServerClient } from "@/lib/supabase/server";
import type { ExerciseLog } from "@/types";
import Card from "@/components/ui/Card";
import PRList from "@/components/analytics/PRList";
import { isCardioExercise } from "@/lib/exercise-classifier";
import BackLink from "@/components/shell/BackLink";

export default async function LiftingRecordsPage() {
  const supabase = createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: sessions } = await supabase
    .from("workout_sessions").select("id")
    .eq("user_id", user.id).not("completed_at", "is", null);
  const ids = (sessions ?? []).map((s) => s.id);
  const { data: logs } = ids.length
    ? await supabase.from("exercise_logs").select("*").in("session_id", ids)
    : { data: [] };
  const lifts = ((logs ?? []) as ExerciseLog[]).filter((l) => !isCardioExercise(l.exercise_name));

  const best = new Map<string, number>();
  const freq = new Map<string, number>();
  for (const l of lifts) {
    const w = Math.max(0, ...((l.weight_per_set as number[]) ?? []));
    if (w > (best.get(l.exercise_name) ?? -1)) best.set(l.exercise_name, w);
    freq.set(l.exercise_name, (freq.get(l.exercise_name) ?? 0) + 1);
  }
  const prs = Array.from(best.entries()).filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]).slice(0, 15);
  const top = Array.from(freq.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8);

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6 md:max-w-3xl">
      <BackLink fallback={"/stats"} className="text-sm text-gray-400 hover:text-white" />
      <h1 className="text-2xl font-semibold tracking-tight">Lifting Records</h1>

      <Card>
        <p className="mb-4 text-xs font-semibold uppercase tracking-wider text-gray-500">Best Weight</p>
        {prs.length ? <PRList prs={prs} /> : <p className="text-sm text-gray-500">No lifts logged yet.</p>}
      </Card>

      <Card>
        <p className="mb-4 text-xs font-semibold uppercase tracking-wider text-gray-500">Most Trained Exercises</p>
        {top.length === 0 ? (
          <p className="text-sm text-gray-500">No lifts logged yet.</p>
        ) : (
          <div className="space-y-3">
            {top.map(([name, count]) => (
              <div key={name}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="font-medium">{name}</span>
                  <span className="tabular text-gray-400">{count}×</span>
                </div>
                <div className="h-1.5 rounded-full bg-gray-800">
                  <div className="h-1.5 rounded-full bg-strength-500" style={{ width: `${(count / top[0][1]) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </main>
  );
}
