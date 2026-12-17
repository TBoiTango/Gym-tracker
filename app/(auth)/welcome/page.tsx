"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

// Short intro shown once after sign-up, before onboarding questions.
// Only describe features that exist; nothing here is sample data.
const FEATURES = [
  {
    emoji: "📅",
    title: "Plans That Fit Your Life",
    body: "Start a race plan or a training block and see each day's workout. Add time off for travel, Ramadan or a vacation and the plan works around it.",
  },
  {
    emoji: "⌚",
    title: "Synced from Apple Health",
    body: "In the iPhone app, workouts, sleep, heart rate and steps from your watch or ring come in on their own. No Sync button to remember.",
  },
  {
    emoji: "📊",
    title: "See How You're Doing",
    body: "Weekly swim, bike and run totals, strength sessions and health trends, side by side with the training behind them.",
  },
  {
    emoji: "👥",
    title: "Train with Friends",
    body: "Join a group to follow each other's race countdowns, weekly miles and workouts done, whatever plan each of you is on.",
  },
];

const SLIDES = [
  {
    id: 1,
    content: (
      <div className="flex flex-col items-center text-center space-y-4">
        <div className="text-5xl mb-2 tracking-widest">🏊🚴🏃</div>
        <h1 className="text-3xl font-bold">Welcome to<br />Workout Buddy</h1>
        <p className="text-gray-400 text-base leading-relaxed max-w-xs">
          One place for all your training: race plans, swim, bike, run and strength workouts, your health data, and friends to keep you on track.
        </p>
      </div>
    ),
  },
  {
    id: 2,
    content: (
      <div className="flex flex-col space-y-6">
        <h2 className="text-2xl font-bold text-center">What You Get</h2>
        <div className="space-y-5">
          {FEATURES.map((item) => (
            <div key={item.title} className="flex gap-4 items-start">
              <span className="text-2xl shrink-0">{item.emoji}</span>
              <div>
                <p className="font-semibold text-white">{item.title}</p>
                <p className="text-sm text-gray-400 mt-0.5 leading-relaxed">{item.body}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    ),
  },
  {
    id: 3,
    content: (
      <div className="flex flex-col items-center text-center space-y-4">
        <div className="text-5xl mb-2">🔒</div>
        <h2 className="text-2xl font-bold">Your Data Stays Yours</h2>
        <div className="space-y-3 text-left max-w-sm">
          {[
            "Health, heart rate, weight and location data are private by default.",
            "In a group, you choose exactly what to share, one category at a time.",
            "Missing data shows as unavailable, never as a made-up number.",
            "Download or delete everything at any time from Settings.",
          ].map((line) => (
            <p key={line} className="flex gap-3 text-sm text-gray-300 leading-relaxed">
              <span className="text-orange-400 shrink-0">✓</span>
              <span>{line}</span>
            </p>
          ))}
        </div>
        <p className="text-xs text-gray-500 pt-2">
          Next, a few quick questions so the app fits how you train.
        </p>
      </div>
    ),
  },
];

export default function WelcomePage() {
  const router = useRouter();
  const [current, setCurrent] = useState(0);

  const isLast = current === SLIDES.length - 1;

  const next = () => {
    if (isLast) {
      finish();
    } else {
      setCurrent((c) => c + 1);
    }
  };

  const back = () => setCurrent((c) => Math.max(0, c - 1));

  const finish = () => {
    try { localStorage.setItem("wb_welcomed", "1"); } catch {}
    router.push("/onboarding");
  };

  return (
    <main className="min-h-screen bg-gray-950 flex flex-col">
      {/* Skip */}
      <div className="flex justify-end px-6 pt-6">
        <button
          onClick={finish}
          className="text-sm text-gray-500 hover:text-gray-300 transition-colors"
        >
          Skip
        </button>
      </div>

      {/* Slide content */}
      <div className="flex-1 flex flex-col justify-center px-6 py-4 max-w-lg mx-auto w-full">
        {SLIDES[current].content}
      </div>

      {/* Dots */}
      <div className="flex justify-center gap-2 pb-4">
        {SLIDES.map((_, i) => (
          <button
            key={i}
            onClick={() => setCurrent(i)}
            className={`h-2 rounded-full transition-all ${
              i === current ? "w-6 bg-orange-500" : "w-2 bg-gray-700"
            }`}
          />
        ))}
      </div>

      {/* Navigation buttons */}
      <div className="px-6 pb-10 max-w-lg mx-auto w-full space-y-3">
        <button
          onClick={next}
          className="w-full rounded-xl bg-orange-500 py-4 font-semibold text-on-color hover:bg-orange-600 active:bg-orange-700 transition-colors"
        >
          {isLast ? "Let's Get Set Up →" : "Next"}
        </button>

        {current > 0 && (
          <button
            onClick={back}
            className="w-full rounded-xl border border-gray-700 py-3 text-sm text-gray-400 hover:border-gray-500 transition-colors"
          >
            Back
          </button>
        )}
      </div>
    </main>
  );
}
