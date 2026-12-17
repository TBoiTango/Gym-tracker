"use server";
// Server actions for the training plan. Every action runs as the signed-in
// user through RLS, validates its input, and records a history event for any
// change to a planned workout. Completed workouts are never moved or rewritten.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import { getTemplate } from "@/lib/templates/la-quinta-2027";
import { buildPlanRows, extendPlanRows } from "@/lib/templates/build";
import { hasActivePlan, insertPlanRows } from "@/lib/plan/create";
import { templateWeeksStatus } from "@/lib/plan/server";
import { addDays, daysBetween, isValidISODate, mondayOf, todayIn } from "@/lib/plan/dates";
import { adaptWorkout, blockLength, overlaps, parseBlock, snapshot, type BlockSettings, type Snapshot } from "@/lib/plan/blocks";
import { milesToMetres } from "@/lib/units";
import { parseStrengthEdit, parseSwimEdit } from "@/lib/plan/steps-edit";
import { swimTotal } from "@/lib/plan/swim";

const DISCIPLINES = ["swim", "bike", "run", "strength", "brick", "recovery", "other"] as const;
const STATUSES = ["planned", "completed", "partial", "skipped"] as const;

async function auth() {
  const supabase = createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v.trim() : "";
};
const num = (f: FormData, k: string): number | null => {
  const v = str(f, k);
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

function done(path = "/plan") {
  revalidatePath("/plan", "layout");
  revalidatePath("/dashboard");
  if (path) redirect(path);
}

async function logEvent(
  supabase: ReturnType<typeof createServerClient>, userId: string, id: string,
  kind: "created" | "moved" | "edited" | "status" | "deleted", detail: Record<string, unknown>
) {
  await supabase.from("planned_workout_events").insert({ planned_workout_id: id, user_id: userId, kind, detail });
}

// ── Plan lifecycle ──────────────────────────────────────────────────────────

export async function createPlanFromTemplate(formData: FormData) {
  const { supabase, user } = await auth();
  const template = getTemplate(str(formData, "template_key"));
  const start = str(formData, "start_date");
  if (!template || !isValidISODate(start)) throw new Error("Choose a template and a valid start date.");

  if (await hasActivePlan(supabase, user.id)) throw new Error("You already have an active plan. Archive it first.");
  const result = await insertPlanRows(supabase, user.id, buildPlanRows(template, start));
  if ("error" in result) throw new Error(result.error);
  done("/plan");
}

export async function updatePlanSettings(planId: string, formData: FormData) {
  const { supabase, user } = await auth();
  const { data: plan } = await supabase
    .from("training_plans").select("id, start_date").eq("id", planId).eq("user_id", user.id).single();
  if (!plan) throw new Error("Plan not found");

  const name = str(formData, "name");
  const start = str(formData, "start_date");
  const raceDate = str(formData, "race_date");
  const update: Record<string, unknown> = {
    name: name || "Training plan",
    race_name: str(formData, "race_name") || null,
    race_date: isValidISODate(raceDate) ? raceDate : null,
    race_date_provisional: formData.get("race_date_provisional") === "on",
    updated_at: new Date().toISOString(),
  };

  // Moving the start date shifts only unfinished workouts; history stays put.
  if (isValidISODate(start) && start !== plan.start_date) {
    const delta = daysBetween(plan.start_date, start);
    const { error } = await supabase.rpc("plan_shift_from", { p_plan: planId, p_from: "1900-01-01", p_days: delta });
    if (error) throw new Error(error.message);
    update.start_date = start;
    update.week_override = null;
    update.week_override_from = null;
  }

  const { error } = await supabase.from("training_plans").update(update).eq("id", planId).eq("user_id", user.id);
  if (error) throw new Error(error.message);
  done("/plan/settings?saved=1");
}

export async function setPlanPaused(planId: string, paused: boolean) {
  const { supabase, user } = await auth();
  await supabase.from("training_plans")
    .update({ status: paused ? "paused" : "active", paused_at: paused ? new Date().toISOString() : null, updated_at: new Date().toISOString() })
    .eq("id", planId).eq("user_id", user.id);
  done("/plan/settings");
}

export async function setCurrentWeek(planId: string, formData: FormData) {
  const { supabase, user } = await auth();
  const week = num(formData, "week");
  const tz = str(formData, "tz") || "America/Los_Angeles";
  await supabase.from("training_plans")
    .update({
      week_override: week && week >= 1 ? Math.round(week) : null,
      week_override_from: week && week >= 1 ? mondayOf(todayIn(tz)) : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", planId).eq("user_id", user.id);
  done("/plan/settings?saved=1");
}

export async function repeatWeek(planId: string, weekStart: string) {
  const { supabase } = await auth();
  if (!isValidISODate(weekStart)) throw new Error("Invalid week");
  const { error } = await supabase.rpc("plan_repeat_week", { p_plan: planId, p_week_start: mondayOf(weekStart) });
  if (error) throw new Error(error.message);
  done(`/plan?d=${mondayOf(weekStart)}`);
}

export async function shiftPlan(planId: string, formData: FormData) {
  const { supabase } = await auth();
  const from = str(formData, "from");
  const days = Number(str(formData, "days"));
  if (!isValidISODate(from) || !Number.isInteger(days) || days === 0 || Math.abs(days) > 120) {
    throw new Error("Pick a date and a number of days between -120 and 120.");
  }
  const { error } = await supabase.rpc("plan_shift_from", { p_plan: planId, p_from: from, p_days: days });
  if (error) throw new Error(error.message);
  done(`/plan?d=${from}`);
}

export async function archivePlan(planId: string) {
  const { supabase, user } = await auth();
  await supabase.from("training_plans")
    .update({ status: "archived", updated_at: new Date().toISOString() })
    .eq("id", planId).eq("user_id", user.id);
  done("/plan");
}

// ── Individual workouts ─────────────────────────────────────────────────────

async function ownWorkout(supabase: ReturnType<typeof createServerClient>, userId: string, id: string) {
  const { data } = await supabase
    .from("planned_workouts").select("id, status, scheduled_date, discipline, steps, title, plan_id, distance_m")
    .eq("id", id).eq("user_id", userId).single();
  if (!data) throw new Error("Workout not found");
  return data;
}

export async function setWorkoutStatus(id: string, status: string) {
  const { supabase, user } = await auth();
  if (!(STATUSES as readonly string[]).includes(status)) throw new Error("Invalid status");
  const w = await ownWorkout(supabase, user.id, id);
  await supabase.from("planned_workouts")
    .update({ status, status_changed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", id);
  await logEvent(supabase, user.id, id, "status", { from: w.status, to: status });
  done(`/plan/workout/${id}`);
}

export async function moveWorkout(id: string, formData: FormData) {
  const { supabase, user } = await auth();
  const to = str(formData, "date");
  if (!isValidISODate(to)) throw new Error("Pick a valid date");
  const w = await ownWorkout(supabase, user.id, id);
  if (w.status === "completed") throw new Error("Completed workouts stay on the day they were done.");
  if (to === w.scheduled_date) return done(`/plan/workout/${id}`);
  await supabase.from("planned_workouts").update({ scheduled_date: to, updated_at: new Date().toISOString() }).eq("id", id);
  await logEvent(supabase, user.id, id, "moved", { from: w.scheduled_date, to });
  done(`/plan/workout/${id}`);
}

function readTargets(formData: FormData, discipline: string, units: string) {
  const durationMin = num(formData, "duration_min");
  const distance = num(formData, "distance");
  let distance_m: number | null = null;
  if (distance != null) {
    if (discipline === "swim") distance_m = Math.round(distance); // planned swims are in metres
    else distance_m = units === "imperial" ? milesToMetres(distance) : distance * 1000;
  }
  return {
    duration_s: durationMin != null ? Math.round(durationMin * 60) : null,
    distance_m,
    intensity: str(formData, "intensity") || null,
    instructions: str(formData, "instructions") || null,
    required: formData.get("required") === "on",
  };
}

export async function updateWorkout(id: string, formData: FormData) {
  const { supabase, user } = await auth();
  const w = await ownWorkout(supabase, user.id, id);
  const discipline = str(formData, "discipline");
  if (!(DISCIPLINES as readonly string[]).includes(discipline)) throw new Error("Invalid discipline");
  const fields = {
    title: str(formData, "title") || w.title,
    discipline,
    ...readTargets(formData, discipline, str(formData, "units")),
    updated_at: new Date().toISOString(),
  };
  // A swim's structured sets no longer match a hand-edited distance — drop them.
  const steps = w.steps as { kind?: string } | null;
  const update: Record<string, unknown> = { ...fields };
  if (steps?.kind === "swim" && (discipline !== "swim" || fields.distance_m !== w.distance_m)) update.steps = null;
  if (steps?.kind === "strength" && discipline !== "strength") update.steps = null;

  const { error } = await supabase.from("planned_workouts").update(update).eq("id", id);
  if (error) throw new Error(error.message);
  await logEvent(supabase, user.id, id, "edited", { fields: Object.keys(fields) });
  done(`/plan/workout/${id}`);
}

export async function deleteWorkout(id: string) {
  const { supabase, user } = await auth();
  const w = await ownWorkout(supabase, user.id, id);
  if (w.status === "completed") throw new Error("Completed workouts can't be deleted from the plan.");
  await supabase.from("planned_workouts").delete().eq("id", id);
  done(`/plan?d=${w.scheduled_date}`);
}

export async function addWorkout(formData: FormData) {
  const { supabase, user } = await auth();
  const date = str(formData, "date");
  const discipline = str(formData, "discipline");
  const title = str(formData, "title");
  if (!isValidISODate(date)) throw new Error("Pick a valid date");
  if (!(DISCIPLINES as readonly string[]).includes(discipline)) throw new Error("Pick a discipline");
  const planId = str(formData, "plan_id") || null;
  const { data, error } = await supabase.from("planned_workouts").insert({
    user_id: user.id, plan_id: planId, scheduled_date: date, original_date: date,
    discipline, title: title || "Custom workout",
    ...readTargets(formData, discipline, str(formData, "units")),
    sort: 50,
  }).select("id").single();
  if (error || !data) throw new Error(error?.message ?? "Could not add workout");
  await logEvent(supabase, user.id, data.id, "created", { date });
  done(`/plan?d=${date}`);
}

/** Start a planned strength workout in the existing live-session screen. */
export async function startPlannedStrength(id: string) {
  const { supabase, user } = await auth();
  const w = await ownWorkout(supabase, user.id, id);
  const steps = w.steps as { kind?: string; muscle_focus?: string; exercises?: unknown[] } | null;
  if (w.discipline !== "strength" || steps?.kind !== "strength" || !steps.exercises?.length) {
    redirect("/workout");
  }
  // Resume an unfinished session for this workout rather than starting a duplicate.
  const { data: open } = await supabase
    .from("workout_sessions").select("id")
    .eq("user_id", user.id).eq("planned_workout_id", id).is("completed_at", null).is("cancelled_at", null)
    .limit(1).maybeSingle();
  if (open) redirect(`/workout/${open.id}`);

  const { data: session, error } = await supabase.from("workout_sessions").insert({
    user_id: user.id,
    plan_day: w.title,
    muscle_focus: steps!.muscle_focus ?? null,
    exercises_data: steps!.exercises,
    session_type: "workout",
    planned_workout_id: id,
  }).select("id").single();
  if (error || !session) throw new Error(error?.message ?? "Could not start workout");
  redirect(`/workout/${session.id}`);
}

/** Tick a plan milestone done (or undo it). Returns to the page it came from. */
export async function setMilestoneDone(id: string, isDone: boolean, back: string) {
  const { supabase, user } = await auth();
  await supabase.from("milestones")
    .update({ status: isDone ? "done" : "pending", completed_at: isDone ? new Date().toISOString() : null })
    .eq("id", id).eq("user_id", user.id);
  done(back === "/dashboard" ? "/dashboard" : "/plan?view=phases");
}

function readJson(formData: FormData, key: string): unknown {
  try { return JSON.parse(str(formData, key) || "null"); } catch { return null; }
}

/** Replace a planned swim's sets. The workout's distance becomes their total. */
export async function saveSwimSets(id: string, formData: FormData) {
  const { supabase, user } = await auth();
  const w = await ownWorkout(supabase, user.id, id);
  const back = (msg: string) => redirect(`/plan/workout/${id}/sets?error=${encodeURIComponent(msg)}`);
  if (w.discipline !== "swim") return back("Only swims have swim sets.");
  const r = parseSwimEdit(readJson(formData, "rows"), str(formData, "unit"), str(formData, "pool_length"));
  if (!r.ok) return back(r.error);
  const { error } = await supabase.from("planned_workouts")
    .update({ steps: r.value, distance_m: Math.round(swimTotal(r.value.segments)), updated_at: new Date().toISOString() })
    .eq("id", id).eq("user_id", user.id);
  if (error) return back(error.message);
  await logEvent(supabase, user.id, id, "edited", { fields: ["sets"] });
  done(`/plan/workout/${id}?saved=sets`);
}

/** Replace a planned strength workout's exercises (used when you press Start). */
export async function saveStrengthExercises(id: string, formData: FormData) {
  const { supabase, user } = await auth();
  const w = await ownWorkout(supabase, user.id, id);
  const back = (msg: string) => redirect(`/plan/workout/${id}/sets?error=${encodeURIComponent(msg)}`);
  if (w.discipline !== "strength") return back("Only strength workouts have exercises.");
  const r = parseStrengthEdit(readJson(formData, "rows"), str(formData, "focus"));
  if (!r.ok) return back(r.error);
  const { error } = await supabase.from("planned_workouts")
    .update({ steps: r.value, updated_at: new Date().toISOString() })
    .eq("id", id).eq("user_id", user.id);
  if (error) return back(error.message);
  await logEvent(supabase, user.id, id, "edited", { fields: ["exercises"] });
  done(`/plan/workout/${id}?saved=sets`);
}

// ── Blocks (Ramadan, vacation, travel…) ─────────────────────────────────────

/**
 * Add a block to the plan and adapt the unfinished workouts in it. Each
 * adapted workout keeps its original values in before_block; workouts a
 * "time off" block clears are kept on the block, so removing it restores them.
 */
export async function addPlanBlock(planId: string, formData: FormData) {
  const { supabase, user } = await auth();
  const back = (msg: string) => redirect(`/plan/blocks?error=${encodeURIComponent(msg)}`);
  const { data: plan } = await supabase.from("training_plans").select("id").eq("id", planId).eq("user_id", user.id).maybeSingle();
  if (!plan) return back("Plan not found.");
  const r = parseBlock((k) => str(formData, k));
  if (!r.ok) return back(r.error);
  const b = r.value;

  const { data: existing } = await supabase.from("plan_blocks").select("name, start_date, end_date").eq("plan_id", planId);
  const clash = (existing ?? []).find((e) => overlaps(e, b));
  if (clash) return back(`Those dates overlap “${clash.name}”. Change the dates or remove that block first.`);

  const pushDays = b.kind === "off" && b.push_back ? blockLength(b) : 0;
  const { data: block, error } = await supabase.from("plan_blocks").insert({
    plan_id: planId, user_id: user.id, name: b.name, kind: b.kind, start_date: b.start_date, end_date: b.end_date,
    volume_pct: b.kind === "off" ? 100 : b.volume_pct, easy_only: b.kind !== "off" && b.easy_only,
    has_pool: b.kind !== "modified" || b.has_pool, has_bike: b.kind !== "modified" || b.has_bike, has_gym: b.kind !== "modified" || b.has_gym,
    push_days: pushDays, note: b.note,
  }).select("id").single();
  if (error || !block) return back(error?.message ?? "Could not save the block.");

  if (b.kind === "off") {
    if (pushDays) {
      const { error: e } = await supabase.rpc("plan_shift_from", { p_plan: planId, p_from: b.start_date, p_days: pushDays });
      if (e) return back(e.message);
    } else {
      const { data: rows } = await supabase.from("planned_workouts").select("*")
        .eq("plan_id", planId).eq("user_id", user.id).eq("status", "planned")
        .gte("scheduled_date", b.start_date).lte("scheduled_date", b.end_date);
      const list = rows ?? [];
      if (list.length) {
        await supabase.from("plan_blocks").update({ removed: list }).eq("id", block.id);
        await supabase.from("planned_workouts").delete().in("id", list.map((w) => w.id));
      }
    }
  } else {
    const { data: rows } = await supabase.from("planned_workouts")
      .select("id, title, discipline, duration_s, distance_m, intensity, instructions, environment, steps")
      .eq("plan_id", planId).eq("user_id", user.id).eq("status", "planned").is("block_id", null)
      .gte("scheduled_date", b.start_date).lte("scheduled_date", b.end_date);
    for (const w of rows ?? []) {
      const before = snapshot(w as Snapshot);
      const after = adaptWorkout(before, b);
      await supabase.from("planned_workouts")
        .update({ ...after, block_id: block.id, before_block: before, updated_at: new Date().toISOString() })
        .eq("id", w.id).eq("user_id", user.id);
      await logEvent(supabase, user.id, w.id, "edited", { block: b.name });
    }
  }
  done(`/plan/blocks?saved=added`);
}

/** Remove a block and put its workouts back the way they were. */
export async function removePlanBlock(blockId: string) {
  const { supabase, user } = await auth();
  const { data: b } = await supabase.from("plan_blocks").select("*").eq("id", blockId).eq("user_id", user.id).maybeSingle();
  if (!b) redirect("/plan/blocks");

  if (b.kind === "off") {
    if (b.push_days > 0) {
      await supabase.rpc("plan_shift_from", { p_plan: b.plan_id, p_from: addDays(b.start_date, b.push_days), p_days: -b.push_days });
    } else if (Array.isArray(b.removed) && b.removed.length) {
      const rows = (b.removed as Record<string, unknown>[]).map((w) => ({ ...w, block_id: null, before_block: null }));
      await supabase.from("planned_workouts").upsert(rows, { onConflict: "id", ignoreDuplicates: true });
    }
  } else {
    const { data: rows } = await supabase.from("planned_workouts").select("id, status, before_block")
      .eq("block_id", blockId).eq("user_id", user.id);
    for (const w of rows ?? []) {
      // Finished workouts keep what was actually prescribed that day.
      const restore = w.status === "planned" && w.before_block ? (w.before_block as Snapshot) : {};
      await supabase.from("planned_workouts")
        .update({ ...restore, block_id: null, before_block: null, updated_at: new Date().toISOString() })
        .eq("id", w.id).eq("user_id", user.id);
    }
  }
  await supabase.from("plan_blocks").delete().eq("id", blockId).eq("user_id", user.id);
  done(`/plan/blocks?saved=removed`);
}

// ── Growing a plan when its template gains weeks ────────────────────────────

/**
 * Add the template's weeks the plan doesn't have yet. Blocks already on the
 * plan apply to the new workouts too, exactly as if they'd been there.
 */
export async function addTemplateWeeks(planId: string) {
  const { supabase, user } = await auth();
  const back = (q: string) => redirect(`/plan/settings?${q}`);
  const { data: plan } = await supabase.from("training_plans").select("id, template_key")
    .eq("id", planId).eq("user_id", user.id).maybeSingle();
  if (!plan) return back("error=plan");
  const template = plan.template_key ? getTemplate(plan.template_key) : undefined;
  const status = await templateWeeksStatus(supabase, plan);
  if (!template || !status) return back("saved=1");

  const { data: last } = await supabase.from("planned_workouts").select("scheduled_date")
    .eq("plan_id", planId).eq("plan_week", status.have).order("scheduled_date").limit(1);
  if (!last?.[0]) return back("error=plan");
  const rows = extendPlanRows(template, status.have, last[0].scheduled_date as string);

  const { data: blockData } = await supabase.from("plan_blocks").select("*").eq("plan_id", planId);
  const blocks = (blockData ?? []) as (BlockSettings & { id: string; push_days: number; removed: unknown[] | null })[];
  const removedBy = new Map<string, unknown[]>();
  const workouts: Record<string, unknown>[] = [];
  for (const w of rows.workouts) {
    const row: Record<string, unknown> = { ...w, plan_id: planId, user_id: user.id };
    const b = blocks.find((x) => x.start_date <= w.scheduled_date && w.scheduled_date <= x.end_date);
    if (b && b.kind === "off" && !b.push_days) {
      removedBy.set(b.id, [...(removedBy.get(b.id) ?? []), { ...row, id: crypto.randomUUID(), status: "planned" }]);
      continue;
    }
    if (b && b.kind !== "off") {
      const before = snapshot(w as unknown as Snapshot);
      Object.assign(row, adaptWorkout(before, b), { block_id: b.id, before_block: before });
    }
    workouts.push(row);
  }

  const { error: e1 } = await supabase.from("plan_weeks").upsert(
    rows.weeks.map((wk) => ({ ...wk, plan_id: planId, user_id: user.id })),
    { onConflict: "plan_id,week_number", ignoreDuplicates: true },
  );
  if (e1) return back(`error=${encodeURIComponent(e1.message)}`);
  for (let i = 0; i < workouts.length; i += 200) {
    const { error } = await supabase.from("planned_workouts").insert(workouts.slice(i, i + 200));
    if (error) {
      await supabase.from("planned_workouts").delete().eq("plan_id", planId).gt("plan_week", status.have).eq("status", "planned");
      return back(`error=${encodeURIComponent(error.message)}`);
    }
  }
  for (const [id, extra] of Array.from(removedBy)) {
    const b = blocks.find((x) => x.id === id)!;
    await supabase.from("plan_blocks").update({ removed: [...(b.removed ?? []), ...extra] }).eq("id", id);
  }
  done(`/plan/settings?saved=weeks&n=${rows.weeks.length}`);
}
