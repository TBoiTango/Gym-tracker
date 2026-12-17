// Root page — check session server-side and redirect appropriately.
import { redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";

export default async function RootPage({ searchParams }: { searchParams: { code?: string; error?: string } }) {
  // Email confirmation links fall back to the site root when the callback URL
  // isn't on Supabase's redirect allow-list; hand them to the callback.
  if (searchParams.code) redirect(`/auth/callback?code=${encodeURIComponent(searchParams.code)}`);
  if (searchParams.error) redirect("/login?confirm=expired");

  const supabase = createServerClient();
  const { data: { user: authUser } } = await supabase.auth.getUser();
  const session = authUser ? { user: authUser } : null;

  if (session) {
    // Check if setup is complete (profile has a name)
    const { data: profile } = await supabase
      .from("profiles")
      .select("name, onboarded_at")
      .eq("user_id", session.user.id)
      .single();

    if (!profile?.onboarded_at) {
      redirect("/onboarding");
    }
    redirect("/dashboard");
  }

  redirect("/login");
}
