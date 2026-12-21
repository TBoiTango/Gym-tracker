// Plan Settings → Change Level: compare the rest of the plan at another level,
// then confirm. Nothing changes until the button at the bottom is tapped.
import Link from "next/link";
import { redirect } from "next/navigation";
import { getActivePlan, getContext } from "@/lib/plan/server";
import { formatDay } from "@/lib/plan/dates";
import { parseLeveled } from "@/lib/plan/level";
import { countHandEdited, loadLevelChange } from "@/lib/plan/level-server";
import { LEVEL_BLURB, LEVEL_LABEL, LEVELS, type Level } from "@/lib/templates/catalog";
import { HYBRID_WHO } from "@/lib/templates/catalog/just-hybrid";
import { changePlanLevel } from "./actions";
import BackLink from "@/components/shell/BackLink";
import SubmitButton from "@/components/shell/SubmitButton";
import WeekPreview from "@/components/plan/WeekPreview";

export default async function ChangeLevelPage({ searchParams }: { searchParams: { to?: string; error?: string } }) {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  const plan = await getActivePlan(ctx.supabase, ctx.user.id);
  const parsed = parseLeveled(plan?.template_key);
  if (!plan || !parsed) redirect("/plan/settings");

  const others = LEVELS.filter((l) => l !== parsed.level);
  const nextUp = LEVELS[Math.min(LEVELS.indexOf(parsed.level) + 1, LEVELS.length - 1)];
  const to: Level = others.find((l) => l === searchParams.to) ?? (nextUp !== parsed.level ? nextUp : "intermediate");
  const up = LEVELS.indexOf(to) > LEVELS.indexOf(parsed.level);
  const res = await loadLevelChange(ctx.supabase, plan, parsed, to, ctx.today, ctx.units);
  const edited = "error" in res ? 0 : await countHandEdited(ctx.supabase, res.change.removeIds);
  const who = parsed.kind === "hybrid" ? HYBRID_WHO[to] : parsed.plan.who[to];
  const day = (d: string) => formatDay(d, { weekday: "long", month: "short", day: "numeric" });

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
      <div>
        <BackLink fallback={"/plan/settings"} className="text-sm text-gray-400 hover:text-white" />
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Change Level</h1>
        <p className="mt-0.5 text-sm text-gray-400">{plan.name} is at {LEVEL_LABEL[parsed.level]}. Pick a level to compare.</p>
      </div>

      <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="New level">
        {others.map((l) => (
          <Link key={l} href={`/plan/level?to=${l}`} replace scroll={false} role="tab" aria-selected={l === to}
            className={`grid place-items-center rounded-xl border px-3 py-2 text-center text-sm font-semibold ${l === to ? "border-accent-500 bg-accent-500/10 text-white" : "border-gray-700 text-gray-400 hover:border-gray-500"}`}>
            {LEVEL_LABEL[l]}
          </Link>
        ))}
      </div>

      {searchParams.error && (
        <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">{searchParams.error}</p>
      )}

      {"error" in res ? (
        <p className="rounded-2xl border border-gray-800 bg-gray-900 p-4 text-sm text-gray-300">{res.error}</p>
      ) : (
        <>
          <section className="space-y-3 rounded-2xl border border-gray-800 bg-gray-900 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">{LEVEL_BLURB[to]}</p>
            <p className="text-sm text-gray-300">{who}</p>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] text-gray-500">
                  <th className="pb-1 font-normal"><span className="sr-only">Week</span></th>
                  <th className="pb-1 font-normal">{LEVEL_LABEL[parsed.level]}</th>
                  <th className="pb-1 font-normal">{LEVEL_LABEL[to]}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800 border-t border-gray-800">
                {res.change.compare.map((c) => (
                  <tr key={c.label}>
                    <th scope="row" className="py-2 pr-2 text-left text-xs font-medium text-gray-400">{c.label}</th>
                    {[c.before, c.after].map((x, i) => (
                      <td key={i} className={`py-2 pr-2 ${i ? "font-semibold" : "text-gray-400"}`}>
                        {x.hours} h<span className="block text-xs font-normal text-gray-500">{x.sessions} sessions</span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {up && res.change.jump >= 0.25 && (
              <p className="rounded-xl border border-orange-500/40 bg-orange-500/10 px-3 py-2 text-sm text-orange-300">
                Your weeks get about {Math.round(res.change.jump * 100)}% bigger straight away. Move up only if your current weeks feel
                comfortable, and shorten sessions in the first week or two if you need to.
              </p>
            )}
          </section>

          <section className="space-y-2 rounded-2xl border border-gray-800 bg-gray-900 p-4 text-sm text-gray-300">
            <h2 className="font-semibold">What Changes</h2>
            <ul className="list-disc space-y-1 pl-5 text-gray-400">
              <li>New workouts start {day(res.change.from)} (week {res.change.firstWeek}). Anything before that stays as it is.</li>
              <li>Finished workouts, {plan.race_date ? "your race date, " : ""}blocks and workouts you added yourself are kept.</li>
              {edited === null
                ? <li>Workouts you edited or moved from that date on go back to the plan&apos;s version.</li>
                : edited > 0 && <li className="text-orange-300">{edited} {edited === 1 ? "workout" : "workouts"} you edited or moved will be replaced by the plan&apos;s version.</li>}
            </ul>
          </section>

          <WeekPreview title={`First New Week (Week ${res.change.firstWeek})`} week={res.change.preview.first} units={ctx.units} open />
          <WeekPreview title={`Biggest Week (Week ${res.change.preview.biggest.week})`} week={res.change.preview.biggest} units={ctx.units} />

          <form action={changePlanLevel.bind(null, plan.id, to)}>
            <SubmitButton pending="Changing…" className="w-full rounded-xl bg-accent-500 py-3 font-semibold text-on-color hover:bg-accent-600 disabled:opacity-60">
              Change to {LEVEL_LABEL[to]}
            </SubmitButton>
          </form>
        </>
      )}
    </main>
  );
}
