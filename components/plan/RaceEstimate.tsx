// Finish estimate card on the Plan tab: each leg of the race at the average
// pace logged for that sport over the last 30 days, and how that estimate has
// moved week by week.
import { addDays, formatDay, todayIn, type ISODate } from "@/lib/plan/dates";
import Sparkline from "@/components/health/Sparkline";
import { disciplineStyle } from "@/lib/disciplines";
import {
  ESTIMATE_WINDOW_DAYS, estimateFinish, estimateTrend, formatFinish, formatLegDistance, formatLegPace,
  type DatedEffort, type LegSport, type RaceLeg,
} from "@/lib/plan/race-estimate";
import type { UnitSystem } from "@/lib/preferences";
import type { createServerClient } from "@/lib/supabase/server";

type Supa = ReturnType<typeof createServerClient>;

const NOUN: Record<LegSport, [string, string]> = { swim: ["swim", "swims"], bike: ["ride", "rides"], run: ["run", "runs"] };
const LABEL: Record<LegSport, string> = { swim: "Swim", bike: "Bike", run: "Run" };

/** Swims, rides and runs (and brick legs) logged from `from` through today. */
async function loadEfforts(supabase: Supa, userId: string, from: ISODate, today: ISODate, tz: string): Promise<DatedEffort[]> {
  // A day early so a morning workout west of UTC isn't missed; the local date filter below is exact.
  const since = new Date(`${from}T00:00:00Z`);
  since.setUTCDate(since.getUTCDate() - 1);
  const { data: rows } = await supabase
    .from("activities")
    .select("id, type, started_at, duration_s, distance_m")
    .eq("user_id", userId)
    .in("type", ["swim", "bike", "run", "brick"])
    .gte("started_at", since.toISOString());
  const inRange = (rows ?? [])
    .map((a) => ({ ...a, day: todayIn(tz, new Date(a.started_at)) }))
    .filter((a) => a.day >= from && a.day <= today);

  const efforts: DatedEffort[] = inRange
    .filter((a) => a.type !== "brick")
    .map((a) => ({ day: a.day, sport: a.type, seconds: a.duration_s, metres: a.distance_m == null ? null : Number(a.distance_m) }));

  const brickDay = new Map(inRange.filter((a) => a.type === "brick").map((a) => [a.id, a.day]));
  if (brickDay.size) {
    const { data: segs } = await supabase
      .from("activity_segments").select("activity_id, type, duration_s, distance_m").in("activity_id", Array.from(brickDay.keys()));
    for (const s of segs ?? []) {
      efforts.push({ day: brickDay.get(s.activity_id)!, sport: s.type, seconds: s.duration_s, metres: s.distance_m == null ? null : Number(s.distance_m) });
    }
  }
  return efforts;
}

const TREND_WEEKS = 12;

export default async function RaceEstimate({ supabase, userId, legs, today, tz, units }: {
  supabase: Supa; userId: string; legs: RaceLeg[]; today: ISODate; tz: string; units: UnitSystem;
}) {
  // Enough history for the 30 days behind each of the last 12 weekly points.
  const windowStart = addDays(today, -(ESTIMATE_WINDOW_DAYS - 1));
  const efforts = await loadEfforts(supabase, userId, addDays(windowStart, -7 * (TREND_WEEKS - 1)), today, tz);
  const est = estimateFinish(legs, efforts.filter((e) => e.day >= windowStart));
  const trend = estimateTrend(legs, efforts, today, TREND_WEEKS);
  const first = trend[0];
  const change = trend.length >= 2 && est.total != null ? est.total - first.total : null;
  const changeMin = change == null ? 0 : Math.round(Math.abs(change) / 60);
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

      {trend.length >= 2 && (
        <div className="mt-2 border-t border-gray-800 pt-2">
          <p className="text-xs text-gray-500">
            Since {formatDay(first.day, { month: "short", day: "numeric" })}:{" "}
            {change == null || changeMin === 0 ? (
              <span className="text-gray-300">about the same</span>
            ) : change < 0 ? (
              <span className="font-semibold text-green-400">{changeMin} min faster</span>
            ) : (
              <span className="font-semibold text-amber-400">{changeMin} min slower</span>
            )}
          </p>
          {/* Plotted upside down so a faster estimate goes up. */}
          <Sparkline points={trend.map((p) => ({ day: p.day, value: -p.total }))} from={first.day} to={today} gapDays={14}
            className="mt-1 text-accent-400" label={`Finish estimate each week since ${first.day}`} />
          <p className="text-[11px] text-gray-600">Each point is the estimate from the 30 days before it. Higher is faster.</p>
        </div>
      )}

      <p className="mt-1 text-xs leading-relaxed text-gray-500">
        {est.total == null
          ? `Log a ${missing.join(", ").replace(/, ([^,]*)$/, " and $1")} with a distance to see your estimate.`
          : "If your average pace holds on race day."}
        {" "}Uses your last 30 days of workouts
        {multi ? ", brick legs included. Transitions not included." : "."}
      </p>
    </section>
  );
}
