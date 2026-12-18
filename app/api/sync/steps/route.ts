// POST /api/sync/steps — the iPhone app sends daily step counts it read from
// Apple Health. Runs as the signed-in user (RLS applies); no service-role key.
// Steps are private: other people only see them in a group where the athlete
// switched on "Daily steps" for that group.
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createServerClient } from "@/lib/supabase/server";
import { parseSteps } from "@/lib/health/steps";
import { todayIn } from "@/lib/plan/dates";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const supabase = createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const text = await req.text();
  if (text.length > 32 * 1024) return NextResponse.json({ error: "Request too large" }, { status: 413 });

  let days;
  try {
    // Latest plausible "today" anywhere on Earth, so a phone ahead of UTC isn't refused.
    days = parseSteps(JSON.parse(text), todayIn("Pacific/Kiritimati"));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Bad request" }, { status: 400 });
  }
  if (days.length) {
    const now = new Date().toISOString();
    const { error } = await supabase.from("daily_steps").upsert(
      days.map((d) => ({ user_id: user.id, day: d.day, steps: d.steps, device: d.device ?? null, source: "import:apple_health", updated_at: now })),
      { onConflict: "user_id,day" },
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    revalidatePath("/stats");
    revalidatePath("/groups", "layout");
  }
  return NextResponse.json({ days: days.length }, { headers: { "Cache-Control": "no-store" } });
}
