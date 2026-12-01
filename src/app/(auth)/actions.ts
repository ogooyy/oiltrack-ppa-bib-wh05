"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer, supabaseAdmin } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/server/rate-limit";
import { passwordSchema, loginToEmail } from "@/lib/validation";

export type FormState = { error?: string; ok?: boolean } | undefined;

const loginSchema = z.object({
  email: z.string().trim().min(3, "Isi email atau username").transform(loginToEmail).pipe(z.string().email("Email atau username tidak valid")),
  password: z.string().min(1, "Password wajib diisi"),
});

export async function signInAction(_: FormState, form: FormData): Promise<FormState> {
  if (!(await rateLimit("login", 8, 10 * 60_000))) return { error: "Terlalu banyak percobaan login. Coba lagi dalam 10 menit." };
  const parsed = loginSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: "Email/username atau password salah." };
  const next = String(form.get("next") ?? "");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");
}

export async function signOutAction() {
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function setPasswordAction(_: FormState, form: FormData): Promise<FormState> {
  const pw = String(form.get("password") ?? "");
  if (pw !== String(form.get("confirm") ?? "")) return { error: "Konfirmasi password tidak sama." };
  const p = passwordSchema.safeParse(pw);
  if (!p.success) return { error: p.error.issues[0].message };
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { error: "Sesi undangan sudah kedaluwarsa. Minta admin membuat link aktivasi baru." };
  const { error } = await supabase.auth.updateUser({ password: pw });
  if (error) return { error: error.message };
  redirect("/dashboard");
}

/* ---------- One-time bootstrap of the first Super Admin ---------- */
const setupSchema = z.object({
  token: z.string().min(1, "Setup token wajib diisi"),
  fullName: z.string().trim().min(3, "Nama minimal 3 karakter"),
  email: z.string().trim().email("Email tidak valid"),
  password: passwordSchema,
});

export async function setupAction(_: FormState, form: FormData): Promise<FormState> {
  if (!(await rateLimit("setup", 5, 15 * 60_000))) return { error: "Terlalu banyak percobaan. Coba lagi nanti." };
  const admin = supabaseAdmin();
  const expected = process.env.SETUP_TOKEN ?? "";
  if (!admin || !expected) return { error: "Setup belum dikonfigurasi di server (SUPABASE_SECRET_KEY / SETUP_TOKEN)." };
  const p = setupSchema.safeParse({ token: form.get("token"), fullName: form.get("fullName"), email: form.get("email"), password: form.get("password") });
  if (!p.success) return { error: p.error.issues[0].message };
  const { timingSafeEqual } = await import("node:crypto");
  const a = Buffer.from(p.data.token), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { error: "Setup token salah." };
  const { data: exists } = await admin.rpc("has_super_admin");
  if (exists) return { error: "Super Admin sudah ada. Halaman setup sudah tidak berlaku." };
  const { data: created, error } = await admin.auth.admin.createUser({
    email: p.data.email, password: p.data.password, email_confirm: true,
    user_metadata: { full_name: p.data.fullName }, app_metadata: { oiltrack_invited: true },
  });
  if (error || !created.user) return { error: error?.message ?? "Gagal membuat user" };
  await admin.from("profiles").update({ full_name: p.data.fullName, is_active: true }).eq("id", created.user.id);
  const { error: rErr } = await admin.from("user_roles").insert({ user_id: created.user.id, role_code: "SUPER_ADMIN" });
  if (rErr) return { error: rErr.message };
  await admin.from("audit_logs").insert({ user_id: created.user.id, action: "BOOTSTRAP", module: "user_roles", record_id: created.user.id, new_value: { role: "SUPER_ADMIN", email: p.data.email } });
  return { ok: true };
}
