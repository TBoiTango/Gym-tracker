// On a workout's page: how you went into it — the night's sleep and that
// day's resting heart rate and HRV, each against your normal for the 30 days
// before. Shown only when Apple Health has something for that day.
import Link from "next/link";
import { display, METRIC_INFO, type MetricKey } from "@/lib/health/metrics";
import { addDays, type ISODate } from "@/lib/plan/dates";
import type { createServerClient } from "@/lib/supabase/server";

const KEYS: MetricKey[] = ["sleep_min", "resting_hr", "hrv"];

export default async function WorkoutContext({
  supabase, userId, day,
}: { supabase: ReturnType<typeof createServerClient>; userId: string; day: ISODate }) {
  const { data } = await supabase.from("health_daily").select("day, metric, value")
    .eq("user_id", userId).in("metric", KEYS).gte("day", addDays(day, -30)).lte("day", day);
  const rows = (data ?? []).map((r) => ({ day: r.day as string, metric: r.metric as MetricKey, value: Number(r.value) }));
  const items = KEYS.map((k) => {
    const on = rows.find((r) => r.metric === k && r.day === day);
    const before = rows.filter((r) => r.metric === k && r.day < day).map((r) => r.value);
    const normal = before.length >= 5 ? before.reduce((t, x) => t + x, 0) / before.length : null;
    return { k, on: on?.value ?? null, normal };
  });
  if (items.every((i) => i.on == null)) return null;

  return (
    <section className="rounded-2xl border border-gray-800 bg-gray-900 p-4">
      <div className="mb-2 flex items-baseline justify-between">
        <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Going into this workout</p>
        <Link href="/health" className="text-xs text-accent-400 hover:text-accent-300">Health →</Link>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {items.map(({ k, on, normal }) => {
          const v = on != null ? display(k, on) : null;
          const n = normal != null ? display(k, normal) : null;
          return (
            <div key={k}>
              <p className="text-[11px] text-gray-500">{k === "sleep_min" ? "Sleep the night before" : METRIC_INFO[k].label}</p>
              <p className="text-base font-semibold tabular-nums">
                {v ? <>{v.value}<span className="ml-0.5 text-xs font-medium text-gray-400">{v.unit}</span></> : <span className="text-sm text-gray-600">n/a</span>}
              </p>
              {n && <p className="text-[11px] text-gray-500">normal {n.value}{n.unit ? ` ${n.unit}` : ""}</p>}
            </div>
          );
        })}
      </div>
    </section>
  );
}
