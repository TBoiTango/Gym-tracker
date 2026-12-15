// Server-side Supabase client — use this in Server Components and Route Handlers.
// Always identify the user with supabase.auth.getUser() on the server: it verifies the
// token with Supabase Auth, whereas getSession() trusts whatever is in the cookie.
import { createServerClient as createSsrClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export const createServerClient = () => {
  const cookieStore = cookies();
  return createSsrClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (toSet) => {
          try {
            toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Called from a Server Component, where cookies are read-only.
            // Safe to ignore: middleware refreshes the session on every request.
          }
        },
      },
    }
  );
};
