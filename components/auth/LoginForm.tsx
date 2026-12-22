"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import { safeNextPath } from "@/lib/next-path";
import { sendResetEmail } from "@/lib/supabase/reset";

export default function LoginForm() {
  const router = useRouter();
  const supabase = createClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Forgot password state
  const [forgotMode, setForgotMode] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [resent, setResent] = useState(false);

  const resendConfirmation = async () => {
    setError("");
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: email.trim().toLowerCase(),
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) setError(error.message);
    else setResent(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });

    if (error) {
      // Supabase returns generic messages — make common ones user-friendly
      const msg = error.message.toLowerCase();
      if (msg.includes("email not confirmed")) {
        setUnconfirmed(true);
        setError("Please confirm your email first. Tap the link we sent you, then sign in.");
      } else if (msg.includes("invalid login") || msg.includes("invalid credentials")) {
        setError("Incorrect email or password. Please try again.");
      } else {
        setError(error.message);
      }
      setLoading(false);
      return;
    }

    // Use a full page navigation instead of router.push so the browser sends
    // a fresh request with the newly-set session cookie — prevents the middleware
    // from seeing a stale (empty) cookie and bouncing back to /login.
    const next = safeNextPath(new URLSearchParams(window.location.search).get("redirectTo"));
    window.location.href = next ?? "/dashboard";
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) { setError("Please enter your email address."); return; }
    setError("");
    setLoading(true);

    const { error } = await sendResetEmail(email.trim(), window.location.origin);

    setLoading(false);
    if (error) { setError(error.message); return; }
    setResetSent(true);
  };

  // ── Forgot password mode ──────────────────────────────────────────────────
  if (forgotMode) {
    if (resetSent) {
      return (
        <div className="space-y-4 text-center">
          <div className="text-4xl">📬</div>
          <p className="text-white font-semibold">Check Your Email</p>
          <p className="text-sm text-gray-400">
            We sent a password reset link to <span className="text-orange-400">{email}</span>.
            Tap the link in the email to set a new password. It works in any browser. Then come back
            here and sign in.
          </p>
          <button
            onClick={() => { setForgotMode(false); setResetSent(false); }}
            className="text-sm text-orange-400 hover:underline"
          >
            ← Back to sign in
          </button>
        </div>
      );
    }

    return (
      <form onSubmit={handleForgotPassword} className="space-y-4">
        <div>
          <p className="text-white font-semibold mb-1">Reset Your Password</p>
          <p className="text-sm text-gray-400">Enter your email and we'll send you a reset link.</p>
        </div>
        <Input
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          required
        />
        {error && <p className="text-sm text-red-400">{error}</p>}
        <Button type="submit" loading={loading} className="w-full">
          Send Reset Link
        </Button>
        <button
          type="button"
          onClick={() => { setForgotMode(false); setError(""); }}
          className="w-full text-center text-sm text-gray-500 hover:text-gray-300"
        >
          ← Back to sign in
        </button>
      </form>
    );
  }

  // ── Normal login mode ─────────────────────────────────────────────────────
  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Input
        label="Email"
        type="email"
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect="off"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="you@example.com"
        required
      />
      <Input
        label="Password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="••••••••"
        required
      />
      {error && <p className="text-sm text-red-400">{error}</p>}
      {unconfirmed && (
        resent
          ? <p className="text-sm text-gray-300">Sent. Check your inbox (and the Spam or Updates folder).</p>
          : <button type="button" onClick={resendConfirmation} className="text-sm text-orange-400 hover:underline">Resend Confirmation Email</button>
      )}
      <Button type="submit" loading={loading} className="w-full">
        Sign In
      </Button>
      <button
        type="button"
        onClick={() => { setForgotMode(true); setError(""); }}
        className="w-full text-center text-sm text-gray-500 hover:text-gray-300"
      >
        Forgot password?
      </button>
    </form>
  );
}
