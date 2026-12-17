// Plan → Choose a plan: the preloaded race plans, grouped by sport.
import Link from "next/link";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/plan/server";
import { CATALOG, summary } from "@/lib/templates/catalog";
import BackLink from "@/components/shell/BackLink";

const GROUPS = ["Triathlon", "Running", "Hybrid"] as const;

export default async function ChoosePlanPage() {
  const ctx = await getContext();
  if (!ctx) redirect("/login");

  return (
    <main className="mx-auto max-w-lg space-y-6 px-4 py-6">
      <div>
        <BackLink fallback={"/plan"} className="text-sm text-gray-400 hover:text-white" />
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Choose a Training Plan</h1>
        <p className="mt-1 text-sm text-gray-400">
          Each plan comes in a beginner and an intermediate version and counts back from your race date.
          Everything is editable once it&apos;s on your calendar.
        </p>
      </div>

      {GROUPS.map((g) => (
        <section key={g} className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-500">{g}</h2>
          {CATALOG.filter((p) => p.group === g).map((p) => {
            const b = summary(p, "beginner");
            const i = summary(p, "intermediate");
            return (
              <Link key={p.key} href={`/plan/choose/${p.key}`}
                className="block rounded-2xl border border-gray-800 bg-gray-900 p-4 hover:border-gray-600">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold">{p.name}</span>
                  <span className="shrink-0 text-xs text-gray-500">{p.weeks} weeks</span>
                </div>
                <p className="mt-0.5 text-sm text-gray-400">{p.distance}</p>
                <p className="mt-1 text-xs text-gray-500">
                  Peak week about {b.hoursPeak} h (beginner) to {i.hoursPeak} h (intermediate)
                </p>
              </Link>
            );
          })}
        </section>
      ))}

      <p className="text-xs text-gray-500">
        These are general plans, not medical advice or a substitute for a coach. Check with a doctor before starting
        a new training programme, and adjust the plan to how your body responds.
      </p>
    </main>
  );
}
