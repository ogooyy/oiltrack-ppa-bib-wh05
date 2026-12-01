import { z } from "zod";

export const passwordSchema = z.string()
  .min(10, "Minimal 10 karakter")
  .regex(/[a-z]/, "Harus ada huruf kecil").regex(/[A-Z]/, "Harus ada huruf besar").regex(/\d/, "Harus ada angka");

/**
 * Accounts can sign in with a username instead of an email (field crews often have no
 * company email). A username maps to an internal address on a reserved domain that never
 * receives mail; the account is created already confirmed by an admin.
 */
export const USERNAME_DOMAIN = "users.oiltrack.local";
export const usernameSchema = z.string().trim().toLowerCase()
  .regex(/^[a-z0-9][a-z0-9._-]{2,31}$/, "Username 3–32 karakter: huruf, angka, titik, strip, garis bawah");

/** "budi" -> "budi@users.oiltrack.local"; a real email is returned as-is (lowercased). */
export function loginToEmail(login: string): string {
  const v = login.trim().toLowerCase();
  return v.includes("@") ? v : `${v}@${USERNAME_DOMAIN}`;
}

/** Inverse for display: internal addresses show as the bare username. */
export function displayLogin(email: string | null | undefined): { login: string; isUsername: boolean } {
  const e = (email ?? "").toLowerCase();
  return e.endsWith(`@${USERNAME_DOMAIN}`) ? { login: e.slice(0, -USERNAME_DOMAIN.length - 1), isUsername: true } : { login: e, isUsername: false };
}
