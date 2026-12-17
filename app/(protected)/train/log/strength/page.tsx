// Quick AI strength workout from "Log an activity": pick the split (push, pull,
// legs …) and a length, the AI builds the session, then start it. The session is
// named after the split so Home and Stats count it under that split.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { classifySplit } from "@/lib/stats/monthly";
import type { PlanDay } from "@/types";
import BackLink from "@/components/shell/BackLink";

const SPLITS = [
  { key: "push",  day: "Push Day",  focus: "Chest, Shoulders, Triceps" },
  { key: "pull",  day: "Pull Day",  focus: "Back, Biceps, Rear Delts" },
  { key: "legs",  day: "Legs Day",  focus: "Quads, Hamstrings, Glutes, Calves" },
  { key: "upper", day: "Upper Day", focus: "Chest, Back, Shoulders, Arms" },
  { key: "lower", day: "Lower Day", focus: "Quads, Hamstrings, Glutes, Calves, Core" },
  { key: "full",  day: "Full Body", focus: "Full body: legs, push, pull" },
] as const;
const LENGTHS = [30, 45, 60, 90];

type Split = (typeof SPLITS)[number];
type Step = "pick" | "generating" | "preview";

export default function QuickStrengthPage() {
  const router = useRouter();
  const supabase = createClient();

  const [split, setSplit] = useState<Split | null>(null);
  const [minutes, setMinutes] = useState(60);
  const [core, setCore] = useState(false);
  const [step, setStep] = useState<Step>("pick");
  const [day, setDay] = useState<PlanDay | null>(null);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const [profile, setProfile] = useState<{ experience_level?: string | null; goal?: string | null } | null>(null);
  const [equipment, setEquipment] = useState<string[]>([]);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }
      const [p, g] = await Promise.all([
        supabase.from("profiles").select("experience_level, goal, workout_duration").eq("user_id", user.id).maybeSingle(),
        supabase.from("user_gyms").select("equipment_list").eq("user_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      ]);
      setProfile(p.data ?? null);
      if (p.data?.workout_duration && LENGTHS.includes(p.data.workout_duration)) setMinutes(p.data.workout_duration);
      setEquipment(g.data?.equipment_list ?? []);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Exercises from the last two sessions of the same split, so today feels fresh. */
  async function recentExercises(s: Split): Promise<string[]> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return [];
    const { data } = await supabase
      .from("workout_sessions").select("plan_day, exercises_data")
      .eq("user_id", user.id).not("completed_at", "is", null)
      .order("started_at", { ascending: false }).limit(20);
    const same = (data ?? []).filter((r) => classifySplit(r.plan_day) === s.key).slice(0, 2);
    const names = same.flatMap((r) => ((r.exercises_data as { name?: string }[] | null) ?? []).map((e) => e.name ?? ""));
    return Array.from(new Set(names.filter(Boolean)));
  }

  async function generate() {
    if (!split) return;
    setStep("generating");
    setError("");
    try {
      const res = await fetch("/api/generate-day", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          day_name: split.day,
          muscle_focus: split.focus,
          equipment: equipment.length ? equipment : ["Full commercial gym"],
          experience_level: profile?.experience_level ?? "intermediate",
          goal: profile?.goal ?? "hypertrophy",
          duration_minutes: minutes,
          include_cardio: false,
          include_core: core,
          recently_used_exercises: await recentExercises(split),
        }),
      });
      if (!res.ok) throw new Error(res.status === 429 ? "You've hit the AI limit for now. Try again later." : "Couldn't build the workout. Try again.");
      const d: PlanDay = await res.json();
      if (!d.exercises?.length) throw new Error("The AI returned no exercises. Try again.");
      setDay(d);
      setStep("preview");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't build the workout. Try again.");
      setStep("pick");
    }
  }

  async function start() {
    if (!day || !split || starting) return;
    setStarting(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.push("/login"); return; }
    const { data, error: err } = await supabase
      .from("workout_sessions")
      .insert({ user_id: user.id, plan_day: split.day, muscle_focus: split.focus, exercises_data: day.exercises })
      .select("id").single();
    if (err || !data) { setError("Couldn't start the workout. Try again."); setStarting(false); return; }
    router.push(`/workout/${data.id}`);
  }

  const chip = (on: boolean) =>
    `rounded-xl border px-3 py-3 text-sm font-semibold transition-colors ${on ? "border-accent-500 bg-accent-500/10 text-white" : "border-gray-800 bg-gray-900 text-gray-300 hover:border-gray-600"}`;

  return (
    <main className="mx-auto max-w-lg space-y-6 px-4 py-6">
      <div>
        <BackLink fallback={"/train/log"} className="text-sm text-gray-400 hover:text-white" />
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Strength Workout</h1>
        <p className="mt-1 text-sm text-gray-400">Pick what you&apos;re training and the AI builds the session.</p>
      </div>

      {step !== "preview" && (
        <>
          <section>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">What are you training?</h2>
            <div className="grid grid-cols-2 gap-2">
              {SPLITS.map((s) => (
                <button key={s.key} type="button" onClick={() => setSplit(s)} className={`${chip(split?.key === s.key)} text-left`}>
                  <span className="block">{s.day.replace(" Day", "")}</span>
                  <span className="block text-xs font-normal text-gray-500">{s.focus}</span>
                </button>
              ))}
            </div>
          </section>

          <section>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">How long?</h2>
            <div className="grid grid-cols-4 gap-2">
              {LENGTHS.map((m) => (
                <button key={m} type="button" onClick={() => setMinutes(m)} className={chip(minutes === m)}>{m} min</button>
              ))}
            </div>
          </section>

          <label className="flex items-center justify-between rounded-xl border border-gray-800 bg-gray-900 px-4 py-3 text-sm">
            <span>Add core work</span>
            <input type="checkbox" checked={core} onChange={(e) => setCore(e.target.checked)} className="h-5 w-5 accent-current" />
          </label>

          {error && <p className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-400">{error}</p>}

          <button
            type="button"
            onClick={generate}
            disabled={!split || step === "generating"}
            className="w-full rounded-xl bg-accent-500 py-3.5 font-semibold text-on-color hover:bg-accent-600 disabled:opacity-40"
          >
            {step === "generating" ? "Building your workout…" : split ? `Build ${split.day.replace(" Day", "").toLowerCase()} workout` : "Pick what you're training"}
          </button>
        </>
      )}

      {step === "preview" && day && split && (
        <>
          <section className="rounded-3xl border border-gray-800 bg-gray-900 p-5">
            <p className="text-xs font-semibold text-strength-400">{split.day} · {minutes} min</p>
            <p className="mt-1 text-sm text-gray-400">{day.exercises.length} exercises</p>
            <ol className="mt-4 divide-y divide-gray-800">
              {day.exercises.map((ex, i) => (
                <li key={`${ex.name}-${i}`} className="flex items-baseline justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block font-medium">{ex.name}</span>
                    {ex.coaching_note && <span className="block text-xs text-gray-500">{ex.coaching_note}</span>}
                  </span>
                  <span className="tabular shrink-0 text-sm text-gray-400">{ex.sets} × {ex.rep_range}</span>
                </li>
              ))}
            </ol>
          </section>

          {error && <p className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-400">{error}</p>}

          <button type="button" onClick={start} disabled={starting} className="w-full rounded-xl bg-accent-500 py-3.5 font-semibold text-on-color hover:bg-accent-600 disabled:opacity-50">
            {starting ? "Starting…" : "Start Workout"}
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={generate} className="rounded-xl border border-gray-700 py-3 text-sm font-semibold text-gray-200 hover:border-gray-500">Try Another</button>
            <button type="button" onClick={() => { setDay(null); setStep("pick"); }} className="rounded-xl border border-gray-700 py-3 text-sm font-semibold text-gray-300 hover:border-gray-500">Change options</button>
          </div>
        </>
      )}
    </main>
  );
}
