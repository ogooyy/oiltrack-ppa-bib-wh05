"use server";

import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { getSession } from "@/lib/server/session";
import type { ActionResult } from "@/lib/server/rpc";

const EDITABLE: Record<string, "text" | "int" | "bool" | "intlist" | "longtext"> = {
  company_name: "text", jobsite: "text", department: "text", consumption_window_days: "int", aging_buckets: "intlist",
  container_return_days: "int", fillup_due_soon_days: "int", email_auto_send_after_approval: "bool", email_from: "text",
  email_subject_template: "text", email_body_template: "longtext", transfer_creates_mr: "bool",
};

async function admin() { const s = await getSession(); return s?.can("SUPER_ADMIN") ? s : null; }

export async function saveSettingAction(key: string, raw: string): Promise<ActionResult> {
  const s = await admin(); if (!s) return { ok: false, code: "FORBIDDEN", error: "Hanya Super Admin" };
  const t = EDITABLE[key]; if (!t) return { ok: false, code: "VALIDATION", error: "Setting tidak bisa diubah dari UI" };
  let value: unknown = raw;
  if (t === "int") { const n = Number(raw); if (!Number.isInteger(n) || n < 1 || n > 365) return { ok: false, code: "VALIDATION", error: "Harus bilangan bulat 1–365" }; value = n; }
  if (t === "bool") value = raw === "true";
  if (t === "intlist") { const l = raw.split(/[,\s]+/).filter(Boolean).map(Number); if (l.length !== 3 || l.some((x) => !Number.isInteger(x) || x < 1) || !(l[0] < l[1] && l[1] < l[2])) return { ok: false, code: "VALIDATION", error: "Isi 3 angka naik, mis. 7, 14, 30" }; value = l; }
  const sb = await supabaseServer();
  const { error } = await sb.from("system_settings").update({ value, updated_at: new Date().toISOString(), updated_by: s.userId }).eq("key", key);
  if (error) return { ok: false, code: null, error: error.message };
  revalidatePath("/", "layout");
  return { ok: true, data: {} };
}

export async function saveShiftAction(shiftNo: number, start: string, end: string, name: string): Promise<ActionResult> {
  const s = await admin(); if (!s) return { ok: false, code: "FORBIDDEN", error: "Hanya Super Admin" };
  if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end) || start === end) return { ok: false, code: "VALIDATION", error: "Jam tidak valid" };
  const sb = await supabaseServer();
  const { error } = await sb.from("shift_definitions").update({ start_time: start, end_time: end, name }).eq("shift_no", shiftNo);
  if (error) return { ok: false, code: null, error: error.message };
  revalidatePath("/", "layout");
  return { ok: true, data: {} };
}

export async function saveDocTypeAction(code: string, prefix: string, pattern: string): Promise<ActionResult> {
  const s = await admin(); if (!s) return { ok: false, code: "FORBIDDEN", error: "Hanya Super Admin" };
  if (!/^[A-Z0-9]{1,8}$/.test(prefix)) return { ok: false, code: "VALIDATION", error: "Prefix 1–8 huruf/angka kapital" };
  if (!/\{SEQ:\d\}/.test(pattern) || pattern.length > 60) return { ok: false, code: "VALIDATION", error: "Pattern wajib memuat {SEQ:n}, mis. {PREFIX}-{WH}-{YYYYMM}-{SEQ:4}" };
  const sb = await supabaseServer();
  const { error } = await sb.from("document_types").update({ prefix, pattern }).eq("code", code);
  if (error) return { ok: false, code: null, error: error.message };
  revalidatePath("/master/settings");
  return { ok: true, data: {} };
}
