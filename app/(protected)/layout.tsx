// Protected layout — verifies the user is logged in on the server, then wraps
// every signed-in page in the app shell (top bar + five-tab navigation).
import { redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import AppShell from "@/components/shell/AppShell";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const supabase = createServerClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  return <AppShell>{children}</AppShell>;
}
