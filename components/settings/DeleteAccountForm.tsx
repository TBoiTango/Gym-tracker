"use client";

import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { deleteAccount } from "@/app/(protected)/settings/delete-account/actions";

function Submit({ ready }: { ready: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      disabled={!ready || pending}
      className="w-full rounded-xl bg-red-600 py-3 text-sm font-semibold text-white disabled:opacity-40"
    >
      {pending ? "Deleting…" : "Permanently delete my account"}
    </button>
  );
}

export default function DeleteAccountForm({ email }: { email: string }) {
  const [state, action] = useFormState(deleteAccount, undefined);
  const [typed, setTyped] = useState("");
  const ready = typed.trim().toLowerCase() === email.toLowerCase();

  return (
    <form action={action} className="space-y-3">
      <label className="block text-sm text-gray-300">
        To confirm, type your account email <span className="font-semibold text-white">{email}</span>
        <input
          name="confirm_email"
          type="email"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          className="mt-2 w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2.5 text-white"
        />
      </label>
      {state?.error && <p className="text-sm text-red-400" role="alert">{state.error}</p>}
      <Submit ready={ready} />
    </form>
  );
}
