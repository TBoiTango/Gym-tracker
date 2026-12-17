// Import workouts from files exported by a watch, bike computer or app.
import Link from "next/link";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/plan/server";
import FileImport from "@/components/files/FileImport";
import BackLink from "@/components/shell/BackLink";

export default async function ImportFilesPage() {
  const ctx = await getContext();
  if (!ctx) redirect("/login");

  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
      <div>
        <BackLink fallback={"/train"} className="text-sm text-gray-400 hover:text-white" />
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Import Workout Files</h1>
        <p className="mt-1 text-sm text-gray-400">
          Add workouts from any watch, bike computer or app that exports FIT, GPX or TCX files. You'll review them before
          anything is saved. A workout already in your log isn't added twice; the file fills in what it's missing (heart rate, power and the like), and a new one marks that day's planned workout done.
        </p>
      </div>

      <FileImport units={ctx.units} tz={ctx.tz} />

      <details className="rounded-2xl border border-gray-800 bg-gray-900 text-sm">
        <summary className="cursor-pointer p-4 font-semibold">Where to Get the Files</summary>
        <ul className="list-disc space-y-1.5 border-t border-gray-800 p-4 pl-8 text-gray-300">
          <li><strong>Garmin Connect:</strong> open an activity on the website → ⚙ → Export Original (FIT, in a .zip: unzip first) or Export to TCX/GPX.</li>
          <li><strong>Strava:</strong> open an activity on the website → ⋯ → Export Original or Export GPX. For everything at once, Settings → My Account → Download or Delete Your Account → Request your archive; its <code>activities</code> folder holds the files.</li>
          <li><strong>Zwift, Wahoo, COROS, Suunto, Polar:</strong> each app can export an activity as FIT or GPX.</li>
        </ul>
        <p className="border-t border-gray-800 p-4 text-xs text-gray-500">
          Files are read on this device. Only each workout's summary (type, time, distance, climbing, heart rate, power,
          cadence) is saved; the GPS track and location history are not uploaded.
        </p>
      </details>
    </main>
  );
}
