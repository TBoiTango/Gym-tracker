// Guard for API routes that call paid AI services.
// Every such route must start with:
//
//   const guard = await requireAiUser(req, "route-name");
//   if (guard instanceof NextResponse) return guard;
//
// It rejects signed-out callers (401), oversized bodies (413) and users who
// exceed the hourly AI request limit (429), and records the request.
import { NextRequest, NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { createServerClient } from "@/lib/supabase/server";

export const AI_REQUESTS_PER_HOUR = 60;
const MAX_BODY_BYTES = 64 * 1024;

export type GuardOk = { user: User; supabase: ReturnType<typeof createServerClient> };

export async function requireAiUser(req: NextRequest, route: string): Promise<GuardOk | NextResponse> {
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Request too large" }, { status: 413 });
  }

  const supabase = createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count, error } = await supabase
    .from("ai_requests")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .gte("created_at", since);

  if (error) {
    // Table not created yet (migration pending) or transient DB error:
    // stay usable — authentication above is still enforced.
    console.warn(`[api-auth] rate-limit check skipped for ${route}: ${error.message}`);
  } else if ((count ?? 0) >= AI_REQUESTS_PER_HOUR) {
    return NextResponse.json(
      { error: "You've hit the hourly limit for AI requests. Try again later." },
      { status: 429 }
    );
  } else {
    await supabase.from("ai_requests").insert({ user_id: user.id, route });
  }

  return { user, supabase };
}
