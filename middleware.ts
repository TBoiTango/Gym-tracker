// Route protection middleware — runs on every request before the page renders.
// Refreshes the Supabase session cookie and redirects signed-out users away
// from app pages (and signed-in users away from /login and /signup).
import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PROTECTED_PREFIXES = [
  "/dashboard", "/setup", "/workout", "/analytics", "/settings",
  "/plan", "/stats", "/groups", "/profile", "/train", "/goals", "/onboarding",
];

export async function middleware(req: NextRequest) {
  let res = NextResponse.next({ request: req });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll: (toSet) => {
          toSet.forEach(({ name, value }) => req.cookies.set(name, value));
          res = NextResponse.next({ request: req });
          toSet.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
        },
      },
    }
  );

  // getUser() validates the token with Supabase Auth and refreshes it if needed.
  const { data: { user } } = await supabase.auth.getUser();
  const path = req.nextUrl.pathname;

  if (!user && PROTECTED_PREFIXES.some((p) => path.startsWith(p))) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("redirectTo", path);
    return NextResponse.redirect(loginUrl);
  }

  if (user && (path === "/login" || path === "/signup")) {
    return NextResponse.redirect(new URL("/dashboard", req.url));
  }

  return res;
}

export const config = {
  // Skip static files, Next internals, the service worker and API routes
  // (API routes do their own auth and return JSON 401s instead of redirects).
  matcher: ["/((?!_next/static|_next/image|favicon.ico|sw.js|api/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
