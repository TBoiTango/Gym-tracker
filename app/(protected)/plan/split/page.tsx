// Strength split — the AI-generated lifting days (reached from the Plan tab).
// Phase 1A: the existing strength split, read from workout_plans.
// The multi-discipline calendar (swim / bike / run / strength) arrives in Phase 1B.
import Link from "next/link";
import { redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import Card from "@/components/ui/Card";
import type { PlanData } from "@/types";
import BackLink from "@/components/shell/BackLink";

export default async function StrengthSplitPage() {
  const supabase = createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: plan } = await supabase
    .from("workout_plans")
    .select("split_type, plan_data, created_at")
    .eq("user_id", user.id)
    .eq("is_active", true)
    .maybeSingle();

  const days = (plan?.plan_data as PlanData | undefined)?.days ?? [];

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
      <div>
        <BackLink fallback={"/plan"} className="text-sm text-gray-400 hover:text-white" />
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Strength Split</h1>
        <p className="mt-0.5 text-sm text-gray-400">Your AI-generated lifting days</p>
      </div>

      <Card className="border-strength-500/30">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-strength-400">Strength Split</p>
            {plan ? (
              <p className="mt-1 text-sm text-gray-400">
                {days.length} day{days.length === 1 ? "" : "s"} · since{" "}
                {new Date(plan.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}
              </p>
            ) : (
              <p className="mt-1 text-sm text-gray-400">No strength plan yet.</p>
            )}
          </div>
          <Link
            href={plan ? "/setup/plan?regenerate=true" : "/setup/plan"}
            className="shrink-0 rounded-lg border border-gray-700 px-3 py-2 text-xs font-semibold text-gray-300 hover:border-gray-500"
          >
            {plan ? "Change Split" : "Create Plan"}
          </Link>
        </div>

        <ol className="space-y-4">
          {days.map((day, i) => (
            <li key={i} className="rounded-xl border border-gray-800 bg-gray-950/40 p-4">
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-semibold">{day.day_name}</p>
                <span className="text-xs text-gray-500">Day {i + 1}</span>
              </div>
              <p className="text-xs text-gray-500">{day.muscle_focus}</p>
              <ul className="mt-3 divide-y divide-gray-800">
                {day.exercises.map((ex, j) => (
                  <li key={j} className="flex items-center justify-between py-1.5 text-sm">
                    <span className="text-gray-200">{ex.name}</span>
                    <span className="tabular text-gray-500">
                      {ex.sets} × {ex.rep_range}
                    </span>
                  </li>
                ))}
              </ul>
              <Link
                href={`/workout?day=${encodeURIComponent(day.day_name)}`}
                className="mt-3 block rounded-lg bg-accent-500 py-2.5 text-center text-sm font-semibold text-on-color hover:bg-accent-600"
              >
                Start {day.day_name}
              </Link>
            </li>
          ))}
        </ol>
      </Card>

      <p className="px-1 text-xs text-gray-500">
        Swim, bike and run planning with a full calendar is the next update.
      </p>
    </main>
  );
}
