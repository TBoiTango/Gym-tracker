"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import { NEXT_COOKIE, isInvitePath } from "@/lib/next-path";

export default function SignupForm() {
  const router = useRouter();
  const supabase = createClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // Set once the account exists but the email still needs confirming.
  const [sentTo, setSentTo] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    const cleanEmail = email.trim().toLowerCase();
    // Remember an invite link so the confirmation link can return to it.
    const invite = new URLSearchParams(window.location.search).get("redirectTo");
    const next = isInvitePath(invite) ? invite : "/welcome";
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    // Profile row is created automatically by a Supabase database trigger
    // (handle_new_user) the instant the auth.users record is created.
    // Do NOT insert here — it races against the auth commit and causes FK errors.

    // Came from a group invite? Remember it so onboarding can return there.
    if (isInvitePath(invite)) document.cookie = `${NEXT_COOKIE}=${encodeURIComponent(invite)}; path=/; max-age=86400; samesite=lax`;

    // Email confirmation is on: there's no session until the link is tapped.
    // (Supabase also lands here, without saying so, if the email is already
    // registered, so this message never reveals whether an account exists.)
    if (!data.session) {
      setSentTo(cleanEmail);
      setLoading(false);
      return;
    }

    // After signup, show the welcome/onboarding screen before setup.
    router.push("/welcome");
    router.refresh();
  };

  if (sentTo) {
    return (
      <div className="space-y-4 rounded-xl border border-gray-700 bg-gray-900 p-5 text-center" role="status">
        <p className="text-3xl">📬</p>
        <p className="font-semibold text-white">Confirm Your Email</p>
        <p className="text-sm leading-relaxed text-gray-400">
          We sent a link to <span className="text-orange-400">{sentTo}</span>. Tap it to finish creating your account.
          If you open it on a different device or app, just sign in afterwards.
        </p>
        <p className="text-xs text-gray-500">Not there after a minute? Check your Spam or Updates folder.</p>
        <p className="text-xs text-gray-500">
          Already made an account with this email before? Then no new email comes. Sign in instead, or use
          Forgot Password on the sign-in page.
        </p>
        <a href="/login" className="block w-full rounded-xl border border-gray-700 py-3 text-sm font-semibold text-gray-300 hover:border-gray-500">
          Go to Sign In
        </a>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Input
        label="Email"
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="you@example.com"
        required
      />
      <Input
        label="Password"
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="At least 6 characters"
        minLength={6}
        required
      />
      {error && <p className="text-sm text-red-400">{error}</p>}
      <Button type="submit" loading={loading} className="w-full">
        Create Account
      </Button>
    </form>
  );
}
