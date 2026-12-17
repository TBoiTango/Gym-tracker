// Saving a batch of imported workouts: skip, merge, insert, then link to the
// plan. Shared by the Apple Health sync and the workout-file import. Runs as
// the signed-in user (RLS applies); no service-role key.
import type { createServerClient } from "@/lib/supabase/server";
import {
  MERGE_FIELDS, findMatch, localDate, mergeValues, pickLinks,
  type ImportRow, type LoggedActivity, type MergeValues, type OpenPlanned,
} from "./reconcile";
import { cookies } from "next/headers";
import { TZ_COOKIE } from "@/lib/plan/server";

type Supabase = ReturnType<typeof createServerClient>;

/** The athlete's time zone: profile setting, else the browser's (cookie), else Pacific. */
export async function userTimezone(supabase: Supabase, userId: string): Promise<string> {
  const { data } = await supabase.from("profiles").select("timezone").eq("user_id", userId).maybeSingle();
  let cookieTz: string | undefined;
  try { const raw = cookies().get(TZ_COOKIE)?.value; cookieTz = raw ? decodeURIComponent(raw) : undefined; } catch { cookieTz = undefined; }
  const tz = (data?.timezone as string | null) || cookieTz || "America/Los_Angeles";
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return tz; } catch { return "America/Los_Angeles"; }
}

export type ImportOutcome =
  | { status: "imported"; id: string; linked?: string }
  | { status: "merged"; id: string; fields: string[]; linked?: string }
  | { status: "already"; id?: string }
  | { status: "deleted_before" };

const LOGGED_COLUMNS = `id, type, source, started_at, ended_at, duration_s, planned_workout_id, ${MERGE_FIELDS.join(", ")}`;

/**
 * One outcome per row, in order. Throws on a database error. A row is merged
 * into a workout already in the log (any source, including earlier rows of
 * this batch), else inserted. New and merged workouts are then linked to the
 * single open planned workout of their discipline that day, if there is one.
 */
export async function saveImports(supabase: Supabase, userId: string, rows: ImportRow[], tz: string): Promise<ImportOutcome[]> {
  const out: ImportOutcome[] = new Array(rows.length);
  if (!rows.length) return out;

  const bySource = new Map<string, string[]>();
  for (const r of rows) bySource.set(r.source, [...(bySource.get(r.source) ?? []), r.external_id]);
  const from = new Date(Math.min(...rows.map((r) => Date.parse(r.started_at))) - 86_400_000).toISOString();
  const to = new Date(Math.max(...rows.map((r) => Date.parse(r.ended_at))) + 86_400_000).toISOString();

  const lookups = await Promise.all(Array.from(bySource.entries()).map(async ([source, ids]) => {
    const unique = Array.from(new Set(ids));
    const [skips, known, merges] = await Promise.all([
      supabase.from("activity_import_skips").select("external_id").eq("user_id", userId).eq("source", source).in("external_id", unique),
      supabase.from("activities").select("id, external_id").eq("user_id", userId).eq("source", source).in("external_id", unique),
      supabase.from("activity_merges").select("activity_id, external_id").eq("user_id", userId).eq("source", source).in("external_id", unique),
    ]);
    const err = skips.error ?? known.error ?? merges.error;
    if (err) throw new Error(err.message);
    return {
      source,
      skips: new Set((skips.data ?? []).map((s) => s.external_id as string)),
      known: new Map([
        ...(known.data ?? []).map((k) => [k.external_id as string, k.id as string] as const),
        ...(merges.data ?? []).map((m) => [m.external_id as string, m.activity_id as string] as const),
      ]),
    };
  }));
  const seen = new Map(lookups.map((l) => [l.source, l]));

  const nearby = await supabase.from("activities").select(LOGGED_COLUMNS)
    .eq("user_id", userId).gte("started_at", from).lte("started_at", to).limit(5000);
  if (nearby.error) throw new Error(nearby.error.message);
  // Rows of this batch that will be inserted join the pool under a temporary id.
  const pool = (nearby.data ?? []) as unknown as LoggedActivity[];
  const pending = new Map<string, ImportRow & Record<string, unknown>>(); // temp id → row to insert
  const merges: { index: number; target: string; row: ImportRow; values: MergeValues }[] = [];
  const batchKeys = new Set<string>();

  rows.forEach((row, i) => {
    const l = seen.get(row.source)!;
    const key = `${row.source}\u0000${row.external_id}`;
    if (l.skips.has(row.external_id)) { out[i] = { status: "deleted_before" }; return; }
    const knownId = l.known.get(row.external_id);
    if (knownId) { out[i] = { status: "already", id: knownId }; return; }
    if (batchKeys.has(key)) { out[i] = { status: "already" }; return; }
    batchKeys.add(key);

    const match = findMatch(row, pool);
    if (match) {
      const values = mergeValues(match, row);
      Object.assign(match, values); // later rows see the filled-in values
      if (match.id.startsWith("pending:")) Object.assign(pending.get(match.id)!, values);
      merges.push({ index: i, target: match.id, row, values });
      return;
    }
    const temp = `pending:${i}`;
    const insertRow = { ...row } as ImportRow & Record<string, unknown>;
    pending.set(temp, insertRow);
    pool.push({
      id: temp, type: row.type, source: row.source, started_at: row.started_at, ended_at: row.ended_at,
      duration_s: row.duration_s, planned_workout_id: null,
      ...Object.fromEntries(MERGE_FIELDS.map((f) => [f, (row as Record<string, unknown>)[f] ?? null])),
    } as LoggedActivity);
  });

  // Insert the new workouts.
  const realId = new Map<string, string>(); // temp id → saved id
  if (pending.size) {
    // Every object needs the same keys for a bulk insert.
    const blank = Object.fromEntries(MERGE_FIELDS.map((f) => [f, null]));
    const payload = Array.from(pending.values()).map((r) => ({ ...blank, ...r, user_id: userId }));
    const { data, error } = await supabase.from("activities")
      .upsert(payload, { onConflict: "user_id,source,external_id", ignoreDuplicates: true })
      .select("id, source, external_id");
    if (error) throw new Error(error.message);
    const saved = new Map((data ?? []).map((d) => [`${d.source}\u0000${d.external_id}`, d.id as string]));
    for (const [temp, r] of Array.from(pending.entries())) {
      const id = saved.get(`${r.source}\u0000${r.external_id}`);
      if (id) realId.set(temp, id);
    }
    pending.forEach((r, temp) => {
      const i = Number(temp.slice("pending:".length));
      const id = realId.get(temp);
      out[i] = id ? { status: "imported", id } : { status: "already" }; // saved by a sync running at the same time
    });
  }

  // Fill in existing workouts, one update per workout.
  const patches = new Map<string, MergeValues>();
  for (const m of merges) {
    if (m.target.startsWith("pending:")) continue; // already folded into the insert
    patches.set(m.target, { ...(patches.get(m.target) ?? {}), ...m.values });
  }
  for (const [id, values] of Array.from(patches.entries())) {
    if (!Object.keys(values).length) continue;
    const { error } = await supabase.from("activities").update({ ...values, updated_at: new Date().toISOString() }).eq("id", id).eq("user_id", userId);
    if (error) throw new Error(error.message);
  }
  const mergeRows = merges
    .map((m) => ({ ...m, activity: m.target.startsWith("pending:") ? realId.get(m.target) : m.target }))
    .filter((m): m is typeof m & { activity: string } => !!m.activity);
  if (mergeRows.length) {
    const { error } = await supabase.from("activity_merges").upsert(
      mergeRows.map((m) => ({
        user_id: userId, source: m.row.source, external_id: m.row.external_id, activity_id: m.activity,
        fields: m.values, note: m.row.notes ? m.row.notes.slice(0, 200) : null,
      })),
      { onConflict: "user_id,source,external_id", ignoreDuplicates: true },
    );
    if (error) throw new Error(error.message);
  }
  for (const m of merges) {
    const id = m.target.startsWith("pending:") ? realId.get(m.target) : m.target;
    out[m.index] = id ? { status: "merged", id, fields: Object.keys(m.values) } : { status: "already" };
  }

  // Link new and merged workouts to the plan.
  const touched = new Set<string>();
  for (const o of out) if (o && (o.status === "imported" || o.status === "merged")) touched.add(o.id);
  const byId = new Map(pool.map((p) => [realId.get(p.id) ?? p.id, p]));
  const candidates = Array.from(touched)
    .map((id) => ({ id, a: byId.get(id) }))
    .filter((x): x is { id: string; a: LoggedActivity } => !!x.a && !x.a.planned_workout_id && x.a.source !== "strength_session")
    .map(({ id, a }) => ({ id, type: a.type, started_at: a.started_at }));
  const links = await linkToPlan(supabase, userId, candidates, tz);
  out.forEach((o, i) => {
    if (o && (o.status === "imported" || o.status === "merged") && links.has(o.id)) out[i] = { ...o, linked: links.get(o.id) };
  });
  return out;
}

/**
 * Complete planned workouts with these activities (see pickLinks). A planned
 * workout counts as open when it is still planned, or was marked done or
 * partly done without any workout attached. Returns activity id → planned id.
 */
export async function linkToPlan(
  supabase: Supabase, userId: string,
  activities: { id: string; type: string; started_at: string }[], tz: string,
): Promise<Map<string, string>> {
  const done = new Map<string, string>();
  if (!activities.length) return done;
  const days = activities.map((a) => localDate(a.started_at, tz)).sort();
  const { data, error } = await supabase.from("planned_workouts")
    .select("id, scheduled_date, discipline, status")
    .eq("user_id", userId).is("completed_activity_id", null).neq("status", "skipped")
    .gte("scheduled_date", days[0]).lte("scheduled_date", days[days.length - 1]);
  if (error) throw new Error(error.message);
  const open = (data ?? []) as (OpenPlanned & { status: string })[];
  const links = pickLinks(activities, open, tz);
  const now = new Date().toISOString();
  for (const [activityId, plannedId] of Array.from(links.entries())) {
    const p = open.find((x) => x.id === plannedId)!;
    const status = p.status === "partial" ? "partial" : "completed";
    // Guarded: if something else completed it meanwhile, leave it.
    const { data: pw, error: e1 } = await supabase.from("planned_workouts")
      .update({ status, completed_activity_id: activityId, status_changed_at: now, updated_at: now })
      .eq("id", plannedId).eq("user_id", userId).is("completed_activity_id", null).select("id").maybeSingle();
    if (e1) throw new Error(e1.message);
    if (!pw) continue;
    const { error: e2 } = await supabase.from("activities").update({ planned_workout_id: plannedId }).eq("id", activityId).eq("user_id", userId);
    if (e2) throw new Error(e2.message);
    await supabase.from("planned_workout_events").insert({
      planned_workout_id: plannedId, user_id: userId, kind: "status",
      detail: { from: p.status, to: status, activity_id: activityId, auto: true },
    });
    done.set(activityId, plannedId);
  }
  return done;
}
