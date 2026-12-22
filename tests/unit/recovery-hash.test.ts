import { describe, expect, it } from "vitest";
import { readRecoveryHash } from "@/lib/supabase/reset";

describe("readRecoveryHash", () => {
  it("reads the session from a reset link", () => {
    expect(readRecoveryHash("#access_token=a.b.c&expires_in=3600&refresh_token=r1&token_type=bearer&type=recovery")).toEqual({
      kind: "tokens",
      access_token: "a.b.c",
      refresh_token: "r1",
    });
  });
  it("reports an expired or used link", () => {
    expect(readRecoveryHash("#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired")).toEqual({
      kind: "error",
      message: "Email link is invalid or has expired",
    });
  });
  it("ignores a page with nothing after the #", () => {
    expect(readRecoveryHash("")).toBeNull();
    expect(readRecoveryHash("#section")).toBeNull();
  });
});
