// POST /api/import/files — workouts read from FIT/GPX/TCX files in the browser.
// Only summaries arrive here (no GPS tracks). Runs as the signed-in user, so
// RLS applies; no service-role key.
//
// Each workout is checked against workouts the athlete deleted after an
// earlier file import (not re-added) and the same file imported before. One
// that matches a workout already in the log (logged by hand, a strength
// session, Apple Health, or another file in this batch) is merged into it,
// filling in missing measurements. New workouts complete the matching planned
// workout when that is unambiguous (lib/imports).
// The response gives one result per workout so the page can show each file's fate.
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createServerClient } from "@/lib/supabase/server";
import { saveImports, userTimezone } from "@/lib/imports/server";
import { parseFileBatch, toFileActivityRow, type FileImportResult } from "@/lib/files/workout";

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
    let outcomes;
    try {
      outcomes = await saveImports(supabase, user.id, rows, await userTimezone(supabase, user.id));
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Could not save" }, { status: 500 });
    }
    outcomes.forEach((o, k) => { results[valid[k]] = o; });
  }

  const imported = results.filter((r) => r.status === "imported").length;
  if (imported || results.some((r) => r.status === "merged")) {
    revalidatePath("/plan", "layout");
    revalidatePath("/train", "layout");
    revalidatePath("/dashboard");
    revalidatePath("/stats");
  }
  return NextResponse.json({ results, imported }, { headers: { "Cache-Control": "no-store" } });
}
