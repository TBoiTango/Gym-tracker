// Shown when a page crashes instead of Next's blank "Application error" screen.
// A failed load after an update or on a weak signal reloads the page once by itself;
// anything else offers Try Again and a way home.
"use client";

import { useEffect, useState } from "react";

const RELOAD_KEY = "wb-error-reload";

function isLoadFailure(err: Error): boolean {
  const text = `${err.name} ${err.message}`;
  return /ChunkLoadError|Loading chunk|Loading CSS chunk|Failed to fetch|NetworkError|Load failed|dynamically imported module/i.test(text);
}

export default function ErrorScreen({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [reloading, setReloading] = useState(false);

  useEffect(() => {
    console.error(error);
    if (!isLoadFailure(error)) return;
    // Reload at most once a minute so a real outage can't loop.
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last > 60_000) {
      sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
      setReloading(true);
      window.location.reload();
    }
  }, [error]);

  const offline = typeof navigator !== "undefined" && navigator.onLine === false;

  return (
    <main className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-xl font-semibold">{reloading ? "Reloading…" : "Something Went Wrong"}</h1>
      {!reloading && (
        <>
          <p className="text-sm text-gray-400">
            {offline
              ? "You look to be offline. Check your connection, then try again."
              : "This screen didn't load properly. Your logged workouts are safe."}
          </p>
          <div className="flex w-full gap-2">
            <button
              onClick={() => { reset(); window.location.reload(); }}
              className="flex-1 rounded-xl bg-accent-500 py-3 font-semibold text-on-color hover:bg-accent-600"
            >
              Try Again
            </button>
            <a href="/dashboard" className="flex-1 rounded-xl border border-gray-700 py-3 font-semibold text-gray-300 hover:text-white">
              Go Home
            </a>
          </div>
          {error.digest && <p className="text-xs text-gray-600">Error code {error.digest}</p>}
        </>
      )}
    </main>
  );
}
