// Browser-side Supabase client — use this in Client Components ("use client").
// Session is stored in cookies so server components and middleware see the same login.
import { createBrowserClient } from "@supabase/ssr";

export const createClient = () =>
  createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
