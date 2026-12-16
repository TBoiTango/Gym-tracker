// POST /api/sync/apple-health — the iPhone app sends a batch of HealthKit
// workouts it read on the phone. Runs as the signed-in user (RLS applies);
// no service-role key. Nothing is shared by this call: group visibility is
// still decided by each member's own share settings.
//
// Each workout is saved once (HealthKit UUID = external_id). Workouts the
// athlete deleted after an earlier import, and workouts they already logged
// by hand at the same time, are skipped and counted.
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createServerClient } from "@/lib/supabase/server";
import {
  APPLE_SOURCE, overlapsExisting, parseBatch, toActivityRow, type ExistingActivity,
} from "@/lib/health/apple";

export const dynamic = "force-dynamic";
const MAX_BODY_BYTES = 512 * 1024;

export async function POST(req: NextRequest) {
  const supabase = createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) return NextResponse.json({ error: "Request too large" }, { status: 413 });

  let parsed;
  try {
    parsed = parseBatch(JSON.parse(text));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Bad request" }, { status: 400 });
  }
  const rows = parsed.workouts.map(toActivityRow);
  const result = { received: rows.length + parsed.rejected, imported: 0, already: 0, matched_manual: 0, deleted_before: 0, rejected: parsed.rejected };

  if (rows.length) {
    const ids = rows.map((r) => r.external_id);
    const [{ data: skips, error: e1 }, { data: known, error: e2 }] = await Promise.all([
      supabase.from("activity_import_skips").select("external_id").eq("user_id", user.id).eq("source", APPLE_SOURCE).in("external_id", ids),
      supabase.from("activities").select("external_id").eq("user_id", user.id).eq("source", APPLE_SOURCE).in("external_id", ids),
    ]);
    if (e1 || e2) return NextResponse.json({ error: (e1 ?? e2)!.message }, { status: 500 });
    const skipSet = new Set((skips ?? []).map((s) => s.external_id as string));
    const knownSet = new Set((known ?? []).map((s) => s.external_id as string));

    const fresh = rows.filter((r) => {
      if (skipSet.has(r.external_id)) { result.deleted_before++; return false; }
      if (knownSet.has(r.external_id)) { result.already++; return false; }
      return true;
    });

    let toInsert = fresh;
    if (fresh.length) {
      const from = new Date(Math.min(...fresh.map((r) => Date.parse(r.started_at))) - 86_400_000).toISOString();
      const to = new Date(Math.max(...fresh.map((r) => Date.parse(r.ended_at))) + 86_400_000).toISOString();
      const { data: others, error } = await supabase.from("activities")
        .select("type, started_at, ended_at, duration_s")
        .eq("user_id", user.id).neq("source", APPLE_SOURCE)
        .gte("started_at", from).lte("started_at", to).limit(2000);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      const existing = (others ?? []) as ExistingActivity[];
      toInsert = fresh.filter((r) => {
        if (overlapsExisting(r, existing)) { result.matched_manual++; return false; }
        return true;
      });
    }

    if (toInsert.length) {
      const { data: inserted, error } = await supabase.from("activities")
        .upsert(toInsert.map((r) => ({ ...r, user_id: user.id })), { onConflict: "user_id,source,external_id", ignoreDuplicates: true })
        .select("id");
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      result.imported = inserted?.length ?? 0;
      result.already += toInsert.length - result.imported;
    }
  }

  await supabase.from("health_connections").upsert(
    { user_id: user.id, provider: "apple_health", last_synced_at: new Date().toISOString(), last_imported: result.imported },
    { onConflict: "user_id,provider" },
  );

  if (result.imported) {
    revalidatePath("/train", "layout");
    revalidatePath("/dashboard");
    revalidatePath("/stats");
  }
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
