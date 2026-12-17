"use client";
// Shows a freshly created invite link once, with copy / share buttons.
import { useEffect, useState } from "react";

export default function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare("share" in navigator), []);
  return (
    <div className="space-y-2 rounded-xl border border-accent-500/40 bg-accent-500/5 p-3">
      <p className="text-sm font-medium">Invite Link</p>
      <p className="break-all rounded-lg bg-gray-950 p-2 font-mono text-xs text-gray-300">{url}</p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={async () => {
            try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch {}
          }}
          className="flex-1 rounded-lg bg-accent-500 px-3 py-2 text-sm font-semibold text-on-color hover:bg-accent-400"
        >
          {copied ? "Copied" : "Copy Link"}
        </button>
        {canShare && (
          <button
            type="button"
            onClick={() => navigator.share({ title: "Join My Training Group", url }).catch(() => {})}
            className="flex-1 rounded-lg border border-gray-700 px-3 py-2 text-sm font-semibold text-gray-200 hover:bg-gray-800"
          >
            Share…
          </button>
        )}
      </div>
      <p className="text-xs text-gray-500">This is the only time the full link is shown. Anyone with it can ask to join until it expires.</p>
    </div>
  );
}
