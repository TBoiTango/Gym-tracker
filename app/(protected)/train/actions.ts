"use server";
// Manual activity logging (swim / bike / run / brick / other). Everything is
// stored in base units; blank fields stay NULL so they display as unavailable.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import { isValidISODate, todayIn, zonedTimeToUtc } from "@/lib/plan/dates";
import { M_PER_MILE, M_PER_YARD } from "@/lib/units";
import { undoValues, type MergeValues } from "@/lib/imports/reconcile";
import { safeReturnTo } from "@/lib/nav-history";

import { LOGGABLE, hasDistance } from "@/lib/activity-types";

// Any type that can be logged by hand, plus "soccer" so older entries can still be edited.
const TYPES = [...LOGGABLE, "soccer"] as const;
const ENVS = ["indoor", "outdoor", "pool", "open_water"] as const;
const UNIT_M: Record<string, number> = { mi: M_PER_MILE, km: 1000, m: 1, yd: M_PER_YARD };

const str = (f: FormData, k: string) => (typeof f.get(k) === "string" ? (f.get(k) as string).trim() : "");
function num(f: FormData, k: string, max = 1e7): number | null {
  const v = str(f, k);
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
}
const int = (f: FormData, k: string, max: number) => {
  const n = num(f, k, max);
  return n == null ? null : Math.round(n);
};

/** h / m / s fields → seconds, or null if all blank. */
function duration(f: FormData, prefix: string): number | null {
  const h = num(f, `${prefix}_h`, 48), m = num(f, `${prefix}_m`, 59 * 60), s = num(f, `${prefix}_s`, 59 * 60);
  if (h == null && m == null && s == null) return null;
  return Math.round((h ?? 0) * 3600 + (m ?? 0) * 60 + (s ?? 0));
}
function distance(f: FormData, prefix: string): number | null {
  const v = num(f, prefix);
  const unit = UNIT_M[str(f, `${prefix}_unit`)] ?? 1;
  return v == null ? null : Math.round(v * unit * 10) / 10;
}

export async function logActivity(formData: FormData) {
  const supabase = createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const type = str(formData, "type");
  if (!(TYPES as readonly string[]).includes(type)) throw new Error("Pick an activity type");
  const env = str(formData, "environment");
  const date = str(formData, "date");
  if (!isValidISODate(date)) throw new Error("Pick a valid date");
  const tz = str(formData, "tz") || "America/Los_Angeles";
  const started = zonedTimeToUtc(date, str(formData, "time"), tz);

  // Brick: segments are the source of truth; totals are their sum.
  let duration_s: number | null;
  let distance_m: number | null;
  let segments: { seq: number; type: "bike" | "run" | "transition"; duration_s: number | null; distance_m: number | null }[] = [];
  if (type === "brick") {
    segments = [
      { seq: 1, type: "bike", duration_s: duration(formData, "bike_dur"), distance_m: distance(formData, "bike_dist") },
      { seq: 2, type: "transition", duration_s: duration(formData, "t2_dur"), distance_m: null },
      { seq: 3, type: "run", duration_s: duration(formData, "run_dur"), distance_m: distance(formData, "run_dist") },
    ].filter((s) => s.duration_s != null || s.distance_m != null) as typeof segments;
    const durs = segments.map((s) => s.duration_s).filter((n): n is number => n != null);
    duration_s = durs.length ? durs.reduce((a, b) => a + b, 0) : null;
    distance_m = null; // never sum bike + run miles into one figure
  } else {
    duration_s = duration(formData, "dur");
    distance_m = hasDistance(type) ? distance(formData, "dist") : null;
  }
  if (duration_s == null && distance_m == null && segments.length === 0) {
    throw new Error("Enter at least a duration or a distance.");
  }

  const plannedId = str(formData, "planned_workout_id") || null;
  const { data: activity, error } = await supabase.from("activities").insert({
    user_id: user.id,
    type,
    environment: (ENVS as readonly string[]).includes(env) ? env : null,
    title: str(formData, "title") || null,
    started_at: started.toISOString(),
    ended_at: duration_s != null ? new Date(started.getTime() + duration_s * 1000).toISOString() : null,
    duration_s,
    distance_m,
    elevation_m: (() => { const e = num(formData, "elev", 20000); if (e == null) return null; return str(formData, "elev_unit") === "ft" ? Math.round(e * 0.3048) : e; })(),
    avg_hr: int(formData, "avg_hr", 250),
    max_hr: int(formData, "max_hr", 250),
    avg_power_w: int(formData, "avg_power", 2500),
    avg_cadence: int(formData, "avg_cadence", 250),
    rpe: (() => { const r = int(formData, "rpe", 10); return r && r >= 1 ? r : null; })(),
    notes: str(formData, "notes").slice(0, 4000) || null,
    source: "manual",
    planned_workout_id: plannedId,
  }).select("id").single();
  if (error || !activity) throw new Error(error?.message ?? "Could not save activity");

  if (segments.length) {
    const { error: segErr } = await supabase.from("activity_segments").insert(
      segments.map((s) => ({ ...s, activity_id: activity.id, user_id: user.id }))
    );
    if (segErr) {
      await supabase.from("activities").delete().eq("id", activity.id);
      throw new Error(segErr.message);
    }
  }

  if (plannedId) {
    const status = formData.get("partial") === "on" ? "partial" : "completed";
    const { data: pw } = await supabase.from("planned_workouts")
      .update({ status, completed_activity_id: activity.id, status_changed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("id", plannedId).eq("user_id", user.id).select("id").maybeSingle();
    if (pw) {
      await supabase.from("planned_workout_events").insert({ planned_workout_id: plannedId, user_id: user.id, kind: "status", detail: { to: status, activity_id: activity.id } });
    }
  }

  revalidatePath("/plan", "layout");
  revalidatePath("/train", "layout");
  revalidatePath("/dashboard");
  redirect(`/train/activity/${activity.id}?saved=1`);
}

export async function deleteActivity(id: string, fd?: FormData) {
  const supabase = createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: a } = await supabase.from("activities").select("id, source, planned_workout_id, external_id, strength_session_id").eq("id", id).eq("user_id", user.id).single();
  if (!a) throw new Error("Activity not found");
  // An imported workout stays deleted, and so do recordings merged into this
  // one: remember their ids so the next sync skips them.
  const { data: merges } = await supabase.from("activity_merges").select("source, external_id").eq("activity_id", id).eq("user_id", user.id);
  const skips = [
    ...(a.source.startsWith("import:") && a.external_id ? [{ source: a.source as string, external_id: a.external_id as string }] : []),
    ...(merges ?? []).filter((m) => m.external_id).map((m) => ({ source: m.source as string, external_id: m.external_id as string })),
  ];
  if (skips.length) {
    const { error } = await supabase.from("activity_import_skips")
      .upsert(skips.map((s) => ({ user_id: user.id, ...s })), { onConflict: "user_id,source,external_id", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  }
  // Un-complete the planned workout it fulfilled.
  if (a.planned_workout_id) {
    await supabase.from("planned_workouts")
      .update({ status: "planned", completed_activity_id: null, status_changed_at: new Date().toISOString() })
      .eq("id", a.planned_workout_id).eq("user_id", user.id).eq("completed_activity_id", id);
  }
  // A strength workout is deleted with its session (sets and all); the
  // activity row goes with it.
  if (a.source === "strength_session" && a.strength_session_id) {
    const { error } = await supabase.from("workout_sessions").delete().eq("id", a.strength_session_id).eq("user_id", user.id);
    if (error) throw new Error(error.message);
  }
  await supabase.from("activities").delete().eq("id", id).eq("user_id", user.id);
  revalidatePath("/plan", "layout");
  revalidatePath("/train", "layout");
  revalidatePath("/dashboard");
  revalidatePath("/stats", "layout");
  // Back to the page you were on before opening the workout.
  redirect(safeReturnTo(fd?.get("return_to"), "/train", `/train/activity/${id}`));
}

async function ownActivity(id: string) {
  const supabase = createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: a } = await supabase.from("activities").select("*").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (!a) throw new Error("Activity not found");
  return { supabase, user, a };
}

function refreshActivity(id: string, note: string) {
  revalidatePath("/plan", "layout");
  revalidatePath("/train", "layout");
  revalidatePath("/dashboard");
  revalidatePath("/stats");
  redirect(`/train/activity/${id}?done=${note}`);
}

/** Detach a workout from the planned workout it completed; the plan shows it as planned again. */
export async function unlinkPlanned(id: string) {
  const { supabase, user, a } = await ownActivity(id);
  if (a.source === "strength_session") throw new Error("Strength sessions are linked from the session itself.");
  if (a.planned_workout_id) {
    const now = new Date().toISOString();
    const { data: pw } = await supabase.from("planned_workouts")
      .update({ status: "planned", completed_activity_id: null, status_changed_at: now, updated_at: now })
      .eq("id", a.planned_workout_id).eq("user_id", user.id).eq("completed_activity_id", id).select("id").maybeSingle();
    if (pw) {
      await supabase.from("planned_workout_events").insert({ planned_workout_id: a.planned_workout_id, user_id: user.id, kind: "status", detail: { to: "planned", unlinked: id } });
    }
    const { error } = await supabase.from("activities").update({ planned_workout_id: null, updated_at: now }).eq("id", id).eq("user_id", user.id);
    if (error) throw new Error(error.message);
  }
  refreshActivity(id, "unlinked");
}

/** Attach a workout to an open planned workout the athlete picks. */
export async function linkPlanned(id: string, formData: FormData) {
  const { supabase, user, a } = await ownActivity(id);
  if (a.source === "strength_session") throw new Error("Strength sessions are linked from the session itself.");
  if (a.planned_workout_id) throw new Error("This workout is already on your plan.");
  const plannedId = str(formData, "planned_workout_id");
  if (!plannedId) redirect(`/train/activity/${id}`);
  const { data: p } = await supabase.from("planned_workouts").select("id, status, completed_activity_id").eq("id", plannedId).eq("user_id", user.id).maybeSingle();
  if (!p || p.completed_activity_id) throw new Error("That planned workout already has a workout attached.");
  const status = p.status === "partial" ? "partial" : "completed";
  const now = new Date().toISOString();
  const { data: pw, error } = await supabase.from("planned_workouts")
    .update({ status, completed_activity_id: id, status_changed_at: now, updated_at: now })
    .eq("id", plannedId).eq("user_id", user.id).is("completed_activity_id", null).select("id").maybeSingle();
  if (error) throw new Error(error.message);
  if (!pw) throw new Error("That planned workout already has a workout attached.");
  await supabase.from("activities").update({ planned_workout_id: plannedId, updated_at: now }).eq("id", id).eq("user_id", user.id);
  await supabase.from("planned_workout_events").insert({ planned_workout_id: plannedId, user_id: user.id, kind: "status", detail: { from: p.status, to: status, activity_id: id } });
  refreshActivity(id, "linked");
}

/**
 * Undo one merge: clear the values it added (unless changed since) and keep
 * that imported workout from coming back on its own.
 */
export async function undoMerge(id: string, formData: FormData) {
  const { supabase, user, a } = await ownActivity(id);
  const source = str(formData, "source"), externalId = str(formData, "external_id");
  const { data: m } = await supabase.from("activity_merges").select("fields")
    .eq("user_id", user.id).eq("activity_id", id).eq("source", source).eq("external_id", externalId).maybeSingle();
  if (!m) refreshActivity(id, "undone");
  const clear = undoValues(a, (m!.fields ?? {}) as MergeValues);
  if (Object.keys(clear).length) {
    const { error } = await supabase.from("activities").update({ ...clear, updated_at: new Date().toISOString() }).eq("id", id).eq("user_id", user.id);
    if (error) throw new Error(error.message);
  }
  const { error: e1 } = await supabase.from("activity_import_skips")
    .upsert({ user_id: user.id, source, external_id: externalId }, { onConflict: "user_id,source,external_id", ignoreDuplicates: true });
  if (e1) throw new Error(e1.message);
  const { error: e2 } = await supabase.from("activity_merges").delete()
    .eq("user_id", user.id).eq("activity_id", id).eq("source", source).eq("external_id", externalId);
  if (e2) throw new Error(e2.message);
  await supabase.from("activity_details").delete()
    .eq("user_id", user.id).eq("activity_id", id).eq("source", source).eq("external_id", externalId);
  refreshActivity(id, "undone");
}

/** Max heart rate for zones, entered by the athlete (never estimated). Blank clears it. */
export async function saveHrMax(activityId: string | null, formData: FormData) {
  const supabase = createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const raw = str(formData, "hr_max");
  const n = raw === "" ? null : Math.round(Number(raw));
  if (n != null && !(Number.isFinite(n) && n >= 120 && n <= 230)) {
    redirect(activityId ? `/train/activity/${activityId}?hrmax=bad#zones` : "/stats?hrmax=bad");
  }
  const { error } = await supabase.from("profiles").update({ hr_max: n }).eq("user_id", user.id);
  if (error) throw new Error(error.message);
  revalidatePath("/train", "layout");
  revalidatePath("/stats");
  redirect(activityId ? `/train/activity/${activityId}#zones` : "/stats");
}

/**
 * Edit a workout (logged by hand or imported). A blank field clears the value
 * (it shows as unavailable). Imports and merges only ever fill empty fields,
 * so a later sync never overwrites what is entered here.
 * Strength sessions keep their type, time and duration (those come from the
 * session itself); a brick stays a brick and its legs are edited instead.
 */
export async function updateActivity(id: string, formData: FormData) {
  const { supabase, user, a } = await ownActivity(id);
  const back = (msg: string) => redirect(`/train/activity/${id}/edit?error=${encodeURIComponent(msg)}`);
  const locked = a.source === "strength_session";
  const isBrick = a.type === "brick";

  // Only fields that are on the form change; the rest are left as they are.
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  const field = (key: string, col: string, value: () => unknown) => { if (formData.has(key)) patch[col] = value(); };
  field("title", "title", () => str(formData, "title").slice(0, 120) || null);
  field("avg_hr", "avg_hr", () => int(formData, "avg_hr", 250));
  field("max_hr", "max_hr", () => int(formData, "max_hr", 250));
  field("energy_kcal", "energy_kcal", () => int(formData, "energy_kcal", 20000));
  field("avg_power", "avg_power_w", () => int(formData, "avg_power", 2500));
  field("avg_cadence", "avg_cadence", () => int(formData, "avg_cadence", 250));
  field("rpe", "rpe", () => { const r = int(formData, "rpe", 10); return r && r >= 1 ? r : null; });
  field("notes", "notes", () => str(formData, "notes").slice(0, 4000) || null);
  if (patch.avg_hr != null && patch.max_hr != null && (patch.avg_hr as number) > (patch.max_hr as number)) {
    return back("Average heart rate can't be higher than max heart rate.");
  }
  if ((patch.avg_hr != null && (patch.avg_hr as number) < 30) || (patch.max_hr != null && (patch.max_hr as number) < 30)) {
    return back("Heart rate must be at least 30 bpm.");
  }

  let segments: { seq: number; type: "bike" | "run" | "transition"; duration_s: number | null; distance_m: number | null }[] | null = null;
  if (!locked) {
    const type = isBrick ? "brick" : str(formData, "type");
    if (!isBrick && !(TYPES as readonly string[]).includes(type)) return back("Pick an activity type.");
    if (!isBrick && type === "brick") return back("A single workout can't become a brick. Log the brick instead.");
    const date = str(formData, "date");
    if (!isValidISODate(date)) return back("Pick a valid date.");
    const tz = str(formData, "tz") || "America/Los_Angeles";
    const time = str(formData, "time");
    // Keep the exact original start (seconds included) unless the date or time was changed.
    const unchanged = date === todayIn(tz, new Date(a.started_at)) &&
      time === new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(a.started_at));
    const started = unchanged ? new Date(a.started_at) : zonedTimeToUtc(date, time, tz);
    if (started.getTime() > Date.now() + 10 * 60_000) return back("The start can't be in the future.");

    let duration_s: number | null;
    let distance_m: number | null;
    if (isBrick) {
      segments = [
        { seq: 1, type: "bike" as const, duration_s: duration(formData, "bike_dur"), distance_m: distance(formData, "bike_dist") },
        { seq: 2, type: "transition" as const, duration_s: duration(formData, "t2_dur"), distance_m: null },
        { seq: 3, type: "run" as const, duration_s: duration(formData, "run_dur"), distance_m: distance(formData, "run_dist") },
      ].filter((s) => s.duration_s != null || s.distance_m != null);
      const durs = segments.map((s) => s.duration_s).filter((n): n is number => n != null);
      duration_s = durs.length ? durs.reduce((x, y) => x + y, 0) : null;
      distance_m = null;
      if (!segments.length) return back("Enter at least one leg.");
    } else {
      duration_s = duration(formData, "dur");
      distance_m = distance(formData, "dist");
      if (duration_s == null && distance_m == null) return back("Enter at least a duration or a distance.");
    }
    const env = str(formData, "environment");
    const elev = num(formData, "elev", 20000);
    if (formData.has("elev")) patch.elevation_m = elev == null ? null : str(formData, "elev_unit") === "ft" ? Math.round(elev * 0.3048) : elev;
    if (formData.has("environment")) patch.environment = (ENVS as readonly string[]).includes(env) ? env : null;
    Object.assign(patch, {
      type,
      started_at: started.toISOString(),
      ended_at: duration_s != null ? new Date(started.getTime() + duration_s * 1000).toISOString() : null,
      duration_s,
      distance_m: hasDistance(type) ? distance_m : null,
    });
  }

  const { error } = await supabase.from("activities").update(patch).eq("id", id).eq("user_id", user.id);
  if (error) return back(error.message);

  if (segments) {
    const { error: d } = await supabase.from("activity_segments").delete().eq("activity_id", id).eq("user_id", user.id);
    if (d) return back(d.message);
    const { error: i } = await supabase.from("activity_segments").insert(segments.map((s) => ({ ...s, activity_id: id, user_id: user.id })));
    if (i) return back(i.message);
  }
  refreshActivity(id, "edited");
}
