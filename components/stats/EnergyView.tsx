// Daily calorie estimate (TDEE): what you burn in a day from your body details,
// movement and workouts, and a daily target to reach a goal weight.
// Asks for any missing details before showing a number.
import type { getContext } from "@/lib/plan/server";
import { addDays, daysBetween, formatDay, todayIn, type ISODate } from "@/lib/plan/dates";
import { kgToLb } from "@/lib/units";
import { bmr, calorieTarget, estimateTdee, round10, TDEE_WINDOW_DAYS, type EnergyWorkout, type Sex } from "@/lib/stats/tdee";
import BackLink from "@/components/shell/BackLink";
import PageTour from "@/components/shell/PageTour";
import SubmitButton from "@/components/shell/SubmitButton";
import { saveEnergyDetails } from "@/app/(protected)/stats/energy/actions";

type Ctx = NonNullable<Awaited<ReturnType<typeof getContext>>>;

const ERRORS: Record<string, string> = {
  height: "Enter your height.",
  age: "Enter the year you were born.",
  sex: "Choose one so the formula can be used.",
  weight: "Enter your current weight.",
  goal: "That goal weight doesn't look right.",
  save: "Couldn't save. Try again.",
};

export default async function EnergyView({ ctx, searchParams }: { ctx: Ctx; searchParams: { saved?: string; error?: string } }) {
  const { supabase, user, today, tz, units } = ctx;
  const imperial = units === "imperial";
  const from = addDays(today, -(TDEE_WINDOW_DAYS + 1));

  const [{ data: prof }, { data: lastWeight }, { data: active }, { data: stepRows }, { data: acts }] = await Promise.all([
    supabase.from("profiles").select("height_cm, birth_year, sex, weight_goal_kg, weight_pace_kg").eq("user_id", user.id).maybeSingle(),
    supabase.from("health_daily").select("day, value").eq("user_id", user.id).eq("metric", "weight_kg").order("day", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("health_daily").select("day, value").eq("user_id", user.id).eq("metric", "active_kcal").gte("day", from).lte("day", today),
    supabase.from("daily_steps").select("day, steps").eq("user_id", user.id).gte("day", from).lte("day", today),
    supabase.from("activities").select("type, started_at, duration_s, energy_kcal").eq("user_id", user.id).gte("started_at", `${addDays(from, -1)}T00:00:00Z`).limit(2000),
  ]);

  const cm = prof?.height_cm != null ? Number(prof.height_cm) : null;
  const birthYear = (prof?.birth_year as number | null) ?? null;
  const sex = (prof?.sex as Sex | null) ?? null;
  const kg = lastWeight ? Number(lastWeight.value) : null;
  const weightDay = (lastWeight?.day as ISODate | undefined) ?? null;
  const weightAge = weightDay ? daysBetween(weightDay, today) : null;
  const weightStale = weightAge == null || weightAge > 30;
  const goalKg = prof?.weight_goal_kg != null ? Number(prof.weight_goal_kg) : null;
  const paceKg = prof?.weight_pace_kg != null ? Number(prof.weight_pace_kg) : imperial ? 0.45359237 : 0.5;
  const ready = cm != null && birthYear != null && sex != null && kg != null && !weightStale;

  const W = imperial ? "lb" : "kg";
  const showW = (k: number) => (imperial ? kgToLb(k) : k).toFixed(imperial ? 0 : 1);
  const kcal = (n: number) => round10(n).toLocaleString("en-US");
  const day = (d: ISODate) => formatDay(d, { month: "short", day: "numeric" });
  const input = "w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2.5 text-sm text-white focus:border-accent-500 focus:outline-none";
  const paces = imperial ? [0.5, 1, 1.5] : [0.25, 0.5, 0.75];
  const paceShown = imperial ? Math.round(kgToLb(paceKg) * 2) / 2 : Math.round(paceKg * 4) / 4;

  const form = (
    <form action={saveEnergyDetails} className="space-y-3">
      <div>
        <p className="mb-1 text-xs font-semibold text-gray-400">Height</p>
        {imperial ? (
          <div className="flex gap-2">
            <input name="height_ft" inputMode="numeric" placeholder="ft" aria-label="Height, feet" className={input}
              defaultValue={cm != null ? Math.floor(cm / 2.54 / 12) : ""} />
            <input name="height_in" inputMode="decimal" placeholder="in" aria-label="Height, inches" className={input}
              defaultValue={cm != null ? Math.round(cm / 2.54 - Math.floor(cm / 2.54 / 12) * 12) : ""} />
          </div>
        ) : (
          <input name="height_cm" inputMode="decimal" placeholder="cm" aria-label="Height in cm" className={input} defaultValue={cm ?? ""} />
        )}
      </div>
      <label className="block">
        <span className="mb-1 block text-xs font-semibold text-gray-400">Year Born</span>
        <input name="birth_year" inputMode="numeric" placeholder="e.g. 1995" className={input} defaultValue={birthYear ?? ""} />
      </label>
      <fieldset>
        <legend className="mb-1 text-xs font-semibold text-gray-400">Sex (Used in the Resting Burn Formula)</legend>
        <div className="flex gap-2">
          {(["male", "female"] as const).map((s) => (
            <label key={s} className="flex flex-1 items-center gap-2 rounded-xl border border-gray-700 px-3 py-2.5 text-sm has-[:checked]:border-accent-500">
              <input type="radio" name="sex" value={s} defaultChecked={sex === s} className="accent-accent-500" />
              {s === "male" ? "Male" : "Female"}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block">
        <span className="mb-1 block text-xs font-semibold text-gray-400">
          {weightStale ? `Current Weight (${W})` : `Update Weight (${W}, Optional)`}
        </span>
        <input name="weight" inputMode="decimal" placeholder={kg != null && !weightStale ? showW(kg) : W} className={input} />
        {weightStale && <input type="hidden" name="weight_required" value="1" />}
        <span className="mt-1 block text-[11px] text-gray-500">
          {weightStale && kg != null && weightDay ? `Your last weight is from ${day(weightDay)}, so it may be out of date. ` : ""}
          Saved to your private weight log on Health.
        </span>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-gray-400">Goal Weight (Optional)</span>
          <input name="goal" inputMode="decimal" placeholder={W} className={input} defaultValue={goalKg != null ? showW(goalKg) : ""} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-gray-400">Pace</span>
          <select name="pace" className={input} defaultValue={String(paces.includes(paceShown) ? paceShown : paces[1])}>
            {paces.map((p) => <option key={p} value={p}>{p} {W} a week</option>)}
          </select>
        </label>
      </div>
      <SubmitButton pending="Saving…" className="w-full rounded-xl bg-accent-500 py-3 font-semibold text-on-color hover:bg-accent-400 disabled:opacity-60">
        {ready ? "Save" : "Show My Estimate"}
      </SubmitButton>
    </form>
  );

  let body: JSX.Element;
  if (!ready) {
    body = (
      <section className="space-y-3 rounded-2xl border border-gray-800 bg-gray-900 p-4" data-tour="details">
        <h2 className="text-sm font-semibold">A Few Details First</h2>
        <p className="text-xs text-gray-400">
          To estimate the calories you burn we need your height, year born, sex and current weight. They stay private and are never shared with groups.
        </p>
        {form}
      </section>
    );
  } else {
    const age = Number(today.slice(0, 4)) - birthYear!;
    const base = bmr({ kg: kg!, cm: cm!, age, sex: sex! });
    const workouts: EnergyWorkout[] = (acts ?? []).map((a) => ({
      day: todayIn(tz, new Date(a.started_at)), type: a.type, seconds: a.duration_s ?? 0, kcal: a.energy_kcal ?? null,
    }));
    const e = estimateTdee({
      kg: kg!, base, today,
      activeKcal: new Map((active ?? []).map((r) => [r.day as ISODate, Number(r.value)])),
      steps: new Map((stepRows ?? []).map((r) => [r.day as ISODate, Number(r.steps)])),
      workouts,
    });
    const t = calorieTarget({ tdee: e.tdee, base, sex: sex!, kg: kg!, goalKg, paceKg });
    const workoutCount = workouts.filter((w) => w.day >= addDays(today, -TDEE_WINDOW_DAYS) && w.day < today).length;
    const rows: [string, number, string][] = e.method === "active_energy"
      ? [["Resting Burn", e.base, "Your body at rest"], ["Movement and Workouts", e.movement, "Active energy from your phone or watch"], ["Digestion", e.digestion, "About 10% of the total"]]
      : [["Resting Burn", e.base, "Your body at rest"], ["Daily Movement", e.movement, e.stepsMissing ? "Light activity assumed: no step counts yet" : "From your steps"], ["Workouts", e.workouts, `${workoutCount} workout${workoutCount === 1 ? "" : "s"}, averaged per day`], ["Digestion", e.digestion, "About 10% of the total"]];
    const pace = `${paceShown} ${W} a week`;

    body = (
      <>
        <section className="rounded-2xl border border-gray-800 bg-gray-900 p-4" data-tour="tdee">
          <p className="text-xs font-semibold text-gray-400">Calories You Burn a Day</p>
          <p className="tabular mt-1 text-4xl font-bold">≈ {kcal(e.tdee)} <span className="text-base font-semibold text-gray-400">kcal</span></p>
          <ul className="mt-3 divide-y divide-gray-800">
            {rows.map(([label, v, note]) => (
              <li key={label} className="flex items-center justify-between py-2">
                <span><span className="block text-sm">{label}</span><span className="block text-[11px] text-gray-500">{note}</span></span>
                <span className="tabular text-sm font-semibold">{kcal(v)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-gray-500">
            {e.method === "active_energy"
              ? `Average of the last ${TDEE_WINDOW_DAYS} days, using active energy from Apple Health on ${e.days} of them.`
              : `Average of the last ${TDEE_WINDOW_DAYS} days, estimated from your ${e.stepsMissing ? "" : "steps and "}workouts. Connect Apple Health on the iPhone app for measured active energy.`}
            {" "}Uses your weight from {day(weightDay!)}: {showW(kg!)} {W}.
          </p>
        </section>

        <section className="space-y-2 rounded-2xl border border-gray-800 bg-gray-900 p-4" data-tour="target">
          <p className="text-xs font-semibold text-gray-400">Daily Target</p>
          {goalKg == null ? (
            <p className="text-sm text-gray-300">Eat about <b>{kcal(e.tdee)} kcal</b> a day to stay at your weight. Add a goal weight below for a target to gain or lose.</p>
          ) : t.direction === "maintain" ? (
            <p className="text-sm text-gray-300">You&apos;re at your goal of {showW(goalKg)} {W}. Eat about <b>{kcal(t.target)} kcal</b> a day to stay there.</p>
          ) : (
            <>
              <p className="tabular text-3xl font-bold">{kcal(t.target)} <span className="text-base font-semibold text-gray-400">kcal a day</span></p>
              <p className="text-sm text-gray-300">
                To {t.direction} weight to {showW(goalKg)} {W} at {pace}: {kcal(Math.abs(t.dailyChange))} {t.dailyChange < 0 ? "below" : "above"} what you burn.
                {t.weeks != null && <> About {Math.ceil(t.weeks)} week{Math.ceil(t.weeks) === 1 ? "" : "s"}, around {formatDay(addDays(today, Math.ceil(t.weeks) * 7), { month: "short", day: "numeric", year: "numeric" })}.</>}
              </p>
              {t.capped && <p className="text-xs text-amber-300">Slowed to {showW(t.paceKg)} {W} a week, the most we suggest.</p>}
              {t.floored && <p className="text-xs text-amber-300">Raised to {kcal(t.target)} kcal: going lower than this isn&apos;t recommended, so it will take longer.</p>}
            </>
          )}
        </section>

        <details className="rounded-2xl border border-gray-800 bg-gray-900 p-4">
          <summary className="cursor-pointer text-sm font-semibold">Edit Details</summary>
          <div className="mt-3">{form}</div>
        </details>

        <p className="text-[11px] text-gray-500">
          An estimate, usually within about 10%. Check it against how your weight actually changes over a few weeks and adjust. Not medical advice.
          Your details stay private and are never shared with groups.
        </p>
      </>
    );
  }

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6 md:max-w-3xl">
      <div>
        <BackLink fallback="/stats" className="text-xs font-semibold text-gray-500 hover:text-gray-300" />
        <h1 className="mt-1 text-2xl font-bold">Daily Calories</h1>
        <p className="mt-0.5 text-sm text-gray-400">How much you burn in a day, from your movement and workouts, and what to eat to reach a goal weight.</p>
      </div>
      {searchParams.saved && <p className="rounded-xl border border-green-700/40 bg-green-900/20 px-4 py-2 text-sm text-green-300">Saved.</p>}
      {searchParams.error && ERRORS[searchParams.error] && (
        <p className="rounded-xl border border-red-700/40 bg-red-900/20 px-4 py-2 text-sm text-red-300">{ERRORS[searchParams.error]}</p>
      )}
      {body}
      <PageTour id="energy" steps={[
        { target: "details", title: "A Few Details", body: "Your height, age, sex and weight set your resting burn. They stay private." },
        { target: "tdee", title: "Calories You Burn", body: "Your resting burn plus the movement and workouts from the last 4 weeks." },
        { target: "target", title: "Daily Target", body: "Add a goal weight and a pace to get a daily calorie target." },
      ]} />
    </main>
  );
}
