"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { getSession } from "@/lib/server/session";
import { rateLimit } from "@/lib/server/rate-limit";
import { env } from "@/lib/env";
import type { ActionResult } from "@/lib/server/rpc";

const ROLES = ["SUPER_ADMIN", "ADMIN", "OPERATOR", "OILMAN", "GENERAL", "VENDOR", "SUPERVISOR", "SUPPLY_PIC", "LUBE_PIC", "VIEWER"] as const;

async function guard() {
  const s = await getSession();
  if (!s?.can("SUPER_ADMIN")) throw new Error("Hanya Super Admin");
  return s;
}

/**
 * Invite = create the auth user (flagged as invited, so the DB activates the profile) and
 * return a one-time activation link. Admin shares the link through a trusted channel; no
 * default password is ever set.
 */
export async function inviteUserAction(input: { email: string; full_name: string; roles: { role_code: string; location_id: string | null }[]; origin: string }): Promise<ActionResult<{ link: string; email: string }>> {
  try { await guard(); } catch (e) { return { ok: false, code: "FORBIDDEN", error: (e as Error).message }; }
  if (!(await rateLimit("invite", 30, 60 * 60_000))) return { ok: false, code: "RATE", error: "Terlalu banyak undangan, coba lagi nanti" };
  const p = z.object({ email: z.string().trim().toLowerCase().email(), full_name: z.string().trim().min(2) }).safeParse(input);
  if (!p.success) return { ok: false, code: "VALIDATION", error: p.error.issues[0].message };
  const admin = supabaseAdmin();
  if (!admin) return { ok: false, code: "CONFIG", error: "SUPABASE_SECRET_KEY belum dikonfigurasi di server, undangan tidak bisa dibuat." };
  const origin = env.appUrl || input.origin;
  const { data, error } = await admin.auth.admin.generateLink({
    type: "invite", email: p.data.email,
    options: { data: { full_name: p.data.full_name }, redirectTo: `${origin}/auth/set-password` },
  });
  if (error || !data.user) return { ok: false, code: null, error: error?.message ?? "Gagal membuat undangan" };
  await admin.auth.admin.updateUserById(data.user.id, { app_metadata: { oiltrack_invited: true } });
  await admin.from("profiles").upsert({ id: data.user.id, email: p.data.email, full_name: p.data.full_name, is_active: true });
  const roles = input.roles.filter((r) => (ROLES as readonly string[]).includes(r.role_code));
  if (roles.length) await admin.from("user_roles").upsert(roles.map((r) => ({ user_id: data.user.id, role_code: r.role_code, location_id: r.location_id || null })), { ignoreDuplicates: true });
  const link = `${origin}/auth/confirm?token_hash=${encodeURIComponent(data.properties.hashed_token)}&type=invite`;
  revalidatePath("/master/users");
  return { ok: true, data: { link, email: p.data.email } };
}

export async function resetLinkAction(email: string, origin: string): Promise<ActionResult<{ link: string }>> {
  try { await guard(); } catch (e) { return { ok: false, code: "FORBIDDEN", error: (e as Error).message }; }
  const admin = supabaseAdmin();
  if (!admin) return { ok: false, code: "CONFIG", error: "SUPABASE_SECRET_KEY belum dikonfigurasi." };
  const { data, error } = await admin.auth.admin.generateLink({ type: "recovery", email });
  if (error) return { ok: false, code: null, error: error.message };
  return { ok: true, data: { link: `${env.appUrl || origin}/auth/confirm?token_hash=${encodeURIComponent(data.properties.hashed_token)}&type=recovery` } };
}

export async function setRolesAction(userId: string, roles: { role_code: string; location_id: string | null }[]): Promise<ActionResult> {
  let s; try { s = await guard(); } catch (e) { return { ok: false, code: "FORBIDDEN", error: (e as Error).message }; }
  if (userId === s.userId && !roles.some((r) => r.role_code === "SUPER_ADMIN")) return { ok: false, code: "VALIDATION", error: "Anda tidak bisa mencabut role Super Admin milik sendiri." };
  const sb = await supabaseServer();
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
