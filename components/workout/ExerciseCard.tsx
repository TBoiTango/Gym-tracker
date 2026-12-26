"use client";

// Workout logging card.
// Lifting exercises: weight (lbs) + reps inputs with rest timer.
// Cardio exercises (detected by name): duration (mins) + intensity picker.
import { useState, useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Exercise, ExerciseLog } from "@/types";
import Card from "@/components/ui/Card";
import RestTimer from "@/components/workout/RestTimer";
import { clearStaleRestActivity, loadActive, type ActiveRest } from "@/lib/native/rest-alerts";
import { isCardioExercise, isTreadmillExercise } from "@/lib/exercise-classifier";
import { findBestMatch, extractKeyTerms } from "@/lib/exercise-matcher";
import { heaviestSet } from "@/lib/workout/heaviest-set";

interface Props {
  exercise: Exercise;
  sessionId: string;
  existingLog?: ExerciseLog;
  onLogUpdated: (log: ExerciseLog) => void;
  onAddSet?: () => void;
}

const MAX_REST = 90;
// isCardioExercise and isTreadmillExercise imported from @/lib/exercise-classifier

const INTENSITIES = [
  { label: "Easy",     value: 1, color: "text-green-400",  border: "border-green-500",  bg: "bg-green-500/10"  },
  { label: "Moderate", value: 2, color: "text-yellow-400", border: "border-yellow-500", bg: "bg-yellow-500/10" },
  { label: "Hard",     value: 3, color: "text-red-400",    border: "border-red-500",    bg: "bg-red-500/10"    },
  { label: "All Out",  value: 4, color: "text-purple-400", border: "border-purple-500", bg: "bg-purple-500/10" },
];

function intensityLabel(code: number) {
  return INTENSITIES.find((i) => i.value === code)?.label ?? "Moderate";
}

// ── Treadmill Interval Card ───────────────────────────────────────────────────
interface Interval {
  label?: string;
  speedMph: number;
  incline: number;
  durationSec: number;
}

const DEFAULT_INTERVALS: Interval[] = [
  { label: "Walk", speedMph: 4.0, incline: 0, durationSec: 120 },
  { label: "Run",  speedMph: 6.5, incline: 0, durationSec: 60  },
];

function formatSec(s: number) {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return sec === 0 ? `${m} min` : `${m}:${String(sec).padStart(2, "0")}`;
}

function TreadmillIntervalCard({ exercise, sessionId, existingLog, onLogUpdated }: Props) {
  const supabase = createClient();

  const decodeIntervals = (): Interval[] => {
    if (!existingLog || existingLog.sets_completed === 0) return DEFAULT_INTERVALS;
    return existingLog.reps_per_set.map((dur, i) => {
      const encoded = existingLog.weight_per_set[i] ?? 65;
      const speedMph = Math.floor(encoded) / 10;
      const incline = Math.round((encoded % 1) * 10);
      return { durationSec: dur, speedMph, incline };
    });
  };

  const [intervals, setIntervals] = useState<Interval[]>(decodeIntervals);
  const [rounds, setRounds] = useState(4);
  const [felt, setFelt] = useState<1 | 2 | 3 | 4>(2);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [suggestionLoading, setSuggestionLoading] = useState(false);
  const [suggestionDismissed, setSuggestionDismissed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const done = (existingLog?.sets_completed ?? 0) >= 1;

  // Fetch last exercise_log for this exercise and get AI suggestion
  useEffect(() => {
    if (existingLog) return; // already have a log for this session — don't overwrite
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      // Find the most recent log for this exercise name (across all sessions)
      const { data: lastLog } = await supabase
        .from("exercise_logs")
        .select("reps_per_set, weight_per_set, sets_completed, session_id")
        .eq("exercise_name", exercise.name)
        .neq("session_id", sessionId) // not the current session
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!lastLog || !lastLog.reps_per_set?.length) return;

      // Decode last intervals
      const lastIntervals: Interval[] = lastLog.reps_per_set.map((dur: number, i: number) => {
        const encoded = lastLog.weight_per_set[i] ?? 65;
        return {
          speedMph: Math.floor(encoded) / 10,
          incline: Math.round((encoded % 1) * 10),
          durationSec: dur,
        };
      });

      // Check if a felt rating was stored (via cardio_data on the parent session)
      const { data: parentSession } = await supabase
        .from("workout_sessions")
        .select("cardio_data")
        .eq("id", lastLog.session_id)
        .maybeSingle();

      const lastFelt = (parentSession?.cardio_data as Record<string, unknown> | null)?.felt ?? 2;

      setSuggestionLoading(true);
      try {
        const res = await fetch("/api/suggest-cardio", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cardioType: "treadmill",
            lastIntervals,
            lastRounds: lastLog.sets_completed ?? 4,
            lastFelt,
          }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.intervals) { setIntervals(data.intervals); setRounds(data.rounds ?? 4); }
        if (data.suggestion) setSuggestion(data.suggestion);
      } finally {
        setSuggestionLoading(false);
      }
    })();
  }, []); // run once on mount

  const updateInterval = (i: number, field: "speedMph" | "incline" | "durationSec", delta: number) => {
    setIntervals((prev) => prev.map((iv, idx) => {
      if (idx !== i) return iv;
      let val = (iv[field] as number) + delta;
      if (field === "speedMph") val = Math.max(0.5, Math.round(val * 10) / 10);
      if (field === "incline") val = Math.max(0, Math.min(15, val));
      if (field === "durationSec") val = Math.max(15, val);
      return { ...iv, [field]: val };
    }));
  };

  const addInterval = () => setIntervals((prev) => [...prev, { speedMph: 5.0, incline: 0, durationSec: 60 }]);
  const removeInterval = (i: number) => setIntervals((prev) => prev.filter((_, idx) => idx !== i));

  const encodeSpeed = (iv: Interval) => iv.speedMph * 10 + iv.incline * 0.1;
  const totalTime = intervals.reduce((s, iv) => s + iv.durationSec, 0) * rounds;

  const logIntervals = async () => {
    // FIX 6: sanity check — confirm anything over 90 minutes total
    const totalMinutes = Math.round(totalTime / 60);
    if (totalMinutes > 90) {
      const ok = window.confirm(`That's ${totalMinutes} minutes of cardio — longer than 90 min. Save it anyway?`);
      if (!ok) return;
    }
    setSaving(true);
    setSaveError("");
    const payload = {
      sets_completed: rounds,
      reps_per_set: intervals.map((iv) => iv.durationSec),
      weight_per_set: intervals.map((iv) => encodeSpeed(iv)),
    };
    if (existingLog) {
      const { data, error } = await supabase.from("exercise_logs").update(payload).eq("id", existingLog.id).select().single();
      if (error) setSaveError("Failed to save.");
      else if (data) onLogUpdated(data);
    } else {
      const { data, error } = await supabase.from("exercise_logs")
        .insert({ session_id: sessionId, exercise_name: exercise.name, felt, ...payload })
        .select().single();
      if (error) setSaveError("Failed to save.");
      else if (data) onLogUpdated(data);
    }
    setSaving(false);
  };

  return (
    <Card className={done ? "border-green-700/40 bg-green-900/10" : "border-blue-700/30"}>
      <div className="flex items-start justify-between mb-2">
        <div className="flex-1 mr-2">
          <p className="font-bold">{exercise.name}</p>
          <p className="text-xs text-blue-400 mt-0.5">Treadmill Intervals</p>
          {exercise.coaching_note && (
            <p className="text-xs text-gray-500 italic mt-0.5">{exercise.coaching_note}</p>
          )}
        </div>
        {done && <span className="shrink-0 text-sm font-mono font-semibold text-green-400">✓</span>}
      </div>

      {done && existingLog ? (
        <div className="space-y-1">
          {existingLog.reps_per_set.map((dur, i) => {
            const encoded = existingLog.weight_per_set[i] ?? 0;
            const speed = Math.floor(encoded) / 10;
            const incline = Math.round((encoded % 1) * 10);
            return (
              <div key={i} className="flex justify-between text-xs text-green-300">
                <span>Interval {i + 1}</span>
                <span>{speed} mph{incline > 0 ? ` · ${incline}% incline` : ""} · {formatSec(dur)}</span>
              </div>
            );
          })}
          <p className="text-xs text-green-400 text-center mt-2 font-semibold">
            {existingLog.sets_completed} rounds · {formatSec(totalTime)} total ✓
          </p>
        </div>
      ) : (
        <>
          {/* AI suggestion banner */}
          {suggestionLoading && (
            <div className="mb-3 rounded-xl border border-purple-500/30 bg-purple-500/5 px-3 py-2 flex items-center gap-2">
              <span className="text-purple-400 animate-spin text-sm">⚙️</span>
              <p className="text-xs text-purple-300">Checking your last session…</p>
            </div>
          )}
          {suggestion && !suggestionDismissed && (
            <div className="mb-3 rounded-xl border border-purple-500/40 bg-purple-500/10 px-3 py-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex gap-2">
                  <span className="text-sm mt-0.5">🤖</span>
                  <p className="text-xs text-gray-300">{suggestion}</p>
                </div>
                <button onClick={() => setSuggestionDismissed(true)} className="text-gray-500 hover:text-gray-300 text-sm shrink-0">✕</button>
              </div>
            </div>
          )}

          {/* Intervals */}
          <div className="space-y-3 mb-4">
            {intervals.map((iv, i) => (
              <div key={i} className="rounded-xl border border-gray-700 bg-gray-900 p-3">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold text-gray-400">{iv.label ?? `Interval ${i + 1}`}</p>
                  {intervals.length > 1 && (
                    <button onClick={() => setIntervals((p) => p.filter((_, idx) => idx !== i))} className="text-xs text-red-400 hover:text-red-300">Remove</button>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div>
                    <p className="text-xs text-gray-500 mb-1">Speed (mph)</p>
                    <div className="flex items-center gap-1">
                      <MiniBtn onClick={() => updateInterval(i, "speedMph", -0.5)}>−</MiniBtn>
                      <span className="flex-1 text-sm font-bold tabular-nums">{iv.speedMph.toFixed(1)}</span>
                      <MiniBtn onClick={() => updateInterval(i, "speedMph", 0.5)}>+</MiniBtn>
                    </div>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 mb-1">Incline (%)</p>
                    <div className="flex items-center gap-1">
                      <MiniBtn onClick={() => updateInterval(i, "incline", -1)}>−</MiniBtn>
                      <span className="flex-1 text-sm font-bold tabular-nums">{iv.incline}%</span>
                      <MiniBtn onClick={() => updateInterval(i, "incline", 1)}>+</MiniBtn>
                    </div>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 mb-1">Duration</p>
                    <div className="flex items-center gap-1">
                      <MiniBtn onClick={() => updateInterval(i, "durationSec", -15)}>−</MiniBtn>
                      <span className="flex-1 text-xs font-bold tabular-nums">{formatSec(iv.durationSec)}</span>
                      <MiniBtn onClick={() => updateInterval(i, "durationSec", 15)}>+</MiniBtn>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <button onClick={addInterval} className="w-full mb-3 rounded-xl border border-dashed border-gray-600 py-2 text-xs text-gray-400 hover:border-blue-500 hover:text-blue-400 transition-colors">
            + Add interval
          </button>

          <div className="flex items-center justify-between mb-3">
            <p className="text-sm text-gray-400">Rounds</p>
            <div className="flex items-center gap-3">
              <MiniBtn onClick={() => setRounds((r) => Math.max(1, r - 1))}>−</MiniBtn>
              <span className="text-lg font-bold w-6 text-center">{rounds}</span>
              <MiniBtn onClick={() => setRounds((r) => r + 1)}>+</MiniBtn>
            </div>
          </div>

          <p className="text-xs text-gray-500 text-center mb-3">
            Total: {formatSec(totalTime)} · {intervals.length} intervals × {rounds} rounds
          </p>

          {/* How did it feel */}
          <div className="mb-3">
            <p className="text-xs text-gray-500 mb-1">How does it feel?</p>
            <p className="text-xs text-gray-600 mb-2">Your rating adjusts the default speed and incline for your next treadmill session.</p>
            <div className="grid grid-cols-4 gap-1">
              {INTENSITIES.map((opt) => (
                <button key={opt.value} type="button" onClick={() => setFelt(opt.value as 1 | 2 | 3 | 4)}
                  className={`rounded-lg border py-1.5 text-xs font-semibold transition-colors ${
                    felt === opt.value ? `${opt.border} ${opt.bg} ${opt.color}` : "border-gray-700 text-gray-500"
                  }`}>
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {saveError && <p className="mb-2 text-xs text-red-400 text-center">{saveError}</p>}

          <button onClick={logIntervals} disabled={saving} className="w-full rounded-xl bg-orange-500 py-3 text-sm font-semibold text-on-color hover:bg-orange-600 active:bg-orange-700 disabled:opacity-50 transition-colors">
            {saving ? "Saving…" : "Log Intervals ✓"}
          </button>
        </>
      )}
    </Card>
  );
}

function MiniBtn({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick}
      className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-700 bg-gray-800 text-sm font-bold text-white hover:bg-gray-700 transition-colors">
      {children}
    </button>
  );
}

// ── Cardio Exercise Card ──────────────────────────────────────────────────────
function CardioExerciseCard({ exercise, sessionId, existingLog, onLogUpdated }: Props) {
  const supabase = createClient();
  const [duration, setDuration] = useState(
    existingLog?.reps_per_set[0] ?? 20
  );
  const [intensity, setIntensity] = useState(
    existingLog?.weight_per_set[0] ?? 2
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const done = (existingLog?.sets_completed ?? 0) >= 1;

  const logCardio = async () => {
    setSaving(true);
    setSaveError("");

    if (existingLog) {
      const { data, error } = await supabase
        .from("exercise_logs")
        .update({ sets_completed: 1, reps_per_set: [duration], weight_per_set: [intensity] })
        .eq("id", existingLog.id)
        .select()
        .single();
      if (error) setSaveError("Failed to save.");
      else if (data) onLogUpdated(data);
    } else {
      const { data, error } = await supabase
        .from("exercise_logs")
        .insert({ session_id: sessionId, exercise_name: exercise.name, sets_completed: 1, reps_per_set: [duration], weight_per_set: [intensity] })
        .select()
        .single();
      if (error) setSaveError("Failed to save.");
      else if (data) onLogUpdated(data);
    }
    setSaving(false);
  };

  return (
    <Card className={done ? "border-green-700/40 bg-green-900/10" : "border-blue-700/30"}>
      {/* Header */}
      <div className="flex items-start justify-between mb-2">
        <div className="flex-1 mr-2">
          <p className="font-bold">{exercise.name}</p>
          <p className="text-xs text-blue-400 mt-0.5">Cardio</p>
          {exercise.coaching_note && (
            <p className="text-xs text-gray-500 italic mt-0.5">{exercise.coaching_note}</p>
          )}
        </div>
        {done && (
          <span className="shrink-0 text-sm font-mono font-semibold text-green-400">✓</span>
        )}
      </div>

      {/* Already logged — show summary */}
      {done && existingLog && (
        <p className="text-sm text-green-400 font-semibold text-center py-1">
          {existingLog.reps_per_set[0]} min · {intensityLabel(existingLog.weight_per_set[0])} ✓
        </p>
      )}

      {/* Log form */}
      {!done && (
        <>
          {/* Duration stepper */}
          <div className="mb-4">
            <p className="text-xs text-gray-500 mb-2">Duration (minutes)</p>
            <div className="flex items-center gap-3">
              <StepButton onClick={() => setDuration((d) => Math.max(5, d - 5))}>−</StepButton>
              <span className="flex-1 text-center text-2xl font-bold">{duration} min</span>
              <StepButton onClick={() => setDuration((d) => d + 5)}>+</StepButton>
            </div>
          </div>

          {/* Intensity picker */}
          <div className="mb-4">
            <p className="text-xs text-gray-500 mb-2">Intensity</p>
            <div className="grid grid-cols-3 gap-2">
              {INTENSITIES.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setIntensity(opt.value)}
                  className={`rounded-xl border py-2 text-sm font-semibold transition-colors ${
                    intensity === opt.value
                      ? `${opt.border} ${opt.bg} ${opt.color}`
                      : "border-gray-700 text-gray-400 hover:border-gray-500"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {saveError && <p className="mb-2 text-xs text-red-400 text-center">{saveError}</p>}

          <button
            onClick={logCardio}
            disabled={saving}
            className="w-full rounded-xl bg-blue-600 py-3 text-sm font-semibold text-on-color hover:bg-blue-700 active:bg-blue-800 disabled:opacity-50 transition-colors"
          >
            {saving ? "Saving…" : "Log Cardio ✓"}
          </button>
        </>
      )}
    </Card>
  );
}

// ── Lifting Exercise Card ─────────────────────────────────────────────────────
export default function ExerciseCard(props: Props) {
  const { exercise, sessionId, existingLog, onLogUpdated, onAddSet } = props;

  // Delegate to treadmill interval card or generic cardio card
  if (isTreadmillExercise(exercise.name)) {
    return <TreadmillIntervalCard {...props} />;
  }
  if (isCardioExercise(exercise.name)) {
    return <CardioExerciseCard {...props} />;
  }

  const supabase = createClient();

  const [weight, setWeight] = useState(existingLog?.weight_per_set.slice(-1)[0] ?? 45);
  const [weightInput, setWeightInput] = useState(String(existingLog?.weight_per_set.slice(-1)[0] ?? 45));
  const [reps, setReps] = useState(
    existingLog?.reps_per_set.slice(-1)[0] ?? parseInt(exercise.rep_range.split("-")[0]) ?? 10
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [showTimer, setShowTimer] = useState(false);
  const [restSeconds, setRestSeconds] = useState(0);
  const [restRun, setRestRun] = useState(0);              // new rest each logged set
  const [resumeRest, setResumeRest] = useState<ActiveRest | null>(null);
  const restKey = `${sessionId}:${exercise.name}`;

  // App reopened mid-rest: bring the running timer back.
  useEffect(() => {
    const r = loadActive(restKey);
    if (r) { setResumeRest(r); setRestSeconds(r.total); setShowTimer(true); }
    else clearStaleRestActivity();
  }, [restKey]);
  const [lastSessionNote, setLastSessionNote] = useState<string | null>(null);

  // On mount, fetch last logged weight/reps for this exercise from a previous session.
  // exercise_logs has no created_at — join through workout_sessions to order by started_at.
  useEffect(() => {
    if (existingLog) return; // already have data for this session — no need to look up history
    (async () => {
      console.log(`[ExerciseCard] Fetching last session data for: "${exercise.name}"`);

      // Step 1: get the IDs of recent completed sessions (excluding this one)
      const { data: recentSessions, error: sessErr } = await supabase
        .from("workout_sessions")
        .select("id")
        .neq("id", sessionId)
        .not("completed_at", "is", null)
        .order("started_at", { ascending: false })
        .limit(20);

      if (sessErr) {
        console.error(`[ExerciseCard] Session query error:`, sessErr.message);
        return;
      }

      console.log(`[ExerciseCard] Found ${recentSessions?.length ?? 0} recent sessions`);

      if (!recentSessions?.length) {
        setLastSessionNote("First time — give it a shot 💪");
        return;
      }

      const sessionIds = recentSessions.map((s) => s.id);

      // Step 2: find the most recent log for this exact exercise name in those sessions
      const { data: exactLogs, error: logErr } = await supabase
        .from("exercise_logs")
        .select("weight_per_set, reps_per_set, sets_completed, session_id, exercise_name")
        .eq("exercise_name", exercise.name)
        .in("session_id", sessionIds);
      // Most recent session first (sessionIds is ordered newest-first)
      const exactLog = sessionIds
        .map((sid) => exactLogs?.find((l) => l.session_id === sid && l.weight_per_set?.length))
        .find(Boolean) ?? null;

      if (logErr) {
        console.error(`[ExerciseCard] Log query error:`, logErr.message);
        return;
      }

      // Step 3: if no exact match, try fuzzy matching against all logged exercise names
      let lastLog = exactLog;
      let fuzzyMatchedName: string | null = null;

      if (!lastLog?.weight_per_set?.length) {
        const keyTerms = extractKeyTerms(exercise.name);
        if (keyTerms.length > 0) {
          const orFilter = keyTerms.map((t) => `exercise_name.ilike.%${t}%`).join(",");
          const { data: candidates } = await supabase
            .from("exercise_logs")
            .select("weight_per_set, reps_per_set, sets_completed, session_id, exercise_name")
            .in("session_id", sessionIds)
            .or(orFilter)
            .limit(60);

          if (candidates?.length) {
            const uniqueNames = Array.from(new Set(candidates.map((c) => c.exercise_name)));
            const bestName = findBestMatch(exercise.name, uniqueNames);
            if (bestName) {
              // Pick the candidate from the most recent session (sessionIds is ordered newest-first)
              const matches = candidates.filter((c) => c.exercise_name === bestName);
              const orderedMatch = sessionIds
                .map((sid) => matches.find((m) => m.session_id === sid))
                .find(Boolean);
              if (orderedMatch) {
                lastLog = orderedMatch;
                fuzzyMatchedName = bestName;
              }
            }
          }
        }
      }

      console.log(`[ExerciseCard] Last log for "${exercise.name}":`, lastLog, fuzzyMatchedName ? `(fuzzy: "${fuzzyMatchedName}")` : "");

      if (!lastLog || !lastLog.weight_per_set?.length) {
        setLastSessionNote("First time — give it a shot 💪");
        return;
      }

      // Heaviest set, not the final one: people often build up then back off
      const top = heaviestSet(lastLog.weight_per_set as number[], lastLog.reps_per_set as number[]);
      const lastWeight = top?.weight ?? 0;
      const lastReps = top?.reps ?? 0;
      const topRep = parseInt(exercise.rep_range.split("-")[1] ?? exercise.rep_range) || 0;

      if (lastWeight > 0) {
        setWeight(lastWeight);
        setWeightInput(String(lastWeight));

        // Nudge if they hit the top of their rep range
        const nudge = lastReps >= topRep && topRep > 0 ? " — ↑ Try adding 5 lbs today!" : "";
        const matchNote = fuzzyMatchedName ? ` (from "${fuzzyMatchedName}")` : "";
        setLastSessionNote(`Last time, heaviest set: ${lastWeight} lbs × ${lastReps} reps${nudge}${matchNote}`);
        console.log(`[ExerciseCard] Pre-filled weight: ${lastWeight}, reps: ${lastReps}`);
      }
      if (lastReps > 0) setReps(lastReps);
    })();
  }, []);

  const setsLogged = existingLog?.sets_completed ?? 0;
  const targetSets = exercise.sets;
  const done = setsLogged >= targetSets;

  const handleWeightChange = (val: string) => {
    setWeightInput(val);
    const num = parseFloat(val);
    if (!isNaN(num) && num >= 0) setWeight(num);
  };

  const handleWeightBlur = () => {
    const num = parseFloat(weightInput);
    if (isNaN(num) || num < 0) setWeightInput(String(weight));
    else { setWeight(num); setWeightInput(String(num)); }
  };

  const adjustWeight = (delta: number) => {
    const next = Math.max(0, +(weight + delta).toFixed(1));
    setWeight(next);
    setWeightInput(String(next));
  };

  const logSet = async () => {
    setSaving(true);
    setSaveError("");

    if (existingLog) {
      const { data, error } = await supabase
        .from("exercise_logs")
        .update({
          sets_completed: setsLogged + 1,
          reps_per_set: [...(existingLog.reps_per_set ?? []), reps],
          weight_per_set: [...(existingLog.weight_per_set ?? []), weight],
        })
        .eq("id", existingLog.id)
        .select()
        .single();
      if (error) setSaveError("Failed to save — check your connection.");
      else if (data) onLogUpdated(data);
    } else {
      const { data, error } = await supabase
        .from("exercise_logs")
        .insert({
          session_id: sessionId,
          exercise_name: exercise.name,
          sets_completed: 1,
          reps_per_set: [reps],
          weight_per_set: [weight],
        })
        .select()
        .single();
      if (error) setSaveError("Failed to save — check your connection.");
      else if (data) onLogUpdated(data);
    }

    setSaving(false);

    const newSetsLogged = setsLogged + 1;
    const rest = Math.min(exercise.rest_seconds ?? 90, MAX_REST);
    // A rest of 0 (circuits: straight on to the next exercise) starts no timer.
    if (newSetsLogged < targetSets && rest > 0) {
      setRestSeconds(rest);
      setResumeRest(null);
      setRestRun((n) => n + 1);
      setShowTimer(true);
    }
  };

  return (
    <Card className={done ? "border-green-700/40 bg-green-900/10" : ""}>
      {/* Header */}
      <div className="flex items-start justify-between mb-2">
        <div className="flex-1 mr-2">
          <p className="font-bold">{exercise.name}</p>
          <p className="text-xs text-gray-500 italic mt-0.5">{exercise.coaching_note}</p>
        </div>
        <span data-tour="set-count" className={`shrink-0 text-sm font-mono font-semibold ${done ? "text-green-400" : "text-orange-400"}`}>
          {setsLogged}/{targetSets}
        </span>
      </div>

      <p className="text-xs text-gray-500 mb-1">
        Target: {exercise.sets} × {exercise.rep_range} reps · {exercise.rest_seconds > 0 ? `${Math.min(exercise.rest_seconds, MAX_REST)}s rest` : "no rest, straight to the next"}
      </p>
      {lastSessionNote && (
        <p className="text-xs text-orange-400/70 mb-3">📊 {lastSessionNote}</p>
      )}

      {existingLog && existingLog.reps_per_set.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2">
          {existingLog.reps_per_set.map((r, i) => (
            <span key={i} className="rounded-lg bg-gray-800 px-2 py-1 text-xs text-gray-300">
              {existingLog.weight_per_set[i]} lbs × {r}
            </span>
          ))}
        </div>
      )}

      {showTimer && (
        <RestTimer key={restRun} seconds={restSeconds} storageKey={restKey} label={exercise.name} resume={resumeRest}
          onDismiss={() => { setShowTimer(false); setResumeRest(null); }} />
      )}

      {!done && !showTimer && (
        <>
          <div className="mb-3" data-tour="weight">
            <p className="text-xs text-gray-500 mb-2">Weight (lbs)</p>
            <div className="flex items-center gap-3">
              <StepButton onClick={() => adjustWeight(-5)}>−</StepButton>
              <input
                type="number"
                inputMode="decimal"
                value={weightInput}
                onChange={(e) => handleWeightChange(e.target.value)}
                onBlur={handleWeightBlur}
                className="w-20 rounded-xl border border-gray-600 bg-gray-800 py-2 text-center text-xl font-bold text-white focus:border-orange-500 focus:outline-none"
              />
              <StepButton onClick={() => adjustWeight(5)}>+</StepButton>
            </div>
          </div>

          <div className="mb-4">
            <p className="text-xs text-gray-500 mb-2">Reps</p>
            <div className="flex items-center gap-3">
              <StepButton onClick={() => setReps((r) => Math.max(1, r - 1))}>−</StepButton>
              <span className="w-20 text-center text-xl font-bold tabular-nums">{reps}</span>
              <StepButton onClick={() => setReps((r) => r + 1)}>+</StepButton>
            </div>
          </div>

          {saveError && <p className="mb-2 text-xs text-red-400 text-center">{saveError}</p>}

          <button
            data-tour="log-set"
            onClick={logSet}
            disabled={saving}
            className="w-full rounded-xl bg-orange-500 py-3 text-sm font-semibold text-on-color hover:bg-orange-600 active:bg-orange-700 disabled:opacity-50 transition-colors"
          >
            {saving ? "Saving…" : `Log Set ${setsLogged + 1}`}
          </button>
        </>
      )}

      {!done && showTimer && (
        <p className="text-xs text-center text-gray-600 mt-2">Complete your rest, then dismiss to log the next set</p>
      )}

      {done && (
        <div className="text-center py-1 space-y-2">
          <p className="text-sm text-green-400 font-semibold">All Sets Complete ✓</p>
          {onAddSet && (
            <button
              onClick={onAddSet}
              className="text-xs text-orange-400 hover:text-orange-300 underline underline-offset-2 transition-colors"
            >
              + Add Another Set
            </button>
          )}
        </div>
      )}
    </Card>
  );
}

function StepButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-12 w-12 items-center justify-center rounded-xl border border-gray-700 bg-gray-800 text-xl font-bold text-white hover:bg-gray-700 active:bg-gray-600 transition-colors"
    >
      {children}
    </button>
  );
}
