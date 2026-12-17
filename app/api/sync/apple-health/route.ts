// POST /api/sync/apple-health — the iPhone app sends a batch of HealthKit
// workouts it read on the phone. Runs as the signed-in user (RLS applies);
// no service-role key. Nothing is shared by this call: group visibility is
// still decided by each member's own share settings.
//
// Each workout is saved once (HealthKit UUID = external_id). Workouts the
// athlete deleted after an earlier import are skipped. A workout already in
// the log at the same time (logged by hand, a strength session, a file or
// another app writing to Health) is merged into it: missing measurements are
// filled in, nothing is duplicated. New workouts complete the matching planned
// workout when that is unambiguous (lib/imports).
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createServerClient } from "@/lib/supabase/server";
import { APPLE_SOURCE, parseBatch, toActivityRow } from "@/lib/health/apple";
import { cleanHr, cleanLaps } from "@/lib/health/details";
import { saveImports, userTimezone } from "@/lib/imports/server";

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
  const result = { detailed: 0, received: rows.length + parsed.rejected, imported: 0, already: 0, merged: 0, linked: 0, deleted_before: 0, rejected: parsed.rejected };

  if (rows.length) {
    let outcomes;
    try {
      outcomes = await saveImports(supabase, user.id, rows, await userTimezone(supabase, user.id));
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Could not save" }, { status: 500 });
    }
    for (const o of outcomes) {
      if (o.status === "imported") result.imported++;
      else if (o.status === "merged") result.merged++;
      else if (o.status === "deleted_before") result.deleted_before++;
      else result.already++;
      if ((o.status === "imported" || o.status === "merged") && o.linked) result.linked++;
    }

    // Heart-rate trace and laps. Added once per activity and never replaced, so a
    // re-read fills in workouts imported before this was recorded.
    const details = outcomes.flatMap((o, i) => {
      if (!("id" in o) || !o.id) return [];
      const w = parsed.workouts[i];
      const hr = cleanHr(w.hr);
      const laps = cleanLaps(w.laps);
      if (!hr && !laps) return [];
      return [{ activity_id: o.id, user_id: user.id, source: APPLE_SOURCE, external_id: w.id, hr, laps }];
    });
    if (details.length) {
      const { error } = await supabase.from("activity_details").upsert(details, { onConflict: "activity_id", ignoreDuplicates: true });
      if (error) console.error("activity_details", error.message);
      else result.detailed = details.length;
    }
  }

  await supabase.from("health_connections").upsert(
    { user_id: user.id, provider: "apple_health", last_synced_at: new Date().toISOString(), last_imported: result.imported },
    { onConflict: "user_id,provider" },
  );

  if (result.imported || result.merged || result.detailed) {
    revalidatePath("/plan", "layout");
    revalidatePath("/train", "layout");
    revalidatePath("/dashboard");
    revalidatePath("/stats");
  }
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
