import Link from "next/link";
import type { Metadata } from "next";
import { SUPPORT_EMAIL } from "@/lib/contact";

export const metadata: Metadata = { title: "Support · Workout Buddy" };

// Public page: App Store Connect requires a support URL. Answers must match
// what the app actually does — update them when the flows change.
const FAQS: { q: string; a: React.ReactNode }[] = [
  {
    q: "I forgot my password",
    a: (
      <>
        On the sign-in screen tap <strong>Forgot password?</strong> and enter your email. The reset link comes from
        noreply@theworkoutbuddy.app — check your spam or promotions folder if it doesn&apos;t arrive within a few minutes.
      </>
    ),
  },
  {
    q: "My Apple Health workouts or health data aren't showing up",
    a: (
      <>
        Health data syncs only in the iPhone app: when you open it, when you come back to it, and every 15 minutes while
        it&apos;s open. If nothing arrives, open the iPhone Settings app → Health → Data Access &amp; Devices → Workout
        Buddy and check that the data types are turned on, then reopen Workout Buddy.
      </>
    ),
  },
  {
    q: "Why don't I see heart-rate variability (HRV) from my Oura ring?",
    a: (
      <>
        Oura doesn&apos;t share HRV, VO₂ max or blood oxygen with Apple Health, so the app can&apos;t read them. Resting
        heart rate is worked out from the overnight heart rate the ring does share. An Apple Watch provides all of them.
      </>
    ),
  },
  {
    q: "How do I switch to a different plan?",
    a: (
      <>
        Go to Plan → <strong>Plan Settings</strong> → <strong>Archive Plan</strong>, then choose a new plan. Your logged
        workouts stay in your history.
      </>
    ),
  },
  {
    q: "How do I delete a workout?",
    a: <>Open the workout and use <strong>Delete Workout</strong> at the bottom of its page.</>,
  },
  {
    q: "Who can see my data?",
    a: (
      <>
        Only you, unless you join a group and choose what to share with it. Sleep, heart-rate measures and weight are
        never shared. See the <Link href="/privacy" className="underline">Privacy Policy</Link> for details.
      </>
    ),
  },
  {
    q: "How do I download or delete my data?",
    a: (
      <>
        Settings → <strong>Your Data</strong> downloads everything. Settings → <strong>Delete Account</strong> removes your
        account and all its data immediately and permanently.
      </>
    ),
  },
];

export default function SupportPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-10 text-sm leading-relaxed text-gray-300">
      <Link href="/" className="text-gray-400 hover:text-white">← Workout Buddy</Link>
      <h1 className="mt-4 text-3xl font-bold text-white">Support</h1>

      <section className="mt-6 rounded-2xl border border-gray-800 bg-gray-900 p-5">
        <h2 className="text-lg font-semibold text-white">Contact Us</h2>
        <p className="mt-2">
          Email{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-accent-300 hover:underline">{SUPPORT_EMAIL}</a>{" "}
          and we&apos;ll reply as soon as we can, usually within two days.
        </p>
        <p className="mt-2 text-gray-400">
          For a problem, it helps to include what you tapped, what you expected, what happened instead, your phone model,
          and a screenshot. Please don&apos;t send your password.
        </p>
      </section>

      <h2 className="mt-8 text-lg font-semibold text-white">Common Questions</h2>
      <div className="mt-3 space-y-2">
        {FAQS.map((f) => (
          <details key={f.q} className="rounded-xl border border-gray-800 bg-gray-900 px-4 py-3">
            <summary className="cursor-pointer font-semibold text-gray-100">{f.q}</summary>
            <p className="mt-2">{f.a}</p>
          </details>
        ))}
      </div>

      <p className="mt-8 text-gray-500">
        <Link href="/privacy" className="hover:text-gray-300">Privacy Policy</Link>
      </p>
    </main>
  );
}
