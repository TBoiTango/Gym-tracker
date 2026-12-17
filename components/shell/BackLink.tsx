"use client";

// "← Back" that returns to the page you came from inside the app (see
// lib/nav-history). Opened directly, it goes to `fallback`.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { backTarget, loadStack, NAV_KEY } from "@/lib/nav-history";

export default function BackLink({
  fallback, className = "text-sm text-gray-400 hover:text-white", label = "Back",
}: { fallback: string; className?: string; label?: string }) {
  const router = useRouter();
  return (
    <Link
      href={fallback}
      className={className}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        try {
          const here = location.pathname + location.search + location.hash;
          const { target, rest } = backTarget(loadStack(sessionStorage), here);
          if (!target) return;
          e.preventDefault();
          sessionStorage.setItem(NAV_KEY, JSON.stringify(rest));
          router.push(target);
        } catch {
          // Storage unavailable: use the fallback link.
        }
      }}
    >
      ← {label}
    </Link>
  );
}
