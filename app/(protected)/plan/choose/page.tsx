// Plan → Choose a plan: the preloaded race plans, grouped by sport.
import Link from "next/link";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/plan/server";
import { CATALOG, summary } from "@/lib/templates/catalog";
import { isValidISODate } from "@/lib/plan/dates";
import BackLink from "@/components/shell/BackLink";
import PageTour from "@/components/shell/PageTour";

const GROUPS = ["Triathlon", "Running", "Cycling", "Hybrid"] as const;
type Group = (typeof GROUPS)[number];

/**
 * ?group=Running shows one group first (from onboarding);
 * ?race_date=YYYY-MM-DD is carried into the plan you pick.
 */
export default async function ChoosePlanPage({ searchParams }: { searchParams: { group?: string; race_date?: string } }) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const focus = GROUPS.find((g) => g === searchParams.group);
  const groups: Group[] = focus ? [focus, ...GROUPS.filter((g) => g !== focus)] : [...GROUPS];
  const race = isValidISODate(searchParams.race_date ?? "") ? searchParams.race_date! : null;
  const q = race ? `?race_date=${race}` : "";

  return (
    <main className="mx-auto max-w-lg space-y-6 px-4 py-6">
      <div>
        <BackLink fallback={"/plan"} className="text-sm text-gray-400 hover:text-white" />
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Choose a Training Plan</h1>
        <p className="mt-1 text-sm text-gray-400">
          Each plan comes in three levels (Foundation, Intermediate and Advanced) and counts back from your race date. No event? Just Hybrid keeps going with no end date.
          Everything is editable once it&apos;s on your calendar.
        </p>
      </div>

      {groups.map((g, gi) => (
        <section key={g} className="space-y-2" data-tour={gi === 0 ? "first-group" : undefined}>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-500">{g}</h2>
          {g === "Hybrid" && (
            <Link href="/plan/choose/hybrid" data-tour="just-hybrid"
              className="block rounded-2xl border border-gray-800 bg-gray-900 p-4 hover:border-gray-600">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-semibold">Just Hybrid</span>
                <span className="shrink-0 text-xs text-gray-500">No end date</span>
              </div>
              <p className="mt-0.5 text-sm text-gray-400">HYROX, CrossFit or Run & Circuit training with no race or event</p>
              <p className="mt-1 text-xs text-gray-500">4-week cycles with a lighter week and regular benchmarks</p>
            </Link>
          )}
          {CATALOG.filter((p) => p.group === g).map((p) => {
            const b = summary(p, "beginner");
            const a = summary(p, "advanced");
            return (
              <Link key={p.key} href={`/plan/choose/${p.key}${q}`}
                className="block rounded-2xl border border-gray-800 bg-gray-900 p-4 hover:border-gray-600">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold">{p.name}</span>
                  <span className="shrink-0 text-xs text-gray-500">{p.weeks} weeks</span>
                </div>
                <p className="mt-0.5 text-sm text-gray-400">{p.distance}</p>
                <p className="mt-1 text-xs text-gray-500">
                  Biggest week about {b.hoursPeak} h (Foundation) to {a.hoursPeak} h (Advanced)
                </p>
              </Link>
            );
          })}
        </section>
      ))}

      <PageTour id="plan-choose" steps={[
        { title: "Choose a Training Plan", body: "Plans are grouped by sport. Pick one to see its levels, weekly hours and sample weeks. Nothing is added to your calendar until you confirm on the next screen." },
        { target: "first-group", title: focus ? "Your Sport First" : "Plans by Sport", body: "Each card shows the race distance, how many weeks the plan runs and the biggest training week. Tap a plan to set it up." },
        { target: "just-hybrid", title: "No Event? Just Hybrid", body: "HYROX, CrossFit or Run & Circuit training that keeps going in 4-week cycles with no end date. New weeks are added as you go." },
      ]} />

      <p className="text-xs text-gray-500">
        These are general plans, not medical advice or a substitute for a coach. Check with a doctor before starting
        a new training programme, and adjust the plan to how your body responds.
      </p>
    </main>
  );
}
