import { describe, it, expect } from "vitest";
import { loginToEmail, displayLogin, usernameSchema, USERNAME_DOMAIN } from "@/lib/validation";

describe("username accounts", () => {
  it("maps a bare username to the internal domain and keeps real emails", () => {
    expect(loginToEmail(" Budi.S ")).toBe(`budi.s@${USERNAME_DOMAIN}`);
    expect(loginToEmail("Admin@PPA.co.id")).toBe("admin@ppa.co.id");
  });
  it("shows internal addresses as the bare username", () => {
    expect(displayLogin(`oilman01@${USERNAME_DOMAIN}`)).toEqual({ login: "oilman01", isUsername: true });
    expect(displayLogin("admin@ppa.co.id")).toEqual({ login: "admin@ppa.co.id", isUsername: false });
  });
  it("validates username shape", () => {
    expect(usernameSchema.safeParse("oilman_01").success).toBe(true);
    expect(usernameSchema.safeParse("ab").success).toBe(false);
    expect(usernameSchema.safeParse("budi santoso").success).toBe(false);
    expect(usernameSchema.safeParse("a@b").success).toBe(false);
  });
});
