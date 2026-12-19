import Link from "next/link";
import type { Metadata } from "next";
import { PRIVACY_EMAIL } from "@/lib/contact";

export const metadata: Metadata = { title: "Privacy Policy · Workout Buddy" };

function H({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-8 text-lg font-semibold text-white">{children}</h2>;
}

// Public page: Apple requires a privacy policy for any app that reads HealthKit.
// Keep it in step with what the app actually does.
export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-10 text-sm leading-relaxed text-gray-300">
      <Link href="/" className="text-gray-400 hover:text-white">← Workout Buddy</Link>
      <h1 className="mt-4 text-3xl font-bold text-white">Privacy Policy</h1>
      <p className="mt-1 text-gray-500">Last updated December 17, 2026</p>

      <p className="mt-6">
        Workout Buddy is a training log and planner for triathlon and strength training. This page explains what it
        stores, why, and who can see it. Health and training data is private to you by default.
      </p>

      <H>What we store</H>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>Your account: email address and the name you choose.</li>
        <li>Your training: plans, goals, workouts you log, lifting sets, and notes.</li>
        <li>Workouts you import from Apple Health, if you connect it (see below).</li>
        <li>Workouts you import from FIT, GPX or TCX files (see below).</li>
        <li>Settings such as units, time zone and group sharing choices.</li>
      </ul>

      <H>Apple Health</H>
      <p className="mt-2">
        In the iPhone app you can connect Apple Health. With your permission the app reads your <strong>workouts</strong>{" "}
        (type, start and end time, duration, distance, active calories) and the <strong>heart rate</strong> recorded during them, to add
        them to your training log. It also reads <strong>daily step counts</strong> and, as one value per day, <strong>resting heart
        rate, heart-rate variability, VO₂ max, sleep</strong> (time asleep and sleep stages), <strong>respiratory rate, blood
        oxygen, active energy</strong> and <strong>exercise minutes</strong>, to show how your body is responding to training.
        Only if you turn on weight tracking does it read <strong>weight</strong> and <strong>body fat</strong>. Apple asks you
        about each type separately, and you can allow some and not others. It does not read nutrition, and it never writes to Apple Health.
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>Workouts are used to show your training to you and, if you choose, to groups you join. When you join a group you
          see every category it can see, all switched on, and you can switch any of them off before joining or at any time
          after. Steps, and sleep, resting heart rate, HRV and VO₂ max, can be shared this way. Weight, body fat and the other
          daily values are never shared with groups.</li>
        <li>It is never sold, never used for advertising or marketing, and never shared with data brokers.</li>
        <li>It is not sent to AI services.</li>
        <li>You can turn off access at any time in the iPhone Settings app under Health → Data Access &amp; Devices.</li>
        <li>Deleting an imported workout removes it from Workout Buddy, and it is not imported again. Settings → Manage
          imported workouts lets you disconnect and remove imported workouts in bulk.</li>
        <li>If an imported workout is one you already logged, it isn&apos;t added twice: its measurements fill in what your
          entry was missing (for example heart rate), and you can undo that on the workout&apos;s page. A new workout can also
          mark the matching workout on your plan as done.</li>
      </ul>

      <H>Workout files</H>
      <p className="mt-2">
        When you import a FIT, GPX or TCX file, it is read on your own device. Only a summary of each workout is saved
        (type, start and end time, duration, distance, climbing, heart rate, power, cadence and calories). The GPS track, and so
        your location history, is not uploaded or stored. As with Apple Health, a workout you already logged is filled in rather
        than added twice.
      </p>

      <H>Groups</H>
      <p className="mt-2">
        Groups are opt-in. When you join one you choose which categories its members may see (workouts, distance,
        duration, heart rate, plan adherence, daily steps, sleep and recovery), and you can change or turn them off at any time from the group&apos;s
        sharing settings or by leaving the group. Group owners and admins get no extra access to your data. Workouts
        imported from Strava are never shown to other people.
      </p>

      <H>AI features</H>
      <p className="mt-2">
        Some features (such as generating a workout) send the details needed for that request to Anthropic&apos;s Claude
        API. Suggestions are never applied to your plan without your approval.
      </p>

      <H>Where data is kept</H>
      <p className="mt-2">
        Data is stored with Supabase (database and sign-in) and the website is served by Vercel. Access is limited by
        per-user security rules in the database, so other users cannot read your records.
      </p>

      <H>Your choices</H>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>Download all your data at any time from Settings → Your data.</li>
        <li>Delete individual workouts from their detail page.</li>
        <li>Delete your account and all its data at any time from Settings → Delete account. Deletion is immediate and permanent.</li>
      </ul>

      <H>Contact</H>
      <p className="mt-2">
        Questions about privacy: email{" "}
        <a href={`mailto:${PRIVACY_EMAIL}`} className="underline">{PRIVACY_EMAIL}</a>. For anything else, see{" "}
        <Link href="/support" className="underline">Support</Link>.
      </p>
    </main>
  );
}
