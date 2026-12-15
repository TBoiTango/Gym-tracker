// The sharing checklist shown when creating, joining or adjusting a group.
// Plain checkboxes inside the parent <form>, so it works without client JS.
import { SHARE_CATEGORIES, type ShareSettings } from "@/lib/groups";

export default function ShareToggles({ value }: { value: ShareSettings }) {
  return (
    <fieldset className="space-y-2">
      <legend className="sr-only">What you share with this group</legend>
      {SHARE_CATEGORIES.map((c) => (
        <label
          key={c.key}
          className="flex cursor-pointer items-start gap-3 rounded-xl border border-gray-800 bg-gray-950/40 p-3 has-[:checked]:border-accent-500/50"
        >
          <input
            type="checkbox"
            name={c.key}
            defaultChecked={value[c.key]}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[rgb(var(--accent-500))]"
          />
          <span>
            <span className="block text-sm font-medium">{c.label}</span>
            <span className="block text-xs text-gray-400">{c.detail}</span>
          </span>
        </label>
      ))}
      <p className="pt-1 text-xs text-gray-500">
        Group owners and admins see exactly what everyone else sees, nothing more. Weight, steps and GPS routes will
        get their own switches once those can be synced from Apple Health. Workouts imported from Strava are never shown to
        others, because Strava's terms don't allow it.
      </p>
    </fieldset>
  );
}
