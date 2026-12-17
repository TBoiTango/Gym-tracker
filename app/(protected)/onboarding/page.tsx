// New-athlete onboarding: who you are, whether you're training for an event
// (or what you enjoy), a couple of details, and when you can train.
"use client";

import { useEffect, useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { disciplineStyle } from "@/lib/disciplines";
import { completeOnboarding, type OnboardingInput } from "./actions";
import { EVENTS, INTERESTS, sportsFor, type Interest } from "./options";

const DAYS = ["M", "T", "W", "T", "F", "S", "S"];
const STEPS = ["You", "Goal", "Details", "Schedule"];

const chip = (on: boolean) =>
  `rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${on ? "border-accent-500 bg-accent-500/10 text-white" : "border-gray-800 text-gray-400 hover:border-gray-600"}`;

export default function OnboardingPage() {
  const [step, setStep] = useState(0);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [f, setF] = useState<OnboardingInput>({
    name: "", units: "imperial", timezone: null, goal: "event", event: null, eventDate: null, interests: [],
    poolLength: null, strengthGoal: "hypertrophy", strengthPerWeek: 2, availableDays: [0, 1, 2, 3, 4, 5], sessionMinutes: 60,
  });
  const [goalChosen, setGoalChosen] = useState(false);

  // Coming back from Settings: start from what's already saved.
  useEffect(() => {
    (async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data: p } = await supabase.from("profiles")
        .select("name, unit_system, sports, pool_length, goal, strength_per_week, available_days, workout_duration")
        .eq("user_id", user.id).maybeSingle();
      if (!p) return;
      const saved = ((p.sports as string[] | null) ?? []).filter((s): s is Interest => INTERESTS.some((i) => i.key === s));
      setF((cur) => ({
        ...cur,
        name: p.name ?? cur.name,
        units: p.unit_system === "metric" ? "metric" : "imperial",
        interests: saved.length ? saved : cur.interests,
        poolLength: (p.pool_length as OnboardingInput["poolLength"]) ?? cur.poolLength,
        strengthGoal: (["strength", "hypertrophy", "endurance"].includes(p.goal) ? p.goal : cur.strengthGoal) as OnboardingInput["strengthGoal"],
        strengthPerWeek: p.strength_per_week ?? cur.strengthPerWeek,
        availableDays: (p.available_days as number[] | null) ?? cur.availableDays,
        sessionMinutes: [30, 45, 60, 90].includes(p.workout_duration) ? p.workout_duration : cur.sessionMinutes,
      }));
    })();
  }, []);

  const set = <K extends keyof OnboardingInput>(k: K, v: OnboardingInput[K]) => setF((p) => ({ ...p, [k]: v }));
  const toggleInterest = (s: Interest) => set("interests", f.interests.includes(s) ? f.interests.filter((x) => x !== s) : [...f.interests, s]);
  const toggleDay = (d: number) => set("availableDays", f.availableDays.includes(d) ? f.availableDays.filter((x) => x !== d) : [...f.availableDays, d]);

  const sports = sportsFor(f.goal === "event" ? f.event : null, f.interests);
  const swims = sports.includes("swim");
  const lifts = sports.includes("strength");
  const hasDetails = swims || lifts;
  const goalReady = goalChosen && (f.goal === "event" ? f.event != null : f.interests.length > 0);
  const canNext = step === 0 ? f.name.trim().length > 0 : step === 1 ? goalReady : true;
  const isLast = step === STEPS.length - 1;

  // Details only appear when something needs asking.
  const nextStep = () => setStep(step === 1 && !hasDetails ? 3 : step + 1);
  const prevStep = () => setStep(step === 3 && !hasDetails ? 1 : step - 1);

  function finish() {
    setError("");
    let timezone: string | null = null;
    try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch {}
    start(async () => {
      const res = await completeOnboarding({ ...f, timezone, interests: f.goal === "event" ? f.interests.filter((i) => !EVENTS.find((e) => e.key === f.event)?.sports.includes(i)) : f.interests });
      if (res?.error) setError(res.error);
    });
  }

  const event = EVENTS.find((e) => e.key === f.event);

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
              <h1 className="text-2xl font-semibold tracking-tight">Are you training for something?</h1>
              <p className="mt-1 text-gray-400">A race, a competition or a big ride. It&apos;s fine if not.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" aria-pressed={goalChosen && f.goal === "event"} onClick={() => { set("goal", "event"); setGoalChosen(true); }}
                className={`rounded-2xl border px-4 py-5 text-left font-semibold ${goalChosen && f.goal === "event" ? "border-accent-500 bg-accent-500/10 text-white" : "border-gray-800 text-gray-300 hover:border-gray-600"}`}>
                Yes, an Event
                <span className="mt-0.5 block text-xs font-normal text-gray-400">Get a plan built back from race day</span>
              </button>
              <button type="button" aria-pressed={goalChosen && f.goal === "general"} onClick={() => { set("goal", "general"); setGoalChosen(true); }}
                className={`rounded-2xl border px-4 py-5 text-left font-semibold ${goalChosen && f.goal === "general" ? "border-accent-500 bg-accent-500/10 text-white" : "border-gray-800 text-gray-300 hover:border-gray-600"}`}>
                Not Right Now
                <span className="mt-0.5 block text-xs font-normal text-gray-400">Train, log and track what you enjoy</span>
              </button>
            </div>

            {goalChosen && f.goal === "event" && (
              <div className="space-y-4">
                <div>
                  <p className="mb-1.5 text-sm font-medium text-gray-300">What Kind of Event?</p>
                  <div className="grid grid-cols-2 gap-2">
                    {EVENTS.map((e) => (
                      <button key={e.key} type="button" onClick={() => set("event", e.key)} aria-pressed={f.event === e.key}
                        className={`rounded-xl border px-3 py-3 text-left ${f.event === e.key ? "border-accent-500 bg-accent-500/10" : "border-gray-800 hover:border-gray-600"}`}>
                        <span className="block text-sm font-semibold text-white">{e.label}</span>
                        <span className="block text-xs text-gray-500">{e.hint}</span>
                      </button>
                    ))}
                  </div>
                </div>
                {f.event && f.event !== "other" && (
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-medium text-gray-300">Event Date (Optional)</span>
                    <input type="date" value={f.eventDate ?? ""} onChange={(e) => set("eventDate", e.target.value || null)}
                      className="w-full rounded-xl border border-gray-700 bg-gray-950 px-4 py-3 text-white" />
                    <span className="mt-1 block text-xs text-gray-500">Not booked yet? Leave it blank and pick a date when you choose your plan.</span>
                  </label>
                )}
              </div>
            )}

            {goalChosen && (f.goal === "general" || f.event) && (
              <div>
                <p className="mb-1.5 text-sm font-medium text-gray-300">
                  {f.goal === "event" ? "Anything Else You Do? (Optional)" : "What Do You Enjoy?"}
                </p>
                <div className="flex flex-wrap gap-2">
                  {INTERESTS.filter((i) => !(f.goal === "event" && event?.sports.includes(i.key))).map((i) => {
                    const on = f.interests.includes(i.key);
                    const d = disciplineStyle(i.key);
                    return (
                      <button key={i.key} type="button" onClick={() => toggleInterest(i.key)} aria-pressed={on}
                        className={`rounded-full border px-3.5 py-2 text-sm font-semibold transition-colors ${on ? `${d.border} ${d.bgSoft} text-white` : "border-gray-800 text-gray-400 hover:border-gray-600"}`}>
                        {i.label}{on && " ✓"}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <h1 className="text-2xl font-semibold tracking-tight">A Couple of Details</h1>
            {swims && (
              <div>
                <p className="mb-1.5 text-sm font-medium text-gray-300">Your Usual Pool</p>
                <div className="grid grid-cols-3 gap-2">
                  {(["25y", "25m", "50m"] as const).map((p) => (
                    <button key={p} type="button" onClick={() => set("poolLength", p)} className={chip(f.poolLength === p)}>
                      {p === "25y" ? "25 yd" : p === "25m" ? "25 m" : "50 m"}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {lifts && (
              <div>
                <p className="mb-1.5 text-sm font-medium text-gray-300">Main Strength Goal</p>
                <div className="grid grid-cols-3 gap-2">
                  {(["strength", "hypertrophy", "endurance"] as const).map((g) => (
                    <button key={g} type="button" onClick={() => set("strengthGoal", g)} className={chip(f.strengthGoal === g)}>
                      {g === "strength" ? "Get Stronger" : g === "hypertrophy" ? "Build Muscle" : "Endurance"}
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
              <p className="mb-1.5 text-sm font-medium text-gray-300">Days You&apos;re Usually Free</p>
              <div className="grid grid-cols-7 gap-1.5">
                {DAYS.map((d, i) => (
                  <button key={i} type="button" onClick={() => toggleDay(i)} aria-pressed={f.availableDays.includes(i)}
                    className={`aspect-square rounded-full border text-sm font-semibold ${f.availableDays.includes(i) ? "border-accent-500 bg-accent-500 text-on-color" : "border-gray-800 text-gray-400"}`}>{d}</button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-sm font-medium text-gray-300">Typical Session Length</p>
              <div className="grid grid-cols-4 gap-2">
                {[30, 45, 60, 90].map((m) => <button key={m} type="button" onClick={() => set("sessionMinutes", m)} className={chip(f.sessionMinutes === m)}>{m} min</button>)}
              </div>
            </div>
            {lifts && (
              <div>
                <p className="mb-1.5 text-sm font-medium text-gray-300">Strength Sessions per Week</p>
                <div className="grid grid-cols-6 gap-2">
                  {[0, 1, 2, 3, 4, 5].map((n) => <button key={n} type="button" onClick={() => set("strengthPerWeek", n)} className={chip(f.strengthPerWeek === n)}>{n}</button>)}
                </div>
              </div>
            )}
            <p className="text-sm text-gray-400">
              {f.goal === "event" && event?.group
                ? `Next: pick your ${event.label.toLowerCase()} plan. Each comes in Foundation, Intermediate and Advanced.`
                : f.goal === "event"
                  ? "Next: your Plan page, where you can import a plan or add workouts to your calendar."
                  : "Next: Home, where you can log workouts and see your week."}
            </p>
          </>
        )}

        {error && <p className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-400">{error}</p>}
      </div>

      <div className="flex gap-3">
        {step > 0 && (
          <button type="button" onClick={prevStep} className="rounded-xl border border-gray-700 px-5 py-3 font-semibold text-gray-300">Back</button>
        )}
        {!isLast ? (
          <button type="button" disabled={!canNext} onClick={nextStep}
            className="flex-1 rounded-xl bg-accent-500 py-3 font-semibold text-on-color hover:bg-accent-600 disabled:opacity-40">Continue</button>
        ) : (
          <button type="button" disabled={pending} onClick={finish}
            className="flex-1 rounded-xl bg-accent-500 py-3 font-semibold text-on-color hover:bg-accent-600 disabled:opacity-40">
            {pending ? "Saving…" : f.goal === "event" && event?.group ? "Choose My Plan" : "Finish"}
          </button>
        )}
      </div>
    </main>
  );
}
