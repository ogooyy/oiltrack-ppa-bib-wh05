"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { getSession } from "@/lib/server/session";
import { rateLimit } from "@/lib/server/rate-limit";
import { passwordSchema, usernameSchema, loginToEmail, displayLogin } from "@/lib/validation";
import type { ActionResult } from "@/lib/server/rpc";

const ROLES = ["SUPER_ADMIN", "ADMIN", "OPERATOR", "OILMAN", "GENERAL", "VENDOR", "SUPERVISOR", "SUPPLY_PIC", "LUBE_PIC", "VIEWER"] as const;

async function guard() {
  const s = await getSession();
  if (!s?.can("SUPER_ADMIN")) throw new Error("Hanya Super Admin");
  return s;
}

/** Super Admin stays reserved for email accounts; username accounts get every other role. */
const NO_SUPER_ADMIN = "Role Super Admin tidak bisa diberikan ke akun username (non-email).";

const profileSchema = z.object({
  full_name: z.string().trim().min(2, "Nama minimal 2 karakter"),
  employee_id: z.string().trim().max(40).optional().transform((v) => v || null),
});

async function vendorIdFor(roles: { role_code: string }[], vendorId: string | null | undefined) {
  if (!roles.some((r) => r.role_code === "VENDOR")) return { ok: true as const, value: null };
  if (!vendorId) return { ok: false as const, error: "Pilih vendor untuk akun VENDOR." };
  return { ok: true as const, value: vendorId };
}

/**
 * Create a username account (no email). The admin types the initial password; it must pass
 * the same strength rules as a self-chosen password, so no guessable default exists.
 */
export async function createUserAction(input: { username: string; full_name: string; employee_id?: string; password: string; roles: { role_code: string; location_id: string | null }[]; vendor_id?: string | null }): Promise<ActionResult<{ username: string }>> {
  let s; try { s = await guard(); } catch (e) { return { ok: false, code: "FORBIDDEN", error: (e as Error).message }; }
  if (!(await rateLimit("create-user", 30, 60 * 60_000))) return { ok: false, code: "RATE", error: "Terlalu banyak user dibuat, coba lagi nanti" };
  const u = usernameSchema.safeParse(input.username);
  if (!u.success) return { ok: false, code: "VALIDATION", error: u.error.issues[0].message };
  const pr = profileSchema.safeParse(input);
  if (!pr.success) return { ok: false, code: "VALIDATION", error: pr.error.issues[0].message };
  const pw = passwordSchema.safeParse(input.password);
  if (!pw.success) return { ok: false, code: "VALIDATION", error: `Password: ${pw.error.issues[0].message}` };
  const roles = input.roles.filter((r) => (ROLES as readonly string[]).includes(r.role_code));
  if (!roles.length) return { ok: false, code: "VALIDATION", error: "Pilih minimal satu role." };
  if (roles.some((r) => r.role_code === "SUPER_ADMIN")) return { ok: false, code: "VALIDATION", error: NO_SUPER_ADMIN };
  const vend = await vendorIdFor(roles, input.vendor_id);
  if (!vend.ok) return { ok: false, code: "VALIDATION", error: vend.error };
  const admin = supabaseAdmin();
  if (!admin) return { ok: false, code: "CONFIG", error: "SUPABASE_SECRET_KEY belum dikonfigurasi di server." };

  const email = loginToEmail(u.data);
  const { data, error } = await admin.auth.admin.createUser({
    email, password: pw.data, email_confirm: true,
    user_metadata: { full_name: pr.data.full_name, username: u.data },
    app_metadata: { oiltrack_invited: true },
  });
  if (error || !data.user) {
    const taken = /already|registered|exists/i.test(error?.message ?? "");
    return { ok: false, code: null, error: taken ? `Username "${u.data}" sudah dipakai.` : (error?.message ?? "Gagal membuat user") };
  }
  const id = data.user.id;
  const { error: pErr } = await admin.from("profiles").upsert({ id, email, full_name: pr.data.full_name, employee_id: pr.data.employee_id, is_active: true, vendor_id: vend.value });
  const { error: rErr } = await admin.from("user_roles").insert(roles.map((r) => ({ user_id: id, role_code: r.role_code, location_id: r.location_id || null, created_by: s.userId })));
  if (pErr || rErr) {
    await admin.auth.admin.deleteUser(id); // keep it all-or-nothing
    return { ok: false, code: null, error: (pErr ?? rErr)!.message };
  }
  revalidatePath("/master/users");
  return { ok: true, data: { username: u.data } };
}

export async function updateProfileAction(userId: string, input: { full_name: string; employee_id?: string }): Promise<ActionResult> {
  try { await guard(); } catch (e) { return { ok: false, code: "FORBIDDEN", error: (e as Error).message }; }
  const pr = profileSchema.safeParse(input);
  if (!pr.success) return { ok: false, code: "VALIDATION", error: pr.error.issues[0].message };
  const sb = await supabaseServer();
  const { error } = await sb.from("profiles").update({ full_name: pr.data.full_name, employee_id: pr.data.employee_id }).eq("id", userId);
  if (error) return { ok: false, code: null, error: error.message };
  revalidatePath("/master/users");
  return { ok: true, data: {} };
}

/** Admin sets a new password (users have no email to receive a reset link). */
export async function setPasswordAction(userId: string, password: string): Promise<ActionResult> {
  try { await guard(); } catch (e) { return { ok: false, code: "FORBIDDEN", error: (e as Error).message }; }
  const pw = passwordSchema.safeParse(password);
  if (!pw.success) return { ok: false, code: "VALIDATION", error: `Password: ${pw.error.issues[0].message}` };
  const admin = supabaseAdmin();
  if (!admin) return { ok: false, code: "CONFIG", error: "SUPABASE_SECRET_KEY belum dikonfigurasi di server." };
  const { error } = await admin.auth.admin.updateUserById(userId, { password: pw.data });
  if (error) return { ok: false, code: null, error: error.message };
  return { ok: true, data: {} };
}

/** Hard delete only for accounts without history; otherwise the admin must deactivate. */
export async function deleteUserAction(userId: string): Promise<ActionResult> {
  let s; try { s = await guard(); } catch (e) { return { ok: false, code: "FORBIDDEN", error: (e as Error).message }; }
  if (userId === s.userId) return { ok: false, code: "VALIDATION", error: "Tidak bisa menghapus akun sendiri." };
  const admin = supabaseAdmin();
  if (!admin) return { ok: false, code: "CONFIG", error: "SUPABASE_SECRET_KEY belum dikonfigurasi di server." };
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) {
    const linked = /foreign key|violates|database error/i.test(error.message);
    return { ok: false, code: null, error: linked ? "User ini sudah punya riwayat data, jadi tidak bisa dihapus. Nonaktifkan saja." : error.message };
  }
  revalidatePath("/master/users");
  return { ok: true, data: {} };
}

export async function setRolesAction(userId: string, roles: { role_code: string; location_id: string | null }[]): Promise<ActionResult> {
  let s; try { s = await guard(); } catch (e) { return { ok: false, code: "FORBIDDEN", error: (e as Error).message }; }
  if (userId === s.userId && !roles.some((r) => r.role_code === "SUPER_ADMIN")) return { ok: false, code: "VALIDATION", error: "Anda tidak bisa mencabut role Super Admin milik sendiri." };
  const sb = await supabaseServer();
  if (roles.some((r) => r.role_code === "SUPER_ADMIN")) {
    const { data: target } = await sb.from("profiles").select("email").eq("id", userId).single();
    if (displayLogin(target?.email).isUsername) return { ok: false, code: "VALIDATION", error: NO_SUPER_ADMIN };
  }
  const { error: dErr } = await sb.from("user_roles").delete().eq("user_id", userId);
  if (dErr) return { ok: false, code: null, error: dErr.message };
  const clean = roles.filter((r) => (ROLES as readonly string[]).includes(r.role_code)).map((r) => ({ user_id: userId, role_code: r.role_code, location_id: r.location_id || null, created_by: s.userId }));
  if (clean.length) { const { error } = await sb.from("user_roles").insert(clean); if (error) return { ok: false, code: null, error: error.message }; }
  revalidatePath("/master/users");
  return { ok: true, data: {} };
}

export async function setActiveAction(userId: string, active: boolean): Promise<ActionResult> {
  let s; try { s = await guard(); } catch (e) { return { ok: false, code: "FORBIDDEN", error: (e as Error).message }; }
  if (userId === s.userId) return { ok: false, code: "VALIDATION", error: "Tidak bisa menonaktifkan akun sendiri." };
  const sb = await supabaseServer();
  const { error } = await sb.from("profiles").update({ is_active: active }).eq("id", userId);
  if (error) return { ok: false, code: null, error: error.message };
  const admin = supabaseAdmin();
  if (admin) await admin.auth.admin.updateUserById(userId, { ban_duration: active ? "none" : "876000h" });
  revalidatePath("/master/users");
  return { ok: true, data: {} };
}
