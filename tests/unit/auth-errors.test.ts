import { describe, expect, it } from "vitest";
import { authFault, checkAuthForm, TAKEN } from "../../src/lib/auth-errors";

describe("what the sign-in screen says", () => {
  it("names every missing or wrong field before asking the server", () => {
    expect(checkAuthForm("signup", "", "").map((f) => f.field)).toEqual(["email", "password"]);
    for (const bad of ["name", "name@", "name@example", "a b@example.com", "name@example."]) expect(checkAuthForm("signin", bad, "x")[0].field).toBe("email");
    expect(checkAuthForm("signup", "name@example.com", "1234567")[0]).toMatchObject({ field: "password", text: expect.stringContaining("קצרה") });
    expect(checkAuthForm("signup", " name@example.com ", "12345678")).toEqual([]);
  });

  it("does not judge the length of an existing password, and asks only for what the step needs", () => {
    expect(checkAuthForm("signin", "name@example.com", "short")).toEqual([]);
    expect(checkAuthForm("forgot", "name@example.com", "")).toEqual([]);
    expect(checkAuthForm("password", "", "12345678")).toEqual([]);
  });

  it("says what went wrong and offers the way out", () => {
    expect(authFault("signin", { code: "invalid_credentials" })).toMatchObject({ field: "password", next: "forgot" });
    expect(authFault("signup", { code: "user_already_exists" })).toBe(TAKEN);
    expect(authFault("signup", { code: "weak_password", reasons: ["length"] }).text).toContain("קצרה");
    expect(authFault("signup", { code: "weak_password", reasons: ["pwned"] }).text).not.toContain("קצרה");
    expect(authFault("signin", { code: "over_request_rate_limit" }).text).toContain("כמה דקות");
    expect(authFault("signup", { code: "unexpected_failure", message: "Database error saving new user" }).text).toContain("סגורה");
    expect(authFault("signin", { message: "User is banned" }).text).toContain("מושהה");
    expect(authFault("signin", { name: "AuthRetryableFetchError", message: "fetch failed" }).text).toContain("אין חיבור");
  });

  it("an unknown fault never shows the words of the server", () => {
    for (const step of ["signin", "signup", "forgot", "password"] as const) expect(authFault(step, { code: "new_code", message: "Internal boom" }).text).not.toMatch(/[a-z]/i);
  });
});
