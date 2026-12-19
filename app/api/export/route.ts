// Download your own data. Runs as the signed-in user, so RLS limits every
// query to their rows; nothing here uses the service-role key.
//   /api/export?file=activities.csv   one row per workout
//   /api/export?file=strength.csv     one row per lifted set
//   /api/export?file=plan.json        the active plan as a portable plan file
//   /api/export?file=all.json         everything stored for the account
import { NextResponse } from "next/server";
import { getActivePlan, getContext } from "@/lib/plan/server";
import { toCsv } from "@/lib/export/csv";
import { buildPlanFile } from "@/lib/import/plan-export";
import { formatDuration, metresToMiles } from "@/lib/units";
import type { createServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Supa = ReturnType<typeof createServerClient>;
const PAGE = 1000;

/** Read every row the user can see from a table (PostgREST caps a page at 1000). */
async function all<T>(supabase: Supa, table: string, cols: string, build?: (q: any) => any): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < 100_000; from += PAGE) {
    let q = supabase.from(table).select(cols);
    if (build) q = build(q);
    const { data, error } = await q.range(from, from + PAGE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

async function inChunks<T>(ids: string[], fetch: (chunk: string[]) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 200) out.push(...(await fetch(ids.slice(i, i + 200))));
  return out;
}

function download(body: string, name: string, type: string) {
  return new NextResponse(body, {
    headers: {
      "Content-Type": `${type}; charset=utf-8`,
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}

const stamp = () => new Date().toISOString().slice(0, 10);

export async function GET(req: Request) {
  const ctx = await getContext();
  if (!ctx) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const { supabase, user, tz, units } = ctx;
  const file = new URL(req.url).searchParams.get("file");

  try {
    if (file === "activities.csv") {
      type A = {
        started_at: string; type: string; environment: string | null; title: string | null; duration_s: number | null;
        distance_m: number | null; elevation_m: number | null; avg_hr: number | null; max_hr: number | null; energy_kcal: number | null;
        avg_power_w: number | null; avg_cadence: number | null; rpe: number | null; source: string; notes: string | null;
      };
      const acts = await all<A>(supabase, "activities",
        "started_at, type, environment, title, duration_s, distance_m, elevation_m, avg_hr, max_hr, energy_kcal, avg_power_w, avg_cadence, rpe, source, notes",
        (q) => q.eq("user_id", user.id).order("started_at", { ascending: true }));
      const distLabel = units === "imperial" ? "distance_mi" : "distance_km";
      const body = toCsv(
        ["date", "start_time_utc", "type", "environment", "title", "duration_s", "duration", "distance_m", distLabel,
         "elevation_m", "avg_hr", "max_hr", "calories_kcal", "avg_power_w", "avg_cadence", "rpe", "source", "notes"],
        acts.map((a) => {
          const d = a.distance_m == null ? null : Number(a.distance_m);
          return [
            new Date(a.started_at).toLocaleDateString("en-CA", { timeZone: tz }), a.started_at, a.type, a.environment, a.title,
            a.duration_s, a.duration_s == null ? null : formatDuration(a.duration_s), d,
            d == null ? null : Math.round((units === "imperial" ? metresToMiles(d) : d / 1000) * 100) / 100,
            a.elevation_m == null ? null : Number(a.elevation_m), a.avg_hr, a.max_hr, a.energy_kcal, a.avg_power_w, a.avg_cadence, a.rpe, a.source, a.notes,
          ];
        }),
      );
      return download(body, `workout-buddy-activities-${stamp()}.csv`, "text/csv");
    }

    if (file === "strength.csv") {
      type S = { id: string; plan_day: string | null; started_at: string; completed_at: string | null };
      type L = { session_id: string; exercise_name: string; reps_per_set: unknown; weight_per_set: unknown; notes: string | null; logged_at: string };
      const sessions = await all<S>(supabase, "workout_sessions", "id, plan_day, started_at, completed_at",
        (q) => q.eq("user_id", user.id).not("completed_at", "is", null).order("started_at", { ascending: true }));
      const byId = new Map(sessions.map((s) => [s.id, s]));
      const logs = await inChunks(sessions.map((s) => s.id), (chunk) =>
        all<L>(supabase, "exercise_logs", "session_id, exercise_name, reps_per_set, weight_per_set, notes, logged_at",
          (q) => q.in("session_id", chunk).order("logged_at", { ascending: true })));
      const rows: (string | number | null)[][] = [];
      for (const l of logs) {
        const s = byId.get(l.session_id);
        if (!s) continue;
        const reps = Array.isArray(l.reps_per_set) ? (l.reps_per_set as number[]) : [];
        const weights = Array.isArray(l.weight_per_set) ? (l.weight_per_set as number[]) : [];
        const n = Math.max(reps.length, weights.length);
        for (let i = 0; i < n; i++) {
          rows.push([
            new Date(s.started_at).toLocaleDateString("en-CA", { timeZone: tz }), s.plan_day, l.exercise_name, i + 1,
            reps[i] ?? null, weights[i] ?? null, i === 0 ? l.notes : null,
          ]);
        }
      }
      rows.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
      const body = toCsv(["date", "session", "exercise", "set", "reps", "weight_lb", "notes"], rows);
      return download(body, `workout-buddy-strength-${stamp()}.csv`, "text/csv");
    }

    if (file === "plan.json") {
      const plan = await getActivePlan(supabase, user.id);
      if (!plan) return NextResponse.json({ error: "You don't have an active plan." }, { status: 404 });
      const [workouts, weeks, phases, milestones] = await Promise.all([
        all<any>(supabase, "planned_workouts",
          "plan_week, scheduled_date, discipline, title, instructions, duration_s, distance_m, intensity, environment, required, steps, sort",
          (q) => q.eq("plan_id", plan.id)),
        all<any>(supabase, "plan_weeks", "week_number, label, is_recovery, notes", (q) => q.eq("plan_id", plan.id)),
        all<any>(supabase, "plan_phases", "name, start_date, end_date, hours_min, hours_max, notes, sort", (q) => q.eq("plan_id", plan.id)),
        all<any>(supabase, "milestones", "target_month, discipline, target_text, target_metres, target_seconds", (q) => q.eq("plan_id", plan.id)),
      ]);
      const pf = buildPlanFile(plan, workouts, weeks, phases, milestones);
      const slug = plan.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "plan";
      return download(JSON.stringify(pf, null, 2), `${slug}.plan.json`, "application/json");
    }

    if (file === "all.json") {
      const own = (cols: string) => (table: string) => all<any>(supabase, table, cols, (q) => q.eq("user_id", user.id));
      const star = own("*");
      const [profile, activities, segments, plans, planned, weeks, phases, milestones, goals, sessions, gyms, prefs, pool, splitPlans, memberships, comments, details, blocks, steps, healthDaily] =
        await Promise.all([
          star("profiles"), star("activities"), star("activity_segments"), star("training_plans"), star("planned_workouts"),
          star("plan_weeks"), star("plan_phases"), star("milestones"), star("goals"), star("workout_sessions"),
          star("user_gyms"), star("user_exercise_preferences"), star("user_exercise_pool"), star("workout_plans"),
          own("group_id, role, joined_at, consented_at, share_workouts, share_distance, share_duration, share_heart, share_plan, share_routine, share_steps, share_health")("group_members"),
          own("group_id, activity_id, body, created_at")("group_comments"),
          star("activity_details"), star("plan_blocks"), star("daily_steps"), star("health_daily"),
        ]);
      const exerciseLogs = await inChunks(sessions.map((s: { id: string }) => s.id), (chunk) =>
        all<any>(supabase, "exercise_logs", "*", (q) => q.in("session_id", chunk)));
      const body = {
        exported_at: new Date().toISOString(),
        format: "workout-buddy.export",
        version: 1,
        units_note: "Distances are metres, durations seconds, lifted weights pounds as entered. Empty means not recorded.",
        account: { email: user.email, created_at: user.created_at },
        profile: profile[0] ?? null,
        activities, activity_segments: segments, activity_details: details,
        training_plans: plans, plan_weeks: weeks, plan_phases: phases, planned_workouts: planned, plan_blocks: blocks, milestones,
        daily_steps: steps, health_daily: healthDaily,
        goals,
        strength_sessions: sessions, exercise_logs: exerciseLogs,
        gyms: gyms, exercise_preferences: prefs, exercise_pool: pool, split_plans: splitPlans,
        group_memberships: memberships, group_comments: comments,
      };
      return download(JSON.stringify(body, null, 2), `workout-buddy-export-${stamp()}.json`, "application/json");
    }

    return NextResponse.json({ error: "Unknown export." }, { status: 400 });
  } catch (e) {
    console.error("export failed", e);
    return NextResponse.json({ error: "Export failed. Try again." }, { status: 500 });
  }
}
