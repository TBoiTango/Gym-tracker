// GET /auth/callback — where the sign-up confirmation email link lands.
// Supabase has already confirmed the email by the time it sends the browser
// here. If this is the same browser that signed up, the ?code= is exchanged
// for a session and the new user goes straight into the welcome screens.
// If it's a different browser or app (e.g. the link opened from Gmail while
// sign-up happened in the iPhone app), the exchange can't work, so we send
// them to sign in with a note that their email is confirmed.
import { NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/next-path";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const next = safeNextPath(url.searchParams.get("next")) ?? "/welcome";
  const to = (path: string) => NextResponse.redirect(new URL(path, url.origin));

  // Expired or already-used link.
  if (url.searchParams.get("error") || url.searchParams.get("error_code")) return to("/login?confirm=expired");
  if (!code) return to("/login?confirm=done");

  const supabase = createServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return to("/login?confirm=done");
  return to(next);
}
