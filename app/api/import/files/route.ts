// POST /api/import/files — workouts read from FIT/GPX/TCX files in the browser.
// Only summaries arrive here (no GPS tracks). Runs as the signed-in user, so
// RLS applies; no service-role key.
//
// Each workout is checked against:
//   • workouts the athlete deleted after an earlier file import (not re-added);
//   • the same workout imported from a file before (same type + start minute);
//   • anything already in the log at the same time — logged by hand, a
//     strength session, Apple Health, or another file in this batch.
// The response gives one result per workout so the page can show each file's fate.
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createServerClient } from "@/lib/supabase/server";
import { overlapsExisting, type ExistingActivity } from "@/lib/health/apple";
import { FILE_SOURCE, parseFileBatch, toFileActivityRow, type FileImportResult } from "@/lib/files/workout";

export const dynamic = "force-dynamic";
const MAX_BODY_BYTES = 256 * 1024;

export async function POST(req: NextRequest) {
  const supabase = createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) return NextResponse.json({ error: "Request too large" }, { status: 413 });

  let body: unknown;
  try { body = JSON.parse(text); } catch { return NextResponse.json({ error: "Bad request" }, { status: 400 }); }
  let parsed;
  try { parsed = parseFileBatch(body); } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Bad request" }, { status: 400 });
  }

  const total = (body as { workouts: unknown[] }).workouts.length;
  const results: FileImportResult[] = new Array(total);
  for (const i of parsed.rejected) results[i] = { status: "rejected" };
  const valid: number[] = [];
  for (let i = 0; i < total; i++) if (!results[i]) valid.push(i);
  const rows = parsed.workouts.map(toFileActivityRow);

  if (rows.length) {
    const ids = Array.from(new Set(rows.map((r) => r.external_id)));
    const from = new Date(Math.min(...rows.map((r) => Date.parse(r.started_at))) - 86_400_000).toISOString();
    const to = new Date(Math.max(...rows.map((r) => Date.parse(r.ended_at))) + 86_400_000).toISOString();
    const [skips, known, nearby] = await Promise.all([
      supabase.from("activity_import_skips").select("external_id").eq("user_id", user.id).eq("source", FILE_SOURCE).in("external_id", ids),
      supabase.from("activities").select("id, external_id").eq("user_id", user.id).eq("source", FILE_SOURCE).in("external_id", ids),
      supabase.from("activities").select("id, type, started_at, ended_at, duration_s")
        .eq("user_id", user.id).gte("started_at", from).lte("started_at", to).limit(5000),
    ]);
    const err = skips.error ?? known.error ?? nearby.error;
    if (err) return NextResponse.json({ error: err.message }, { status: 500 });

    const skipSet = new Set((skips.data ?? []).map((s) => s.external_id as string));
    const knownMap = new Map((known.data ?? []).map((s) => [s.external_id as string, s.id as string]));
    const existing = (nearby.data ?? []) as (ExistingActivity & { id: string | null })[];

    const toInsert: { row: (typeof rows)[number]; index: number }[] = [];
    rows.forEach((row, k) => {
      const index = valid[k];
      if (skipSet.has(row.external_id)) { results[index] = { status: "deleted_before" }; return; }
      const knownId = knownMap.get(row.external_id);
      if (knownId) { results[index] = { status: "already", id: knownId }; return; }
      const match = existing.find((x) => overlapsExisting(row, [x]));
      if (match) {
        results[index] = match.id ? { status: "matched", match_id: match.id } : { status: "already" };
        return;
      }
      // Later files in this batch are checked against this one too.
      existing.push({ id: null, type: row.type, started_at: row.started_at, ended_at: row.ended_at, duration_s: row.duration_s });
      toInsert.push({ row, index });
    });

    if (toInsert.length) {
      const { data: inserted, error } = await supabase.from("activities")
        .upsert(toInsert.map(({ row }) => ({ ...row, user_id: user.id })), { onConflict: "user_id,source,external_id", ignoreDuplicates: true })
        .select("id, external_id");
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      const byExt = new Map((inserted ?? []).map((r) => [r.external_id as string, r.id as string]));
      for (const { row, index } of toInsert) {
        const id = byExt.get(row.external_id);
        results[index] = id ? { status: "imported", id } : { status: "already" };
      }
    }
  }

  const imported = results.filter((r) => r.status === "imported").length;
  if (imported) {
    revalidatePath("/train", "layout");
    revalidatePath("/dashboard");
    revalidatePath("/stats");
  }
  return NextResponse.json({ results, imported }, { headers: { "Cache-Control": "no-store" } });
}
