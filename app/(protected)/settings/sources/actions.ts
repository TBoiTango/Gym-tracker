"use server";

// Managing imported workouts. Everything runs as the signed-in user (RLS).
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import { MERGE_FIELDS, undoValues, type MergeValues } from "@/lib/imports/reconcile";

const SOURCES = ["import:apple_health", "import:file"] as const;
type Source = (typeof SOURCES)[number];

async function auth() {
  const supabase = createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

function source(fd: FormData): Source {
  const s = String(fd.get("source") ?? "");
  if (!(SOURCES as readonly string[]).includes(s)) throw new Error("Unknown source");
  return s as Source;
}

function refresh(note: string) {
  revalidatePath("/train", "layout");
  revalidatePath("/plan", "layout");
  revalidatePath("/dashboard");
  revalidatePath("/stats");
  revalidatePath("/settings/sources");
  redirect(`/settings/sources?done=${note}`);
}

/** Stop Apple Health syncing. Imported workouts stay. */
export async function disconnectAppleHealth() {
  const { supabase, user } = await auth();
  const { error } = await supabase.from("health_connections").delete().eq("user_id", user.id).eq("provider", "apple_health");
  if (error) throw new Error(error.message);
  refresh("disconnected");
}

/**
 * Delete every workout imported from one source, and take back what that
 * source added to workouts logged elsewhere. They are not remembered as
 * "deleted", so importing or syncing again brings them back.
 */
export async function deleteImported(fd: FormData) {
  const { supabase, user } = await auth();
  const src = source(fd);
  if (fd.get("confirm") !== "on") redirect("/settings/sources?error=confirm");

  // Return planned workouts these completed to "planned", as a single delete does.
  const { data: rows, error: e1 } = await supabase.from("activities").select("id, planned_workout_id")
    .eq("user_id", user.id).eq("source", src).not("planned_workout_id", "is", null);
  if (e1) throw new Error(e1.message);
  const linked = (rows ?? []).map((r) => r.id as string);
  for (let i = 0; i < linked.length; i += 200) {
    const { error } = await supabase.from("planned_workouts")
      .update({ status: "planned", completed_activity_id: null, status_changed_at: new Date().toISOString() })
      .eq("user_id", user.id).in("completed_activity_id", linked.slice(i, i + 200));
    if (error) throw new Error(error.message);
  }

  // Take back what this source added to workouts logged elsewhere (values changed since stay).
  const { data: merges, error: e4 } = await supabase.from("activity_merges").select("activity_id, fields").eq("user_id", user.id).eq("source", src);
  if (e4) throw new Error(e4.message);
  const targets = Array.from(new Set((merges ?? []).map((m) => m.activity_id as string)));
  for (let i = 0; i < targets.length; i += 200) {
    const { data: acts, error } = await supabase.from("activities").select(`id, ${MERGE_FIELDS.join(", ")}`).eq("user_id", user.id).in("id", targets.slice(i, i + 200));
    if (error) throw new Error(error.message);
    for (const act of (acts ?? []) as unknown as Record<string, unknown>[]) {
      let clear = {};
      for (const m of (merges ?? []).filter((x) => x.activity_id === act.id)) clear = { ...clear, ...undoValues(act, (m.fields ?? {}) as MergeValues) };
      if (Object.keys(clear).length) {
        const { error: e } = await supabase.from("activities").update(clear).eq("id", act.id as string).eq("user_id", user.id);
        if (e) throw new Error(e.message);
      }
    }
  }
  const { error: e6 } = await supabase.from("activity_details").delete().eq("user_id", user.id).eq("source", src);
  if (e6) throw new Error(e6.message);
  const { error: e5 } = await supabase.from("activity_merges").delete().eq("user_id", user.id).eq("source", src);
  if (e5) throw new Error(e5.message);

  const { error: e2 } = await supabase.from("activities").delete().eq("user_id", user.id).eq("source", src);
  if (e2) throw new Error(e2.message);
  const { error: e3 } = await supabase.from("activity_import_skips").delete().eq("user_id", user.id).eq("source", src);
  if (e3) throw new Error(e3.message);
  if (src === "import:apple_health") {
    await supabase.from("daily_steps").delete().eq("user_id", user.id).eq("source", src);
    await supabase.from("health_daily").delete().eq("user_id", user.id).eq("source", src);
    await supabase.from("health_connections").update({ metrics_synced_at: null }).eq("user_id", user.id).eq("provider", "apple_health");
    await supabase.from("health_connections").update({ last_imported: 0 }).eq("user_id", user.id).eq("provider", "apple_health");
  }
  refresh("deleted");
}

/** Forget "don't import again" for one source, so those workouts can come back. */
export async function clearSkips(fd: FormData) {
  const { supabase, user } = await auth();
  const src = source(fd);
  const { error } = await supabase.from("activity_import_skips").delete().eq("user_id", user.id).eq("source", src);
  if (error) throw new Error(error.message);
  refresh("cleared");
}
