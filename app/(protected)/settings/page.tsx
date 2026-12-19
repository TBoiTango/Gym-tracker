// Settings page — edit profile, workout preferences, and regenerate plan.
"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { ExperienceLevel, Goal } from "@/types";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import Link from "next/link";
import SignOutButton from "@/components/dashboard/SignOutButton";
import AppleHealthConnect from "@/components/health/AppleHealthConnect";
import RestAlertSettings from "@/components/workout/RestAlertSettings";
import { applyTheme, type Theme, type UnitSystem } from "@/lib/preferences";

type Option<T> = { value: T; label: string; description: string };

const GOALS: Option<Goal>[] = [
  { value: "strength", label: "Strength", description: "Heavier weights, lower reps" },
  { value: "hypertrophy", label: "Hypertrophy", description: "Build muscle size" },
  { value: "endurance", label: "Endurance", description: "Lighter weight, high reps" },
];

const LEVELS: Option<ExperienceLevel>[] = [
  { value: "beginner", label: "Beginner", description: "Less than 1 year lifting" },
  { value: "intermediate", label: "Intermediate", description: "1–3 years lifting" },
  { value: "advanced", label: "Advanced", description: "3+ years lifting" },
];

const DURATIONS = [
  { value: 30, label: "30 min" },
  { value: 45, label: "45 min" },
  { value: 60, label: "60 min" },
  { value: 90, label: "90 min" },
];

export default function SettingsPage() {
  const router = useRouter();
  const supabase = createClient();

  const [name, setName] = useState("");
  const [goal, setGoal] = useState<Goal>("hypertrophy");
  const [level, setLevel] = useState<ExperienceLevel>("beginner");
  const [duration, setDuration] = useState(60);
  const [includeCardio, setIncludeCardio] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [theme, setTheme] = useState<Theme>("dark");
  const [units, setUnits] = useState<UnitSystem>("imperial");
  // False until the Phase 1A database migration adds the preference columns.
  const [prefsAvailable, setPrefsAvailable] = useState(true);

  // Load existing profile on mount
  useEffect(() => {
    const load = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { router.push("/login"); return; }

      const { data } = await supabase
        .from("profiles")
        .select("name, goal, experience_level, workout_duration, include_cardio")
        .eq("user_id", session.user.id)
        .single();

      if (data) {
        setName(data.name ?? "");
        setGoal(data.goal ?? "hypertrophy");
        setLevel(data.experience_level ?? "beginner");
        setDuration(data.workout_duration ?? 60);
        setIncludeCardio(data.include_cardio ?? false);
      }

      const prefs = await supabase
        .from("profiles")
        .select("unit_system, theme")
        .eq("user_id", session.user.id)
        .single();
      if (prefs.error) {
        setPrefsAvailable(false);
      } else if (prefs.data) {
        setUnits(prefs.data.unit_system === "metric" ? "metric" : "imperial");
        const t = prefs.data.theme as Theme;
        setTheme(t === "light" || t === "system" ? t : "dark");
      }
      setLoading(false);
    };
    load();
  }, []);

  const handleSave = async () => {
    if (!name.trim()) { setError("Please enter your name."); return; }
    setSaving(true);
    setError("");
    setSaved(false);

    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { router.push("/login"); return; }

    const { error } = await supabase
      .from("profiles")
      .update({
        name: name.trim(),
        goal,
        experience_level: level,
        workout_duration: duration,
        include_cardio: includeCardio,
      })
      .eq("user_id", session.user.id);

    if (error) { setError(error.message); setSaving(false); return; }

    if (prefsAvailable) {
      const { error: prefsError } = await supabase
        .from("profiles")
        .update({ unit_system: units, theme })
        .eq("user_id", session.user.id);
      if (prefsError) { setError(prefsError.message); setSaving(false); return; }
    }

    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-lg px-4 py-10">
        <p className="text-gray-400">Loading…</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-lg px-4 py-6">
      <h1 className="mb-6 text-2xl font-bold tracking-tight">Profile &amp; Settings</h1>

      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3">
          <Link href="/onboarding" className="rounded-2xl border border-gray-800 bg-gray-900 p-4 hover:border-gray-600">
            <span className="block text-sm font-semibold">Training Profile</span>
            <span className="block text-xs text-gray-500">Sports, experience, pool, schedule</span>
          </Link>
          <Link href="/goals" className="rounded-2xl border border-gray-800 bg-gray-900 p-4 hover:border-gray-600">
            <span className="block text-sm font-semibold">Goals</span>
            <span className="block text-xs text-gray-500">Weekly, monthly and yearly targets</span>
          </Link>
          <Link href="/health#weight" className="col-span-2 rounded-2xl border border-gray-800 bg-gray-900 p-4 hover:border-gray-600">
            <span className="block text-sm font-semibold">Health &amp; Weight</span>
            <span className="block text-xs text-gray-500">Sleep, heart rate and VO₂ max from Apple Health. Weight tracking is optional and off unless you turn it on.</span>
          </Link>
        </div>

        <div id="apple-health" className="scroll-mt-20"><AppleHealthConnect /></div>
        <Link href="/settings/sources" className="-mt-3 block px-1 text-sm text-accent-300 hover:underline">Manage Imported Workouts →</Link>

        <RestAlertSettings />

        {/* Your data */}
        <section className="space-y-3 rounded-2xl border border-gray-800 bg-gray-900 p-4">
          <div>
            <h2 className="font-semibold">Your Data</h2>
            <p className="mt-0.5 text-xs text-gray-500">Download a copy of everything you've logged. Only you can download your data.</p>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <a href="/api/export?file=activities.csv" className="rounded-xl border border-gray-700 px-3 py-2.5 text-center hover:bg-gray-800">Workouts (CSV)</a>
            <a href="/api/export?file=strength.csv" className="rounded-xl border border-gray-700 px-3 py-2.5 text-center hover:bg-gray-800">Lifting sets (CSV)</a>
            <a href="/api/export?file=all.json" className="col-span-2 rounded-xl border border-gray-700 px-3 py-2.5 text-center hover:bg-gray-800">Everything (JSON)</a>
          </div>
          <a href="/plan/import" className="block text-sm text-accent-300 hover:underline">Import a plan file →</a>
          <a href="/train/import" className="block text-sm text-accent-300 hover:underline">Import workout files (FIT, GPX, TCX) →</a>
        </section>

        {/* Display preferences */}
        <section className="space-y-4 rounded-2xl border border-gray-800 bg-gray-900 p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Display</p>
          <div>
            <p className="mb-2 text-sm font-medium text-gray-300">Appearance</p>
            <div className="grid grid-cols-3 gap-2">
              {(["dark", "light", "system"] as Theme[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => { setTheme(t); applyTheme(t); }}
                  className={`rounded-xl border py-2.5 text-sm font-semibold capitalize transition-colors ${
                    theme === t ? "border-accent-500 bg-accent-500/10 text-white" : "border-gray-700 text-gray-300 hover:border-gray-500"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-gray-300">Units</p>
            <div className="grid grid-cols-2 gap-2">
              {([["imperial", "Miles · yards · lb"], ["metric", "Kilometres · metres · kg"]] as [UnitSystem, string][]).map(([u, label]) => (
                <button
                  key={u}
                  type="button"
                  disabled={!prefsAvailable}
                  onClick={() => setUnits(u)}
                  className={`rounded-xl border p-3 text-left text-sm transition-colors disabled:opacity-40 ${
                    units === u ? "border-accent-500 bg-accent-500/10 text-white" : "border-gray-700 text-gray-300 hover:border-gray-500"
                  }`}
                >
                  <span className="block font-semibold capitalize">{u}</span>
                  <span className="text-xs opacity-70">{label}</span>
                </button>
              ))}
            </div>
            {!prefsAvailable && (
              <p className="mt-2 text-xs text-gray-500">Unit preference becomes available after the next database update.</p>
            )}
          </div>
        </section>

        <Input
          label="Your Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Alex"
        />

        {/* Goal */}
        <div>
          <p className="mb-3 text-sm font-medium text-gray-300">Your Main Goal</p>
          <div className="space-y-2">
            {GOALS.map((g) => (
              <SelectCard
                key={g.value}
                selected={goal === g.value}
                onClick={() => setGoal(g.value)}
                label={g.label}
                description={g.description}
              />
            ))}
          </div>
        </div>

        {/* Experience */}
        <div>
          <p className="mb-3 text-sm font-medium text-gray-300">Experience Level</p>
          <div className="space-y-2">
            {LEVELS.map((l) => (
              <SelectCard
                key={l.value}
                selected={level === l.value}
                onClick={() => setLevel(l.value)}
                label={l.label}
                description={l.description}
              />
            ))}
          </div>
        </div>

        {/* Duration */}
        <div>
          <p className="mb-3 text-sm font-medium text-gray-300">Workout Duration</p>
          <div className="grid grid-cols-4 gap-2">
            {DURATIONS.map((d) => (
              <button
                key={d.value}
                type="button"
                onClick={() => setDuration(d.value)}
                className={`rounded-xl border py-3 text-sm font-semibold transition-colors ${
                  duration === d.value
                    ? "border-orange-500 bg-orange-500/10 text-white"
                    : "border-gray-700 bg-gray-900 text-gray-300 hover:border-gray-500"
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        {/* Cardio */}
        <div>
          <p className="mb-3 text-sm font-medium text-gray-300">Cardio Finisher</p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setIncludeCardio(true)}
              className={`rounded-xl border p-4 text-left transition-colors ${
                includeCardio
                  ? "border-orange-500 bg-orange-500/10 text-white"
                  : "border-gray-700 bg-gray-900 text-gray-300 hover:border-gray-500"
              }`}
            >
              <p className="font-semibold">Yes 🏃</p>
              <p className="text-xs opacity-70 mt-0.5">Add cardio at the end</p>
            </button>
            <button
              type="button"
              onClick={() => setIncludeCardio(false)}
              className={`rounded-xl border p-4 text-left transition-colors ${
                !includeCardio
                  ? "border-orange-500 bg-orange-500/10 text-white"
                  : "border-gray-700 bg-gray-900 text-gray-300 hover:border-gray-500"
              }`}
            >
              <p className="font-semibold">No 🏋️</p>
              <p className="text-xs opacity-70 mt-0.5">Weights only</p>
            </button>
          </div>
        </div>

        {error && <p className="text-sm text-red-400">{error}</p>}
        {saved && <p className="text-sm text-green-400">✓ Settings saved!</p>}

        <Button onClick={handleSave} loading={saving} className="w-full">
          Save Changes
        </Button>

        {/* Regenerate plan with new settings */}
        <div className="border-t border-gray-800 pt-6">
          <p className="text-sm text-gray-400 mb-3">
            Changed your goal or duration? Regenerate your plan to match your new preferences.
          </p>
          <Link
            href="/setup/plan?regenerate=true"
            className="block w-full rounded-xl border border-orange-500 py-3 text-center text-sm font-semibold text-orange-400 hover:bg-orange-500/10 transition-colors"
          >
            Regenerate Workout Plan 🤖
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-3 text-sm">
          <Link href="/support" className="rounded-xl border border-gray-800 bg-gray-900 px-3 py-2.5 text-center hover:border-gray-600">Help &amp; Support</Link>
          <Link href="/privacy" className="rounded-xl border border-gray-800 bg-gray-900 px-3 py-2.5 text-center hover:border-gray-600">Privacy Policy</Link>
          <Link href="/dashboard?tour=1" className="col-span-2 rounded-xl border border-gray-800 bg-gray-900 px-3 py-2.5 text-center hover:border-gray-600">Take the Tour</Link>
        </div>

        <div className="border-t border-gray-800 pt-6">
          <SignOutButton />
          <Link href="/settings/delete-account" className="mt-4 block text-center text-sm text-red-400 hover:underline">Delete Account</Link>
        </div>
      </div>
    </main>
  );
}

function SelectCard({ selected, onClick, label, description }: {
  selected: boolean; onClick: () => void; label: string; description: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full rounded-xl border p-4 text-left transition-colors ${
        selected
          ? "border-orange-500 bg-orange-500/10 text-white"
          : "border-gray-700 bg-gray-900 text-gray-300 hover:border-gray-500"
      }`}
    >
      <p className="font-semibold">{label}</p>
      <p className="mt-0.5 text-sm opacity-70">{description}</p>
    </button>
  );
}
