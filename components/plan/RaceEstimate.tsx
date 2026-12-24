// Finish estimate card on the Plan tab: each leg of the race at the average
// pace logged for that sport since the plan was set up or started.
import { formatDay, todayIn, type ISODate } from "@/lib/plan/dates";
import { disciplineStyle } from "@/lib/disciplines";
import {
  estimateFinish, formatFinish, formatLegDistance, formatLegPace,
  type Effort, type LegSport, type RaceLeg,
} from "@/lib/plan/race-estimate";
import type { UnitSystem } from "@/lib/preferences";
import type { createServerClient } from "@/lib/supabase/server";

type Supa = ReturnType<typeof createServerClient>;

const NOUN: Record<LegSport, [string, string]> = { swim: ["swim", "swims"], bike: ["ride", "rides"], run: ["run", "runs"] };
const LABEL: Record<LegSport, string> = { swim: "Swim", bike: "Bike", run: "Run" };

/** Swims, rides and runs (and brick legs) logged from `from` through today. */
async function loadEfforts(supabase: Supa, userId: string, from: ISODate, today: ISODate, tz: string): Promise<Effort[]> {
  // A day early so a morning workout west of UTC isn't missed; the local date filter below is exact.
  const since = new Date(`${from}T00:00:00Z`);
  since.setUTCDate(since.getUTCDate() - 1);
  const { data: rows } = await supabase
    .from("activities")
    .select("id, type, started_at, duration_s, distance_m")
    .eq("user_id", userId)
    .in("type", ["swim", "bike", "run", "brick"])
    .gte("started_at", since.toISOString());
  const inPlan = (rows ?? []).filter((a) => {
    const day = todayIn(tz, new Date(a.started_at));
    return day >= from && day <= today;
  });

  const efforts: Effort[] = inPlan
    .filter((a) => a.type !== "brick")
    .map((a) => ({ sport: a.type, seconds: a.duration_s, metres: a.distance_m == null ? null : Number(a.distance_m) }));

  const bricks = inPlan.filter((a) => a.type === "brick").map((a) => a.id);
  if (bricks.length) {
    const { data: segs } = await supabase
      .from("activity_segments").select("type, duration_s, distance_m").in("activity_id", bricks);
    for (const s of segs ?? []) {
      efforts.push({ sport: s.type, seconds: s.duration_s, metres: s.distance_m == null ? null : Number(s.distance_m) });
    }
  }
  return efforts;
}

export default async function RaceEstimate({ supabase, userId, legs, start, today, tz, units }: {
  supabase: Supa; userId: string; legs: RaceLeg[]; start: ISODate; today: ISODate; tz: string; units: UnitSystem;
}) {
  const est = estimateFinish(legs, await loadEfforts(supabase, userId, start, today, tz));
  const multi = legs.length > 1;
  const missing = est.legs.filter((l) => l.secPerMetre == null).map((l) => NOUN[l.sport][0]);

  return (
    <section className="rounded-2xl border border-gray-800 bg-gray-900 px-4 py-3" data-tour="estimate">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Finish Estimate</p>
        {est.total != null ? (
          <p className="tabular text-2xl font-bold">{formatFinish(est.total)}</p>
        ) : (
          <p className="text-sm text-gray-500">Unavailable</p>
        )}
      </div>

      <ul className="mt-2 divide-y divide-gray-800">
        {est.legs.map((l) => (
          <li key={l.sport} className="flex items-center gap-3 py-2 text-sm">
            <span className={`w-10 shrink-0 font-semibold ${disciplineStyle(l.sport).text}`}>{LABEL[l.sport]}</span>
            <span className="min-w-0 flex-1">
              <span className="text-gray-200">{formatLegDistance(l.sport, l.metres, units)}</span>
              <span className="block text-xs text-gray-500">
                {l.secPerMetre != null
                  ? `${formatLegPace(l.sport, l.secPerMetre, units)} · ${l.count} ${NOUN[l.sport][l.count === 1 ? 0 : 1]}`
                  : `No ${NOUN[l.sport][1]} with a distance yet`}
              </span>
            </span>
            <span className="tabular shrink-0 text-right text-gray-200">{l.seconds != null ? formatFinish(l.seconds) : "—"}</span>
          </li>
        ))}
      </ul>

      <p className="mt-1 text-xs leading-relaxed text-gray-500">
        {est.total == null
          ? `Log a ${missing.join(", ").replace(/, ([^,]*)$/, " and $1")} with a distance to see your estimate.`
          : "If your average pace holds on race day."}
        {" "}Uses workouts since {formatDay(start, { month: "short", day: "numeric" })}
        {multi ? ", brick legs included. Transitions not included." : "."}
      </p>
    </section>
  );
}
