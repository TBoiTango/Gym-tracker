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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    const { error } = await supabase.auth.signUp({ email, password });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    // Profile row is created automatically by a Supabase database trigger
    // (handle_new_user) the instant the auth.users record is created.
    // Do NOT insert here — it races against the auth commit and causes FK errors.

    // Came from a group invite? Remember it so onboarding can return there.
    const next = new URLSearchParams(window.location.search).get("redirectTo");
    if (isInvitePath(next)) document.cookie = `${NEXT_COOKIE}=${encodeURIComponent(next)}; path=/; max-age=86400; samesite=lax`;

    // After signup, show the welcome/onboarding screen before setup.
    router.push("/welcome");
    router.refresh();
  };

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
