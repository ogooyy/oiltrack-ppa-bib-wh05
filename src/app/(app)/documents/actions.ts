"use server";

import { revalidatePath } from "next/cache";
import { callRpc } from "@/lib/server/rpc";
import { supabaseServer } from "@/lib/supabase/server";
import { getSession } from "@/lib/server/session";

export async function mrStatusAction(id: string, status: "PENDING_APPROVAL" | "APPROVED" | "VOIDED", reason?: string) {
  const res = await callRpc("set_mr_status", { p_id: id, p_status: status, p_reason: reason || null });
  if (res.ok) revalidatePath("/documents", "layout");
  return res;
}

const ALLOWED = ["title", "watermark", "signatures", "footer", "company", "subtitle"];
export async function saveTemplateAction(id: string, config: Record<string, unknown>, isOfficial: boolean) {
  const s = await getSession();
  if (!s?.can("SUPER_ADMIN")) return { ok: false as const, error: "Hanya Super Admin" };
  const clean = Object.fromEntries(Object.entries(config).filter(([k]) => ALLOWED.includes(k)));
  if (clean.signatures && (!Array.isArray(clean.signatures) || clean.signatures.length > 4)) return { ok: false as const, error: "Maksimal 4 kotak tanda tangan" };
  const sb = await supabaseServer();
  const { error, data } = await sb.from("document_templates").update({ config: clean, is_official: isOfficial, updated_at: new Date().toISOString() }).eq("id", id).select("id").maybeSingle();
  if (error || !data) return { ok: false as const, error: error?.message ?? "Tidak tersimpan" };
  revalidatePath("/documents/templates");
  return { ok: true as const };
}
