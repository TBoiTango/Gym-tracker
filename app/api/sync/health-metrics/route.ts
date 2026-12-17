// /api/sync/health-metrics — daily health metrics read on the phone from
// Apple Health. Runs as the signed-in user (RLS applies); no service-role key.
// Private: none of this is shared with groups.
//   GET  → where the phone should start reading, and whether weight is wanted
//   POST → { rows: [{ day, metric, value }] }
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createServerClient } from "@/lib/supabase/server";
import { parseMetrics, WEIGHT_METRICS } from "@/lib/health/metrics";
import { todayIn } from "@/lib/plan/dates";

export const dynamic = "force-dynamic";
const noStore = { headers: { "Cache-Control": "no-store" } };

async function user() {
  const supabase = createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  return { supabase, user };
}

export async function GET() {
  const { supabase, user: u } = await user();
  if (!u) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const [{ data: conn }, { data: profile }] = await Promise.all([
    supabase.from("health_connections").select("metrics_synced_at").eq("user_id", u.id).eq("provider", "apple_health").maybeSingle(),
    supabase.from("profiles").select("track_weight").eq("user_id", u.id).maybeSingle(),
  ]);
  return NextResponse.json({ since: conn?.metrics_synced_at ?? null, trackWeight: !!profile?.track_weight }, noStore);
}

export async function POST(req: NextRequest) {
  const { supabase, user: u } = await user();
  if (!u) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const text = await req.text();
  if (text.length > 400 * 1024) return NextResponse.json({ error: "Request too large" }, { status: 413 });

  let parsed;
  try {
    // Latest plausible "today" anywhere, so a phone ahead of UTC isn't refused.
    parsed = parseMetrics(JSON.parse(text), todayIn("Pacific/Kiritimati"));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Bad request" }, { status: 400 });
  }

  let rows = parsed.rows;
  const { data: profile } = await supabase.from("profiles").select("track_weight").eq("user_id", u.id).maybeSingle();
  if (!profile?.track_weight) rows = rows.filter((r) => !WEIGHT_METRICS.includes(r.metric));
  // Weight you typed in yourself wins over a synced reading on the same day.
  const weightDays = rows.filter((r) => WEIGHT_METRICS.includes(r.metric)).map((r) => r.day);
  if (weightDays.length) {
    const { data: manual } = await supabase.from("health_daily").select("day, metric")
      .eq("user_id", u.id).eq("source", "manual").in("day", Array.from(new Set(weightDays)));
    const skip = new Set((manual ?? []).map((m) => `${m.day}|${m.metric}`));
    rows = rows.filter((r) => !skip.has(`${r.day}|${r.metric}`));
  }

  if (rows.length) {
    const now = new Date().toISOString();
    const { error } = await supabase.from("health_daily").upsert(
      rows.map((r) => ({ user_id: u.id, day: r.day, metric: r.metric, value: r.value, source: "import:apple_health", updated_at: now })),
      { onConflict: "user_id,day,metric" },
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  await supabase.from("health_connections").update({ metrics_synced_at: new Date().toISOString() })
    .eq("user_id", u.id).eq("provider", "apple_health");
  if (rows.length) {
    revalidatePath("/health");
    revalidatePath("/dashboard");
  }
  return NextResponse.json({ saved: rows.length, dropped: parsed.dropped }, noStore);
}
