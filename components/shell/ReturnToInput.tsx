"use client";

// Hidden form field carrying the page "← Back" would return to, so a server
// action that removes the current page (like deleting a workout) can send you
// back where you were instead of to a fixed page.
import { useEffect, useRef, useState } from "react";
import { backTarget, loadStack, NAV_KEY } from "@/lib/nav-history";

export default function ReturnToInput() {
  const ref = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");

  useEffect(() => {
    let rest: string[] = [];
    try {
      const here = location.pathname + location.search + location.hash;
      const b = backTarget(loadStack(sessionStorage), here);
      if (b.target) { setValue(b.target); rest = b.rest; }
    } catch {}
    const form = ref.current?.form;
    if (!form) return;
    const onSubmit = () => { try { sessionStorage.setItem(NAV_KEY, JSON.stringify(rest)); } catch {} };
    form.addEventListener("submit", onSubmit);
    return () => form.removeEventListener("submit", onSubmit);
  }, []);

  return <input ref={ref} type="hidden" name="return_to" value={value} />;
}
