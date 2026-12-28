// App chrome for signed-in pages: slim top bar with the profile button, and the
// five-tab bottom navigation (Home / Plan / Train / Stats / Groups).
// During an active workout the chrome is hidden so the session gets the full screen.
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import HealthAutoSync from "@/components/health/HealthAutoSync";
import WelcomeTour from "@/components/shell/WelcomeTour";
import GoalRenewal from "@/components/goals/GoalRenewal";
import WhatsNew from "@/components/shell/WhatsNew";
import { loadStack, NAV_KEY, pushLeaving } from "@/lib/nav-history";

type Tab = { href: string; label: string; match: string[]; icon: JSX.Element };

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;

const TABS: Tab[] = [
  {
    href: "/dashboard", label: "Home", match: ["/dashboard"],
    icon: <svg viewBox="0 0 24 24" className="h-6 w-6" {...stroke}><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" /></svg>,
  },
  {
    href: "/plan", label: "Plan", match: ["/plan", "/setup/plan"],
    icon: <svg viewBox="0 0 24 24" className="h-6 w-6" {...stroke}><rect x="3" y="4.5" width="18" height="16.5" rx="2" /><path d="M3 9.5h18M8 2.5v4M16 2.5v4" /></svg>,
  },
  {
    href: "/train", label: "Train", match: ["/train", "/workout"],
    icon: <svg viewBox="0 0 24 24" className="h-6 w-6" {...stroke}><path d="M13 2 4.5 13.5H11L10 22l9.5-12H13z" /></svg>,
  },
  {
    href: "/stats", label: "Stats", match: ["/stats", "/health"],
    icon: <svg viewBox="0 0 24 24" className="h-6 w-6" {...stroke}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>,
  },
  {
    href: "/groups", label: "Groups", match: ["/groups"],
    icon: <svg viewBox="0 0 24 24" className="h-6 w-6" {...stroke}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.5 3.3-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.8c1.6.8 2.6 2.6 3 5.2" /></svg>,
  },
];

// Routes that take over the whole screen (active session, setup flows).
const FOCUS_ROUTES = [/^\/workout\/[0-9a-f-]{36}$/, /^\/setup/, /^\/onboarding/];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";

  // Remember the page being left whenever an in-app link is followed, so
  // "← Back" can return to it (lib/nav-history).
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.origin !== location.origin) return;
      try {
        const here = location.pathname + location.search + location.hash;
        const going = a.pathname + a.search + a.hash;
        if (going === here) return;
        sessionStorage.setItem(NAV_KEY, JSON.stringify(pushLeaving(loadStack(sessionStorage), here, going)));
      } catch {}
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  // Remember the device time zone so the server can work out "today" correctly.
  useEffect(() => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (tz) document.cookie = `wb-tz=${encodeURIComponent(tz)}; path=/; max-age=31536000; samesite=lax`;
    } catch {}
  }, []);
  const focus = FOCUS_ROUTES.some((r) => r.test(pathname));
  if (focus) return <>{children}</>;

  const active = TABS.find((t) => t.match.some((m) => pathname === m || pathname.startsWith(m + "/")));

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-gray-800/80 bg-gray-950/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-lg items-center justify-between px-4 md:max-w-3xl">
          <Link href="/dashboard" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-accent-500 text-xs font-bold text-on-color">WB</span>
            <span>Workout Buddy</span>
          </Link>
          <Link
            href="/settings"
            aria-label="Profile and settings"
            className={`grid h-11 w-11 place-items-center rounded-full border transition-colors ${
              pathname.startsWith("/settings") ? "border-gray-500 text-white" : "border-gray-800 text-gray-400 hover:text-white"
            }`}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" {...stroke}><circle cx="12" cy="8" r="4" /><path d="M4 21c1.2-4 4.2-6 8-6s6.8 2 8 6" /></svg>
          </Link>
        </div>
      </header>

      <div className="pb-24">{children}</div>
      <HealthAutoSync />
      <WelcomeTour pathname={pathname} />
      <WhatsNew />
      <GoalRenewal />

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-800/80 bg-gray-950/90 backdrop-blur pb-safe"
      >
        <ul className="mx-auto grid max-w-lg grid-cols-5 md:max-w-3xl">
          {TABS.map((tab) => {
            const isActive = tab === active;
            return (
              <li key={tab.href}>
                <Link
                  href={tab.href}
                  aria-current={isActive ? "page" : undefined}
                  className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium transition-colors ${
                    isActive ? "text-white" : "text-gray-500 hover:text-gray-300"
                  }`}
                >
                  {tab.icon}
                  {tab.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
