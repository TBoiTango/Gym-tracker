"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { Exercise, PlanDay, ExerciseLog } from "@/types";
import ExerciseCard from "@/components/workout/ExerciseCard";
import Button from "@/components/ui/Button";
import { MUSCLE_LABELS, exercisesForEquipment, type LibraryMuscle, type LibraryExercise } from "@/lib/exercise-library";
import { isCardioExercise, dayCategory } from "@/lib/exercise-classifier";
import {
  DndContext, closestCenter, PointerSensor, TouchSensor, useSensor, useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext, arrayMove, useSortable, verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import BackLink from "@/components/shell/BackLink";
import PageTour from "@/components/shell/PageTour";

interface WarmupExercise {
  name: string;
  duration: string;
  note: string;
}

interface Props {
  sessionId: string;
  planDay: PlanDay;
  existingLogs: ExerciseLog[];
}

export default function ActiveSession({ sessionId, planDay, existingLogs }: Props) {
  const router = useRouter();
  const supabase = createClient();

  // Each exercise slot gets a stable UUID at mount/creation time so React
  // never confuses two cards just because one was renamed via a swap.
  // (Using exercise.name as the key breaks when a swap returns a name that
  //  collides with an existing card, causing React to wipe the wrong card.)
  const [exercises, setExercises] = useState<(Exercise & { _key: string })[]>(
    () => planDay.exercises.map((ex) => ({ ...ex, _key: crypto.randomUUID() }))
  );
  const [logs, setLogs] = useState<ExerciseLog[]>(existingLogs);
  const [finishing, setFinishing] = useState(false);

  // Persist the exercise list to the session row whenever it changes (add, quick-add,
  // skip, reorder, add-set) so leaving and resuming the workout keeps everything.
  // Skip the very first render — the list already matches what's in the DB.
  const isFirstExerciseSync = useRef(true);
  useEffect(() => {
    if (isFirstExerciseSync.current) {
      isFirstExerciseSync.current = false;
      return;
    }
    supabase
      .from("workout_sessions")
      .update({ exercises_data: exercises })
      .eq("id", sessionId)
      .then(() => {});
  }, [exercises]);

  // Warmup
  const [warmup, setWarmup] = useState<WarmupExercise[] | null>(null);
  const [warmupLoading, setWarmupLoading] = useState(false);
  const [showWarmup, setShowWarmup] = useState(planDay.day_name !== "Free Session" && existingLogs.length === 0);

  useEffect(() => {
    if (!showWarmup || planDay.day_name === "Free Session") return;
    setWarmupLoading(true);
    fetch("/api/generate-warmup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ muscle_focus: planDay.muscle_focus, day_name: planDay.day_name }),
    })
      .then((r) => r.json())
      .then((d) => setWarmup(d.exercises ?? null))
      .catch(() => setWarmup(null))
      .finally(() => setWarmupLoading(false));
  }, []);

  // User equipment (fetched once) — used by the Quick Add "Other" library modal
  const [userEquipment, setUserEquipment] = useState<string[]>([]);
  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data: gym } = await supabase
        .from("user_gyms")
        .select("equipment_list")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      setUserEquipment((gym?.equipment_list as string[]) ?? []);
    })();
  }, []);

  // Quick Add "Other" modal state
  const [showOtherModal, setShowOtherModal] = useState(false);
  const [otherMuscle, setOtherMuscle] = useState<LibraryMuscle | null>(null);

  // Swap exercise state
  const [swappingIndex, setSwappingIndex] = useState<number | null>(null);
  const [quickAddLoading, setQuickAddLoading] = useState<string | null>(null); // muscle label being loaded
  const [quickAddedNames, setQuickAddedNames] = useState<Set<string>>(new Set());
  // Track all exercise names seen per slot (original + every swap) so we never repeat
  const [seenExercises, setSeenExercises] = useState<Map<number, string[]>>(
    () => new Map(planDay.exercises.map((ex, i) => [i, [ex.name]]))
  );

  const swapExercise = async (index: number) => {
    setSwappingIndex(index);
    try {
      // Fetch user equipment for context
      const { data: { session: authSession } } = await supabase.auth.getSession();
      let equipment: string[] = [];
      if (authSession) {
        const { data: userGym } = await supabase
          .from("user_gyms")
          .select("equipment_list")
          .eq("user_id", authSession.user.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        equipment = (userGym?.equipment_list as string[]) ?? [];
      }

      // Build exclusion list:
      // 1. Everything ever tried in this slot (prevents cycling back)
      // 2. Everything currently in OTHER slots (prevents duplicating an existing exercise)
      // 3. Everything already logged this session (prevents swapping to a completed exercise)
      const slotHistory = seenExercises.get(index) ?? [exercises[index].name];
      const otherSlotExercises = exercises.filter((_, i) => i !== index).map((e) => e.name);
      const loggedExercises = logs.map((l) => l.exercise_name);
      const seen = new Set<string>([...slotHistory, ...otherSlotExercises, ...loggedExercises]);
      const excludeExercises = Array.from(seen);

      const res = await fetch("/api/swap-exercise", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exerciseName: exercises[index].name,
          muscleFocus: planDay.muscle_focus || planDay.day_name,
          equipment,
          excludeExercises,
        }),
      });
      if (!res.ok) return;
      const newExercise = await res.json();

      // Safety check: if the API returned an exercise already in another slot,
      // the swap is invalid — log and bail rather than creating a duplicate name
      // (duplicate names with key={exercise.name} used to corrupt card state).
      setExercises((prev) => {
        const nameConflict = prev.some((ex, i) => i !== index && ex.name === newExercise.name);
        if (nameConflict) {
          console.error(`[swapExercise] ABORT — API returned "${newExercise.name}" which already exists in another slot. Ignoring swap.`);
          return prev;
        }

        console.log(`[swapExercise] BEFORE swap: exercises=[${prev.map((e) => e.name).join(", ")}], logs=[${logs.map((l) => `${l.exercise_name}(${l.sets_completed}sets)`).join(", ")}]`);

        const next = prev.map((ex, i) =>
          i === index
            ? { ...newExercise, _key: crypto.randomUUID() } // fresh stable key for the new card
            : ex                                             // all other slots untouched
        );

        console.log(`[swapExercise] AFTER  swap: exercises=[${next.map((e) => e.name).join(", ")}], swapped index=${index} ("${prev[index].name}" → "${newExercise.name}")`);
        return next;
      });

      // Record this new exercise name so it can't be suggested again for this slot
      setSeenExercises((prev) => {
        const next = new Map(prev);
        const existing = next.get(index) ?? [];
        next.set(index, [...existing, newExercise.name]);
        return next;
      });
    } finally {
      setSwappingIndex(null);
    }
  };

  // Day category — day_name is checked before muscle_focus, and "upper" wins
  // over chest/back mentions, so an Upper day whose focus reads "Chest, Back,
  // Shoulders & Arms" is never misread as a chest day.
  const sessionCategory = dayCategory(planDay.day_name, planDay.muscle_focus || "");

  // Quick Add groups — `muscle` is a CANONICAL category that the swap-exercise
  // API and its validation understand (chest, back, shoulders, biceps, triceps,
  // legs, abs and core). `subFocus` is an optional granular bias for the prompt.
  const quickAddGroups: { label: string; muscle: string; subFocus?: string }[] = (() => {
    switch (sessionCategory) {
      case "push":
        return [
          { label: "Chest", muscle: "chest" },
          { label: "Triceps", muscle: "triceps" },
          { label: "Shoulders", muscle: "shoulders" },
        ];
      case "pull":
        return [
          { label: "Back", muscle: "back" },
          { label: "Biceps", muscle: "biceps" },
          { label: "Rear Delts", muscle: "shoulders", subFocus: "rear deltoids" },
        ];
      case "legs":
        return [
          { label: "Quads", muscle: "legs", subFocus: "quadriceps" },
          { label: "Hamstrings", muscle: "legs", subFocus: "hamstrings" },
          { label: "Glutes", muscle: "legs", subFocus: "glutes" },
          { label: "Calves", muscle: "legs", subFocus: "calves" },
        ];
      case "upper":
        return [
          { label: "Chest", muscle: "chest" },
          { label: "Back", muscle: "back" },
          { label: "Shoulders", muscle: "shoulders" },
          { label: "Biceps", muscle: "biceps" },
          { label: "Triceps", muscle: "triceps" },
        ];
      default:
        return [
          { label: "Core", muscle: "abs and core" },
          { label: "Chest", muscle: "chest" },
          { label: "Back", muscle: "back" },
          { label: "Legs", muscle: "legs" },
        ];
    }
  })();

  const quickAdd = async (muscle: string, label: string, subFocus?: string) => {
    setQuickAddLoading(label);
    try {
      const { data: { session: authSession } } = await supabase.auth.getSession();
      let equipment: string[] = [];
      if (authSession) {
        const { data: userGym } = await supabase
          .from("user_gyms")
          .select("equipment_list")
          .eq("user_id", authSession.user.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        equipment = (userGym?.equipment_list as string[]) ?? [];
      }
      // Exclude all exercises already in the session so we don't double up
      const excludeExercises = exercises.map((e) => e.name);
      console.log(`[QuickAdd] muscle="${muscle}" subFocus="${subFocus ?? ""}" excluding:`, excludeExercises);
      const res = await fetch("/api/swap-exercise", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exerciseName: "",
          muscleFocus: muscle,
          subFocus,
          equipment,
          excludeExercises,
        }),
      });
      if (!res.ok) return;
      const newExercise = await res.json();

      // Save to user's exercise pool for this day type so it gets rotated in future sessions
      if (authSession) {
        await supabase.from("user_exercise_pool").upsert({
          user_id: authSession.user.id,
          day_type: planDay.day_name,
          exercise_name: newExercise.name,
          sets: newExercise.sets ?? 3,
          rep_range: newExercise.rep_range ?? "8-12",
          rest_seconds: newExercise.rest_seconds ?? 60,
          coaching_note: newExercise.coaching_note ?? "",
        }, { onConflict: "user_id,day_type,exercise_name" });
      }

      // Track this name so the log entry gets marked user_added: true
      setQuickAddedNames((prev) => new Set(prev).add(newExercise.name));
      insertExercise({ ...newExercise, _key: crypto.randomUUID() });
    } finally {
      setQuickAddLoading(null);
    }
  };

  // Insert a new exercise directly AFTER the last completed exercise (FIX 5.1),
  // so added work appears "up next" rather than buried at the bottom.
  const insertExercise = (ex: Exercise & { _key: string }) => {
    setExercises((prev) => {
      // Find index of the last exercise that has all its sets logged
      let lastCompleted = -1;
      for (let i = 0; i < prev.length; i++) {
        const log = logs.find((l) => l.exercise_name === prev[i].name);
        if ((log?.sets_completed ?? 0) >= prev[i].sets) lastCompleted = i;
      }
      const insertAt = lastCompleted + 1; // right after last completed (0 if none done)
      const next = [...prev];
      next.splice(insertAt, 0, ex);
      return next;
    });
  };

  // Add an exercise chosen from the static library (Quick Add → Other modal)
  const addLibraryExercise = async (libEx: LibraryExercise) => {
    const ex = {
      name: libEx.name,
      sets: libEx.defaultSets,
      rep_range: libEx.defaultReps,
      rest_seconds: 60,
      coaching_note: "",
      _key: crypto.randomUUID(),
    };
    // Persist to the per-day pool so it can rotate into future sessions
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      await supabase.from("user_exercise_pool").upsert({
        user_id: user.id,
        day_type: planDay.day_name,
        exercise_name: ex.name,
        sets: ex.sets,
        rep_range: ex.rep_range,
        rest_seconds: ex.rest_seconds,
        coaching_note: "",
      }, { onConflict: "user_id,day_type,exercise_name" });
    }
    setQuickAddedNames((prev) => new Set(prev).add(ex.name));
    insertExercise(ex);
    setShowOtherModal(false);
    setOtherMuscle(null);
  };

  // Cancel workout state — X out of the whole session with a reason.
  // The session is marked cancelled (never counts as completed, never shows
  // as "in progress" again) and the user is returned to the dashboard.
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const CANCEL_REASONS = ["Doing something else", "Not feeling it today", "Out of time", "Just because"];

  const cancelWorkout = async (reason: string) => {
    if (cancelling) return;
    setCancelling(true);
    const { error } = await supabase
      .from("workout_sessions")
      .update({
        session_type: "cancelled",
        cancelled_at: new Date().toISOString(),
        cancel_reason: reason,
      })
      .eq("id", sessionId);
    if (error) {
      // cancelled_at / cancel_reason columns may not exist yet (schema.sql not
      // re-run) — still mark the session cancelled so it doesn't linger.
      await supabase
        .from("workout_sessions")
        .update({ session_type: "cancelled" })
        .eq("id", sessionId);
    }
    router.push("/dashboard");
  };

  // Skip exercise state
  const [skipIndex, setSkipIndex] = useState<number | null>(null);
  const [blockedToast, setBlockedToast] = useState<string | null>(null);
  const SKIP_REASONS = ["Feeling sore", "No equipment", "Short on time", "Don't like it"];

  const confirmSkip = (reason: string) => {
    if (skipIndex === null) return;
    const removedAt = skipIndex;
    const skippedName = exercises[removedAt].name;

    setExercises((prev) => prev.filter((_, i) => i !== removedAt));
    // Shift seenExercises indices down to match the new exercise array positions
    setSeenExercises((prev) => {
      const next = new Map<number, string[]>();
      prev.forEach((val, key) => {
        if (key < removedAt) next.set(key, val);
        else if (key > removedAt) next.set(key - 1, val);
        // key === removedAt: dropped
      });
      return next;
    });
    setSkipIndex(null);

    // Record this skip so the generator learns to avoid exercises the user
    // consistently removes. Fire-and-forget — doesn't block the UI.
    recordSkipPreference(skippedName);
  };

  const recordSkipPreference = async (exerciseName: string) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    // Read current count, then increment
    const { data: existing } = await supabase
      .from("user_exercise_preferences")
      .select("skip_count")
      .eq("user_id", user.id)
      .eq("exercise_name", exerciseName)
      .maybeSingle();

    const newCount = (existing?.skip_count ?? 0) + 1;
    const nowBlocked = newCount >= 3;

    await supabase.from("user_exercise_preferences").upsert({
      user_id: user.id,
      exercise_name: exerciseName,
      skip_count: newCount,
      last_skipped_at: new Date().toISOString(),
      do_not_suggest: nowBlocked,
    }, { onConflict: "user_id,exercise_name" });

    if (nowBlocked) {
      setBlockedToast(`"${exerciseName}" won't be suggested again.`);
      setTimeout(() => setBlockedToast(null), 4000);
    }
  };

  // Drag-to-reorder sensors. TouchSensor with a 200ms hold so a tap on the
  // card's buttons doesn't start a drag — press-and-hold to drag on mobile.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setExercises((prev) => {
      const oldIndex = prev.findIndex((e) => e._key === active.id);
      const newIndex = prev.findIndex((e) => e._key === over.id);
      if (oldIndex === -1 || newIndex === -1) return prev;
      return arrayMove(prev, oldIndex, newIndex);
    });
  };

  // Add exercise modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState("");
  const [newSets, setNewSets] = useState(3);
  const [newRepRange, setNewRepRange] = useState("8-12");
  const [newRest, setNewRest] = useState(60);
  const [addPosition, setAddPosition] = useState<"next" | "end">("end");

  /** For the exercise that ends a circuit round (it has rest, the ones before it don't): the round's first exercise. */
  const circuitStart = (i: number): { key: string; name: string } | null => {
    if (!(exercises[i]?.rest_seconds > 0) || i === 0 || exercises[i - 1].rest_seconds !== 0) return null;
    let j = i - 1;
    while (j > 0 && exercises[j - 1].rest_seconds === 0) j--;
    return { key: exercises[j]._key, name: exercises[j].name };
  };

  const updateLog = (log: ExerciseLog) => {
    // Circuits (exercises with no rest): after a set, move on to the next exercise.
    const before = logs.find((l) => l.id === log.id || l.exercise_name === log.exercise_name)?.sets_completed ?? 0;
    const i = exercises.findIndex((e) => e.name === log.exercise_name);
    if (log.sets_completed > before && i >= 0 && exercises[i].rest_seconds === 0 && i + 1 < exercises.length) {
      const next = exercises[i + 1]._key;
      setTimeout(() => document.getElementById(`ex-${next}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
    }
    setLogs((prev) => {
      const idx = prev.findIndex((l) => l.id === log.id);
      if (idx === -1) return [...prev, log];
      const next = [...prev];
      next[idx] = log;
      return next;
    });
    // If this exercise was quick-added this session, flag the log row in DB
    if (log.exercise_name && quickAddedNames.has(log.exercise_name)) {
      supabase
        .from("exercise_logs")
        .update({ user_added: true })
        .eq("id", log.id)
        .then(() => {});
    }
  };

  // Add one more set to an exercise
  const addSetToExercise = (index: number) => {
    setExercises((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], sets: next[index].sets + 1 };
      return next;
    });
  };

  // Find the first incomplete exercise index (for "insert next" position)
  const firstIncompleteIndex = () => {
    for (let i = 0; i < exercises.length; i++) {
      const log = logs.find((l) => l.exercise_name === exercises[i].name);
      const done = (log?.sets_completed ?? 0) >= exercises[i].sets;
      if (!done) return i;
    }
    return exercises.length; // all done, append at end
  };

  // Canonical muscle groups this day type covers — used to warn on mismatched manual adds.
  // On upper days ALL upper-body groups are allowed, so nothing upper-related warns.
  const dayMuscles = (() => {
    switch (sessionCategory) {
      case "push":  return ["chest", "shoulders", "triceps"];
      case "pull":  return ["back", "biceps", "shoulders"];
      case "legs":  return ["legs"];
      case "upper": return ["chest", "back", "shoulders", "biceps", "triceps"];
      default:      return []; // unknown / full body — no warning
    }
  })();

  // Live warning if the typed exercise targets a muscle group outside this day
  const typedMuscleMismatch = (() => {
    if (!newName.trim() || dayMuscles.length === 0) return null;
    const inferred = inferMuscleGroupClient(newName.trim());
    if (inferred === "unknown" || inferred === "abs and core") return null; // allow core anywhere
    if (!dayMuscles.includes(inferred)) return inferred;
    return null;
  })();

  const confirmAddExercise = () => {
    if (!newName.trim()) return;
    const ex = {
      name: newName.trim(),
      sets: newSets,
      rep_range: newRepRange,
      rest_seconds: newRest,
      coaching_note: "",
      _key: crypto.randomUUID(),
    };
    setExercises((prev) => {
      const next = [...prev];
      if (addPosition === "next") {
        const insertAt = firstIncompleteIndex();
        next.splice(insertAt, 0, ex);
      } else {
        next.push(ex);
      }
      return next;
    });
    // Reset form
    setNewName("");
    setNewSets(3);
    setNewRepRange("8-12");
    setNewRest(60);
    setAddPosition("end");
    setShowAddModal(false);
  };

  const finishWorkout = async () => {
    if (finishing) return;
    setFinishing(true);
    await supabase
      .from("workout_sessions")
      .update({ completed_at: new Date().toISOString() })
      .eq("id", sessionId);
    router.push(`/workout/${sessionId}/summary`);
  };

  // Cancel Workout modal — rendered from both the warmup screen and the main
  // session view, so the user can X out at any point.
  const cancelModal = showCancelModal ? (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60" onClick={() => setShowCancelModal(false)}>
      <div
        className="w-full max-w-lg rounded-t-2xl bg-gray-900 border border-gray-700 p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold">Cancel Workout</h2>
            <p className="text-sm text-gray-400 mt-0.5">{planDay.day_name} — this session won&apos;t count toward your week</p>
          </div>
          <button onClick={() => setShowCancelModal(false)} className="text-gray-500 hover:text-white text-xl">✕</button>
        </div>
        <p className="text-sm text-gray-400">No problem — what&apos;s the reason?</p>
        <div className="space-y-2">
          {CANCEL_REASONS.map((reason) => (
            <button
              key={reason}
              onClick={() => cancelWorkout(reason)}
              disabled={cancelling}
              className="w-full rounded-xl border border-gray-700 bg-gray-800 px-4 py-3 text-left text-sm text-gray-300 hover:border-orange-500 hover:text-white disabled:opacity-50 transition-colors"
            >
              {cancelling ? "Cancelling…" : reason}
            </button>
          ))}
        </div>
        <button
          onClick={() => setShowCancelModal(false)}
          className="w-full text-sm text-gray-500 hover:text-gray-300 py-1 transition-colors"
        >
          Never Mind, Keep Going
        </button>
      </div>
    </div>
  ) : null;

  // Warmup screen
  if (showWarmup) {
    return (
      <main className="mx-auto max-w-lg px-4 py-6">
        <div className="mb-6 flex items-start justify-between">
          <div>
            <h1 className="text-xl font-bold">Warmup 🔥</h1>
            <p className="text-sm text-gray-400">{planDay.day_name} · ~5 minutes</p>
          </div>
          <button
            onClick={() => setShowCancelModal(true)}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-800 text-gray-500 hover:bg-red-900/60 hover:text-red-400 transition-colors"
            title="Cancel workout"
            aria-label="Cancel workout"
          >✕</button>
        </div>

        {warmupLoading && (
          <div className="space-y-3">
            {[1,2,3,4,5].map((i) => (
              <div key={i} className="h-20 rounded-xl bg-gray-800 animate-pulse" />
            ))}
          </div>
        )}

        {!warmupLoading && warmup && (
          <div className="space-y-3 mb-8">
            {warmup.map((ex, i) => (
              <div key={i} className="rounded-xl border border-gray-700 bg-gray-900 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{ex.name}</p>
                    <p className="text-sm text-orange-400 mt-0.5">{ex.duration}</p>
                    <p className="text-xs text-gray-500 mt-1 italic">{ex.note}</p>
                  </div>
                  <span className="shrink-0 text-xs text-gray-600 font-mono">{i + 1}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {!warmupLoading && !warmup && (
          <p className="text-sm text-gray-500 mb-8">Could not load warmup. You can skip it and go straight to the workout.</p>
        )}

        <div className="space-y-3">
          <Button onClick={() => setShowWarmup(false)} className="w-full text-lg py-4">
            Start Workout 💪
          </Button>
          <button
            onClick={() => setShowWarmup(false)}
            className="w-full text-sm text-gray-500 hover:text-gray-300 py-2 transition-colors"
          >
            Skip Warmup
          </button>
        </div>

        {cancelModal}
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-lg px-4 py-6">
      {/* Nav out — logged sets are saved automatically, so you can leave and come back */}
      <div className="mb-4 flex items-center gap-4 text-sm">
        <BackLink fallback={"/dashboard"} className="text-gray-500 hover:text-gray-300 transition-colors" />
        <Link href="/workout/history" className="text-gray-500 hover:text-gray-300 transition-colors">History</Link>
        <span className="ml-auto text-xs text-gray-600">Progress saved automatically</span>
        <button
          onClick={() => setShowCancelModal(true)}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gray-800 text-gray-500 hover:bg-red-900/60 hover:text-red-400 transition-colors text-xs"
          title="Cancel workout"
          aria-label="Cancel workout"
        >✕</button>
      </div>

      {/* Toast: exercise permanently blocked after 3 skips */}
      {blockedToast && (
        <div className="mb-3 rounded-xl border border-orange-500/40 bg-orange-500/10 px-4 py-2 text-sm text-orange-300">
          🚫 {blockedToast}
        </div>
      )}

      <div className="mb-6">
        <h1 className="text-xl font-bold">{planDay.day_name}</h1>
        <p className="text-sm text-gray-400">{planDay.muscle_focus}</p>
      </div>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={exercises.map((e) => e._key)} strategy={verticalListSortingStrategy}>
          <div className="space-y-4 mb-6">
            {exercises.map((exercise, i) => (
              <SortableExerciseItem
                key={exercise._key}
                exercise={exercise}
                log={logs.find((l) => l.exercise_name === exercise.name)}
                sessionId={sessionId}
                swapping={swappingIndex === i}
                onLogUpdated={updateLog}
                roundStart={circuitStart(i)}
                onAddSet={() => addSetToExercise(i)}
                onSwap={() => swapExercise(i)}
                onSkip={() => setSkipIndex(i)}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      {/* Quick Add — hidden entirely during a pure-cardio session (FIX 5.2) */}
      {exercises.length > 0 && exercises.every((ex) => isCardioExercise(ex.name)) ? null : (
      <div className="mb-4" data-tour="quick-add">
        <p className="text-xs text-gray-500 mb-2">Quick Add</p>
        <div className="flex flex-wrap items-center gap-2">
          {quickAddGroups.map(({ label, muscle, subFocus }) => (
            <button
              key={label}
              onClick={() => quickAdd(muscle, label, subFocus)}
              disabled={quickAddLoading !== null}
              className="rounded-full border border-gray-700 bg-gray-800 px-3 py-1.5 text-xs font-semibold text-gray-300 hover:border-orange-500 hover:text-orange-400 disabled:opacity-50 transition-colors"
            >
              {quickAddLoading === label ? "Adding…" : `+ ${label}`}
            </button>
          ))}
          {/* Secondary "Other" — opens the full muscle library modal */}
          <button
            onClick={() => { setShowOtherModal(true); setOtherMuscle(null); }}
            className="rounded-full border border-dashed border-gray-700 px-3 py-1.5 text-xs text-gray-500 hover:border-gray-500 hover:text-gray-300 transition-colors"
          >
            Other…
          </button>
        </div>
      </div>
      )}

      {/* Add Exercise button */}
      <button
        onClick={() => setShowAddModal(true)}
        className="w-full mb-4 rounded-xl border border-dashed border-gray-600 py-3 text-sm text-gray-400 hover:border-orange-500 hover:text-orange-400 transition-colors"
      >
        + Add Exercise
      </button>

      <div data-tour="finish">
        <Button onClick={finishWorkout} loading={finishing} className="w-full text-lg py-4">
          Finish Workout ✅
        </Button>
      </div>

      <PageTour id="session" steps={[
        { target: "weight", title: "Enter Weight and Reps", body: "Set the weight with − and + or type it in, then set the reps you did. Your last session's numbers show above when there are any." },
        { target: "log-set", title: "Log Each Set", body: "Tap after every set. A rest timer starts; in the iPhone app it also counts down on your Lock Screen and alerts you when rest is over." },
        { target: "set-count", title: "Sets Done", body: "Sets logged against the target. The card turns green when the exercise is complete." },
        { target: "change", title: "Change or Skip", body: "Change Exercise swaps in an alternative for the same muscles. The ✕ on the card skips it." },
        { target: "drag", title: "Reorder", body: "Hold and drag the handle to do exercises in a different order, for example when a machine is busy." },
        { target: "quick-add", title: "Add More", body: "Add an extra exercise for a muscle group, or pick one from the full list." },
        { target: "finish", title: "Finish Workout", body: "Saves the session to your history and stats. Sets are saved as you go, so you can leave and come back." },
      ]} />

      {/* Cancel Workout Modal */}
      {cancelModal}

      {/* Skip Exercise Modal */}
      {skipIndex !== null && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60" onClick={() => setSkipIndex(null)}>
          <div
            className="w-full max-w-lg rounded-t-2xl bg-gray-900 border border-gray-700 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">Skip Exercise</h2>
                <p className="text-sm text-gray-400 mt-0.5">{exercises[skipIndex]?.name}</p>
              </div>
              <button onClick={() => setSkipIndex(null)} className="text-gray-500 hover:text-white text-xl">✕</button>
            </div>
            <p className="text-sm text-gray-400">Why are you skipping this one?</p>
            <div className="space-y-2">
              {SKIP_REASONS.map((reason) => (
                <button
                  key={reason}
                  onClick={() => confirmSkip(reason)}
                  className="w-full rounded-xl border border-gray-700 bg-gray-800 px-4 py-3 text-left text-sm text-gray-300 hover:border-orange-500 hover:text-white transition-colors"
                >
                  {reason}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Add Exercise Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60" onClick={() => setShowAddModal(false)}>
          <div
            className="w-full max-w-lg rounded-t-2xl bg-gray-900 border border-gray-700 p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Add Exercise</h2>
              <button onClick={() => setShowAddModal(false)} className="text-gray-500 hover:text-white text-xl">✕</button>
            </div>

            {/* Exercise name */}
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Exercise Name</label>
              <input
                type="text"
                placeholder="e.g. Low Cable Crossover"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full rounded-xl border border-gray-600 bg-gray-800 px-4 py-3 text-white placeholder-gray-600 focus:border-orange-500 focus:outline-none"
                autoFocus
              />
              {typedMuscleMismatch && (
                <p className="mt-2 text-xs text-yellow-400">
                  ⚠ This looks like a <span className="font-semibold capitalize">{typedMuscleMismatch}</span> exercise, which is outside today's {planDay.day_name}. Add anyway?
                </p>
              )}
            </div>

            {/* Sets */}
            <div>
              <label className="text-xs text-gray-500 mb-2 block">Sets</label>
              <div className="flex items-center gap-4">
                <StepBtn onClick={() => setNewSets((s) => Math.max(1, s - 1))}>−</StepBtn>
                <span className="w-12 text-center text-xl font-bold">{newSets}</span>
                <StepBtn onClick={() => setNewSets((s) => s + 1)}>+</StepBtn>
              </div>
            </div>

            {/* Rep range */}
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Rep Range</label>
              <input
                type="text"
                placeholder="e.g. 10-12"
                value={newRepRange}
                onChange={(e) => setNewRepRange(e.target.value)}
                className="w-full rounded-xl border border-gray-600 bg-gray-800 px-4 py-3 text-white placeholder-gray-600 focus:border-orange-500 focus:outline-none"
              />
            </div>

            {/* Rest */}
            <div>
              <label className="text-xs text-gray-500 mb-2 block">Rest (seconds)</label>
              <div className="flex items-center gap-4">
                <StepBtn onClick={() => setNewRest((r) => Math.max(15, r - 15))}>−</StepBtn>
                <span className="w-12 text-center text-xl font-bold">{newRest}s</span>
                <StepBtn onClick={() => setNewRest((r) => Math.min(90, r + 15))}>+</StepBtn>
              </div>
            </div>

            {/* Position */}
            <div>
              <label className="text-xs text-gray-500 mb-2 block">Where to add it?</label>
              <div className="grid grid-cols-2 gap-2">
                {([{ val: "next", label: "Up Next", note: "After Current Exercise" }, { val: "end", label: "At the End", note: "After All Exercises" }] as const).map((opt) => (
                  <button
                    key={opt.val}
                    onClick={() => setAddPosition(opt.val)}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      addPosition === opt.val
                        ? "border-orange-500 bg-orange-500/10 text-white"
                        : "border-gray-700 bg-gray-800 text-gray-400"
                    }`}
                  >
                    <p className="font-semibold text-sm">{opt.label}</p>
                    <p className="text-xs opacity-60 mt-0.5">{opt.note}</p>
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={confirmAddExercise}
              disabled={!newName.trim()}
              className="w-full rounded-xl bg-orange-500 py-3 font-semibold text-on-color hover:bg-orange-600 disabled:opacity-40 transition-colors"
            >
              Add to Workout
            </button>
          </div>
        </div>
      )}

      {/* Quick Add "Other" — full muscle library modal */}
      {showOtherModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60" onClick={() => setShowOtherModal(false)}>
          <div
            className="w-full max-w-lg rounded-t-2xl bg-gray-900 border border-gray-700 p-6 max-h-[80vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                {otherMuscle && (
                  <button onClick={() => setOtherMuscle(null)} className="text-gray-500 hover:text-white text-sm">←</button>
                )}
                <h2 className="text-lg font-bold">
                  {otherMuscle ? MUSCLE_LABELS.find((m) => m.id === otherMuscle)?.label : "Add Any Exercise"}
                </h2>
              </div>
              <button onClick={() => setShowOtherModal(false)} className="text-gray-500 hover:text-white text-xl">✕</button>
            </div>

            {/* Step 1: pick a muscle group */}
            {!otherMuscle && (
              <div className="grid grid-cols-2 gap-2">
                {MUSCLE_LABELS.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setOtherMuscle(m.id)}
                    className="rounded-xl border border-gray-700 bg-gray-800 px-4 py-4 text-left text-sm font-semibold text-gray-200 hover:border-orange-500 hover:text-orange-400 transition-colors"
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            )}

            {/* Step 2: pick an exercise from that muscle group */}
            {otherMuscle && (() => {
              const list = exercisesForEquipment(otherMuscle, userEquipment);
              const dayAllows = dayMuscles.length === 0 || dayMuscles.includes(otherMuscle) || otherMuscle === "abs and core";
              return (
                <div className="space-y-2">
                  {!dayAllows && (
                    <p className="text-xs text-yellow-400 mb-2">This targets a different muscle group than today&apos;s session.</p>
                  )}
                  {list.length === 0 && (
                    <p className="text-sm text-gray-500">No exercises available with your saved equipment for this group.</p>
                  )}
                  {list.map((ex) => (
                    <button
                      key={ex.name}
                      onClick={() => addLibraryExercise(ex)}
                      className="w-full flex items-center justify-between rounded-xl border border-gray-700 bg-gray-800 px-4 py-3 text-left hover:border-orange-500 transition-colors"
                    >
                      <span className="text-sm font-medium text-gray-200">{ex.name}</span>
                      <span className="text-xs text-gray-500">{ex.defaultSets} × {ex.defaultReps}</span>
                    </button>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </main>
  );
}

// A single draggable exercise row. The grip handle (⠿) on the left starts the
// drag; press-and-hold on touch. The card buttons stay fully tappable.
function SortableExerciseItem({
  exercise, log, sessionId, swapping, onLogUpdated, onAddSet, onSwap, onSkip, roundStart,
}: {
  exercise: Exercise & { _key: string };
  /** Last exercise of a circuit round: the first one, to go back to after the rest. */
  roundStart?: { key: string; name: string } | null;
  log?: ExerciseLog;
  sessionId: string;
  swapping: boolean;
  onLogUpdated: (l: ExerciseLog) => void;
  onAddSet: () => void;
  onSwap: () => void;
  onSkip: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: exercise._key });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
    zIndex: isDragging ? 20 : undefined,
  };

  return (
    <div ref={setNodeRef} style={style} className="relative scroll-mt-20" id={`ex-${exercise._key}`}>
      {/* Drag handle */}
      <button
        {...attributes}
        {...listeners}
        className="absolute -left-1 top-1/2 -translate-y-1/2 z-10 flex h-8 w-6 items-center justify-center rounded bg-gray-800 text-gray-500 hover:text-white cursor-grab active:cursor-grabbing touch-none"
        title="Drag to reorder"
        data-tour="drag"
        aria-label={`Reorder ${exercise.name}`}
      >
        ⠿
      </button>

      {/* Skip button */}
      <div className="absolute -right-1 -top-1 z-10" data-tour="skip">
        <button
          onClick={onSkip}
          className="flex h-6 w-6 items-center justify-center rounded-full bg-gray-800 text-gray-500 hover:bg-red-900/60 hover:text-red-400 transition-colors text-xs"
          title="Skip exercise"
        >✕</button>
      </div>

      <div className="pl-7">
        <ExerciseCard
          exercise={exercise}
          sessionId={sessionId}
          existingLog={log}
          onLogUpdated={onLogUpdated}
          onAddSet={onAddSet}
        />
        <button
          data-tour="change"
          onClick={onSwap}
          disabled={swapping}
          className="mt-1 w-full text-xs text-gray-600 hover:text-orange-400 transition-colors py-1 disabled:opacity-50"
        >
          {swapping ? "Finding alternative…" : "↻ Change Exercise"}
        </button>
        {roundStart && (log?.sets_completed ?? 0) > 0 && (log?.sets_completed ?? 0) < exercise.sets && (
          <button
            onClick={() => document.getElementById(`ex-${roundStart.key}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className="mt-1 w-full rounded-xl border border-accent-500/40 py-2.5 text-sm font-semibold text-accent-400 hover:bg-accent-500/10"
          >
            ↑ Next Round: {roundStart.name}
          </button>
        )}
      </div>
    </div>
  );
}

function StepBtn({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-10 w-10 items-center justify-center rounded-xl border border-gray-700 bg-gray-800 text-xl font-bold text-white hover:bg-gray-700 transition-colors"
    >
      {children}
    </button>
  );
}

// Client-side muscle group inference — mirrors the server logic in swap-exercise.
// Returns a canonical group or "unknown".
function inferMuscleGroupClient(name: string): string {
  const n = name.toLowerCase();
  if (/\bab\b|abdominal|core|crunch|sit.?up|leg raise|oblique|hollow|dead bug|pallof|woodchop|plank|copenhagen/.test(n)) return "abs and core";
  if (/chest|bench|fly|pec|push.?up/.test(n)) return "chest";
  if (/bicep|preacher|hammer curl/.test(n)) return "biceps";
  if (/tricep|skull|pushdown|overhead ext/.test(n)) return "triceps";
  if (/shoulder|delt|lateral raise|front raise|face pull|upright row|overhead press|military press/.test(n)) return "shoulders";
  if (/back|bent.?over|\brow\b|lat\b|pulldown|deadlift|shrug|rhomboid|pull.?up|chin.?up/.test(n)) return "back";
  if (/squat|leg press|lunge|quad|hamstring|glute|hip thrust|rdl|romanian|leg curl|leg ext|calf|nordic/.test(n)) return "legs";
  if (/\bcurl\b/.test(n)) return "biceps"; // generic curl after leg curl ruled out
  return "unknown";
}
