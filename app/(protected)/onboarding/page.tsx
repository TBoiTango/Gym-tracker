// New-athlete onboarding: a few short steps, then into the app.
"use client";

import { useEffect, useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { completeOnboarding, type OnboardingInput } from "./actions";

type Sport = "swim" | "bike" | "run" | "strength";
type Level = "new" | "some" | "experienced";

const SPORTS: { key: Sport; label: string; cls: string }[] = [
  { key: "swim", label: "Swim", cls: "border-swim-500/50 bg-swim-500/10" },
  { key: "bike", label: "Bike", cls: "border-bike-500/50 bg-bike-500/10" },
  { key: "run", label: "Run", cls: "border-run-500/50 bg-run-500/10" },
  { key: "strength", label: "Strength", cls: "border-strength-500/50 bg-strength-500/10" },
];
const LEVELS: { key: Level; label: string }[] = [
  { key: "new", label: "New to it" }, { key: "some", label: "Some experience" }, { key: "experienced", label: "Experienced" },
];
const DAYS = ["M", "T", "W", "T", "F", "S", "S"];
const STEPS = ["You", "Sports", "Experience", "Schedule", "Start"];

const chip = (on: boolean) =>
  `rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${on ? "border-accent-500 bg-accent-500/10 text-white" : "border-gray-800 text-gray-400 hover:border-gray-600"}`;

export default function OnboardingPage() {
  const [step, setStep] = useState(0);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [f, setF] = useState<OnboardingInput>({
    name: "", units: "imperial", timezone: null, sports: [], experience: {}, poolLength: null,
    strengthGoal: "hypertrophy", strengthPerWeek: 2, availableDays: [0, 1, 2, 3, 4, 5], sessionMinutes: 60, next: "home",
  });
  // Coming back from Settings: start from what's already saved.
  useEffect(() => {
    (async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data: p } = await supabase.from("profiles")
        .select("name, unit_system, sports, experience_by_sport, pool_length, goal, strength_per_week, available_days, workout_duration")
        .eq("user_id", user.id).maybeSingle();
      if (!p) return;
      setF((cur) => ({
        ...cur,
        name: p.name ?? cur.name,
        units: p.unit_system === "metric" ? "metric" : "imperial",
        sports: (p.sports as OnboardingInput["sports"] | null) ?? cur.sports,
        experience: (p.experience_by_sport as OnboardingInput["experience"] | null) ?? cur.experience,
        poolLength: (p.pool_length as OnboardingInput["poolLength"]) ?? cur.poolLength,
        strengthGoal: (["strength", "hypertrophy", "endurance"].includes(p.goal) ? p.goal : cur.strengthGoal) as OnboardingInput["strengthGoal"],
        strengthPerWeek: p.strength_per_week ?? cur.strengthPerWeek,
        availableDays: (p.available_days as number[] | null) ?? cur.availableDays,
        sessionMinutes: [30, 45, 60, 90].includes(p.workout_duration) ? p.workout_duration : cur.sessionMinutes,
      }));
    })();
  }, []);
  const set = <K extends keyof OnboardingInput>(k: K, v: OnboardingInput[K]) => setF((p) => ({ ...p, [k]: v }));
  const toggleSport = (s: Sport) => set("sports", f.sports.includes(s) ? f.sports.filter((x) => x !== s) : [...f.sports, s]);
  const toggleDay = (d: number) => set("availableDays", f.availableDays.includes(d) ? f.availableDays.filter((x) => x !== d) : [...f.availableDays, d]);

  const canNext = step === 0 ? f.name.trim().length > 0 : step === 1 ? f.sports.length > 0 : true;
  const endurance = f.sports.some((s) => s !== "strength");

  function finish(next: OnboardingInput["next"]) {
    setError("");
    let timezone: string | null = null;
    try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch {}
    start(async () => {
      const res = await completeOnboarding({ ...f, timezone, next });
      if (res?.error) setError(res.error);
    });
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col px-5 py-8">
      {/* Progress */}
      <div className="flex gap-1.5" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
        {STEPS.map((s, i) => <span key={s} className={`h-1 flex-1 rounded-full ${i <= step ? "bg-accent-500" : "bg-gray-800"}`} />)}
      </div>

      <div className="flex-1 space-y-6 py-8">
        {step === 0 && (
          <>
            <div>
              <h1 className="text-3xl font-semibold tracking-tight">Welcome to Workout Buddy</h1>
              <p className="mt-2 text-gray-400">A few quick questions so the app fits how you train. You can change any of it later in Settings.</p>
            </div>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-gray-300">What should we call you?</span>
              <input autoFocus value={f.name} onChange={(e) => set("name", e.target.value)} maxLength={60}
                className="w-full rounded-xl border border-gray-700 bg-gray-950 px-4 py-3 text-white" placeholder="First name" />
            </label>
            <div>
              <p className="mb-1.5 text-sm font-medium text-gray-300">Units</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => set("units", "imperial")} className={chip(f.units === "imperial")}>Miles · yards · lb</button>
                <button type="button" onClick={() => set("units", "metric")} className={chip(f.units === "metric")}>Km · metres · kg</button>
              </div>
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">What do you train?</h1>
              <p className="mt-1 text-gray-400">Pick everything that applies.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {SPORTS.map((s) => {
                const on = f.sports.includes(s.key);
                return (
                  <button key={s.key} type="button" onClick={() => toggleSport(s.key)} aria-pressed={on}
                    className={`rounded-2xl border px-4 py-6 text-left text-lg font-semibold transition-colors ${on ? s.cls + " text-white" : "border-gray-800 text-gray-400 hover:border-gray-600"}`}>
                    {s.label}{on && <span className="float-right">✓</span>}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h1 className="text-2xl font-semibold tracking-tight">How experienced are you?</h1>
            {f.sports.map((s) => (
              <div key={s}>
                <p className="mb-1.5 text-sm font-medium capitalize text-gray-300">{s}</p>
                <div className="grid grid-cols-3 gap-2">
                  {LEVELS.map((l) => (
                    <button key={l.key} type="button" onClick={() => set("experience", { ...f.experience, [s]: l.key })}
                      className={chip((f.experience[s] ?? "some") === l.key)}>{l.label}</button>
                  ))}
                </div>
              </div>
            ))}
            {f.sports.includes("swim") && (
              <div>
                <p className="mb-1.5 text-sm font-medium text-gray-300">Your usual pool</p>
                <div className="grid grid-cols-3 gap-2">
                  {(["25y", "25m", "50m"] as const).map((p) => (
                    <button key={p} type="button" onClick={() => set("poolLength", p)} className={chip(f.poolLength === p)}>
                      {p === "25y" ? "25 yd" : p === "25m" ? "25 m" : "50 m"}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {f.sports.includes("strength") && (
              <div>
                <p className="mb-1.5 text-sm font-medium text-gray-300">Main strength goal</p>
                <div className="grid grid-cols-3 gap-2">
                  {(["strength", "hypertrophy", "endurance"] as const).map((g) => (
                    <button key={g} type="button" onClick={() => set("strengthGoal", g)} className={chip(f.strengthGoal === g)}>
                      {g === "strength" ? "Stronger" : g === "hypertrophy" ? "Build muscle" : "Endurance"}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {step === 3 && (
          <>
            <h1 className="text-2xl font-semibold tracking-tight">When can you train?</h1>
            <div>
              <p className="mb-1.5 text-sm font-medium text-gray-300">Days you&apos;re usually free</p>
              <div className="grid grid-cols-7 gap-1.5">
                {DAYS.map((d, i) => (
                  <button key={i} type="button" onClick={() => toggleDay(i)} aria-pressed={f.availableDays.includes(i)}
                    className={`aspect-square rounded-full border text-sm font-semibold ${f.availableDays.includes(i) ? "border-accent-500 bg-accent-500 text-on-color" : "border-gray-800 text-gray-400"}`}>{d}</button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-sm font-medium text-gray-300">Typical session length</p>
              <div className="grid grid-cols-4 gap-2">
                {[30, 45, 60, 90].map((m) => <button key={m} type="button" onClick={() => set("sessionMinutes", m)} className={chip(f.sessionMinutes === m)}>{m} min</button>)}
              </div>
            </div>
            {f.sports.includes("strength") && (
              <div>
                <p className="mb-1.5 text-sm font-medium text-gray-300">Strength sessions per week</p>
                <div className="grid grid-cols-6 gap-2">
                  {[0, 1, 2, 3, 4, 5].map((n) => <button key={n} type="button" onClick={() => set("strengthPerWeek", n)} className={chip(f.strengthPerWeek === n)}>{n}</button>)}
                </div>
              </div>
            )}
          </>
        )}

        {step === 4 && (
          <>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">How do you want to start?</h1>
              <p className="mt-1 text-gray-400">You can always add a plan later from the Plan tab.</p>
            </div>
            <div className="space-y-3">
              {endurance && (
                <button type="button" disabled={pending} onClick={() => finish("plan")}
                  className="w-full rounded-2xl border border-gray-800 bg-gray-900 p-4 text-left hover:border-gray-600 disabled:opacity-50">
                  <span className="block font-semibold">Follow a race plan</span>
                  <span className="block text-sm text-gray-400">Pick a training plan and see each day&apos;s workouts on a calendar.</span>
                </button>
              )}
              {f.sports.includes("strength") && (
                <button type="button" disabled={pending} onClick={() => finish("gym")}
                  className="w-full rounded-2xl border border-gray-800 bg-gray-900 p-4 text-left hover:border-gray-600 disabled:opacity-50">
                  <span className="block font-semibold">Set up my gym</span>
                  <span className="block text-sm text-gray-400">Tell the AI what equipment you have so it can build strength workouts.</span>
                </button>
              )}
              <button type="button" disabled={pending} onClick={() => finish("home")}
                className="w-full rounded-2xl border border-gray-800 bg-gray-900 p-4 text-left hover:border-gray-600 disabled:opacity-50">
                <span className="block font-semibold">Just log and track</span>
                <span className="block text-sm text-gray-400">Go straight to Home and log workouts as you do them.</span>
              </button>
            </div>
          </>
        )}

        {error && <p className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-400">{error}</p>}
      </div>

      <div className="flex gap-3">
        {step > 0 && (
          <button type="button" onClick={() => setStep(step - 1)} className="rounded-xl border border-gray-700 px-5 py-3 font-semibold text-gray-300">Back</button>
        )}
        {step < STEPS.length - 1 && (
          <button type="button" disabled={!canNext} onClick={() => setStep(step + 1)}
            className="flex-1 rounded-xl bg-accent-500 py-3 font-semibold text-on-color hover:bg-accent-600 disabled:opacity-40">Continue</button>
        )}
        {pending && <p className="flex-1 py-3 text-center text-sm text-gray-400">Saving…</p>}
      </div>
    </main>
  );
}
