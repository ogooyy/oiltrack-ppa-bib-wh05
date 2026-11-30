"use server";

import { revalidatePath } from "next/cache";
import { Resend } from "resend";
import { callRpc, type ActionResult } from "@/lib/server/rpc";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { getSession } from "@/lib/server/session";
import { rateLimit } from "@/lib/server/rate-limit";
import { env } from "@/lib/env";
import { buildDocModel, loadTemplate } from "@/lib/server/doc-models";
import { renderDocument } from "@/lib/server/pdf/documents";

export async function saveFillupAction(input: { id?: string; idempotency_key: string; vendor_id: string; eta_date?: string; priority: string; remarks?: string; items: { material_id: string; requested_qty: number; suggested_qty?: number | null; required_date?: string; notes?: string }[] }) {
  if (!input.items.length) return { ok: false as const, code: "VALIDATION", error: "Minimal satu material" };
  if (input.items.some((i) => !(i.requested_qty > 0))) return { ok: false as const, code: "VALIDATION", error: "Requested qty harus > 0" };
  const res = await callRpc<{ id: string }>("save_fillup", { p: input });
  if (res.ok) revalidatePath("/supply", "layout");
  return res;
}

export async function fillupTransitionAction(id: string, action: string, reason?: string) {
  const res = await callRpc<{ status: string }>("fillup_transition", { p_id: id, p_action: action, p_reason: reason || null });
  if (res.ok) {
    revalidatePath("/supply", "layout");
    if (action === "APPROVE") {
      // optional auto-send (disabled by default in System Settings)
      const sb = await supabaseServer();
      const { data } = await sb.from("system_settings").select("value").eq("key", "email_auto_send_after_approval").maybeSingle();
      if (data?.value === true) {
        const draft = await emailDraftAction(id);
        if (draft.ok && draft.data.to.length) await sendFillupEmailAction({ fillup_id: id, idempotency_key: `auto-${id}`, ...draft.data, attachPdf: true, attachXlsx: false });
      }
    }
  }
  return res;
}

export async function cancelLineAction(itemId: string, qty: number, reason: string) {
  const res = await callRpc("cancel_fillup_line", { p_item: itemId, p_qty: qty, p_reason: reason });
  if (res.ok) revalidatePath("/supply", "layout");
  return res;
}

export async function vendorConfirmAction(id: string, eta: string, by: string, channel: string, note: string) {
  const res = await callRpc("record_vendor_confirmation", { p_fillup: id, p_eta: eta || null, p_by: by || null, p_channel: channel || null, p_note: note || null });
  if (res.ok) revalidatePath("/supply", "layout");
  return res;
}

/** Default email (template from System Settings, recipients from Vendor Master — never invented). */
export async function emailDraftAction(fillupId: string): Promise<ActionResult<{ to: string[]; cc: string[]; subject: string; body: string }>> {
  const sb = await supabaseServer();
  const [{ data: h }, { data: st }] = await Promise.all([
    sb.from("fillup_headers").select("fillup_no, vendors(name, primary_email, additional_emails, cc_emails)").eq("id", fillupId).maybeSingle(),
    sb.from("system_settings").select("key, value").in("key", ["email_subject_template", "email_body_template"]),
  ]);
  if (!h) return { ok: false, code: "NOT_FOUND", error: "Fill Up tidak ditemukan" };
  const v = h.vendors as unknown as { name: string; primary_email: string | null; additional_emails: string[]; cc_emails: string[] };
  const tpl = Object.fromEntries((st ?? []).map((x) => [x.key, String(x.value)]));
  const fill = (s: string) => s.replaceAll("{FillUpNumber}", h.fillup_no ?? "").replaceAll("{VendorName}", v.name);
  return { ok: true, data: {
    to: [v.primary_email, ...(v.additional_emails ?? [])].filter(Boolean) as string[], cc: v.cc_emails ?? [],
    subject: fill(tpl.email_subject_template ?? "[FILL UP REQUEST] – WH05 PPA BIB – {FillUpNumber} – {VendorName}"), body: fill(tpl.email_body_template ?? ""),
  } };
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * Outbox flow: DB authorizes + records (idempotent) -> provider call -> DB records the TRUE result.
 * Status becomes SENT only when the provider accepted the request; no fake success without API key.
 */
export async function sendFillupEmailAction(input: { fillup_id: string; idempotency_key: string; to: string[]; cc: string[]; subject: string; body: string; attachPdf: boolean; attachXlsx: boolean; outboxId?: string }): Promise<ActionResult<{ status: string; message?: string }>> {
  const s = await getSession();
  if (!s?.can("SUPPLY_PIC", "SUPERVISOR")) return { ok: false, code: "FORBIDDEN", error: "Hanya Supply PIC / Supervisor" };
  if (!(await rateLimit(`email:${s.userId}`, 20, 60 * 60_000))) return { ok: false, code: "RATE", error: "Terlalu banyak pengiriman email" };
  if (input.outboxId) {
    const sbr = await supabaseServer();
    const { data: ob } = await sbr.from("email_outbox").select("to_emails, cc_emails, subject, body_text, attachments, fillup_id").eq("id", input.outboxId).maybeSingle();
    if (!ob || ob.fillup_id !== input.fillup_id) return { ok: false, code: "NOT_FOUND", error: "Outbox tidak ditemukan" };
    const att = (ob.attachments ?? []) as string[];
    input = { ...input, to: ob.to_emails, cc: ob.cc_emails, subject: ob.subject, body: ob.body_text, attachPdf: att.includes("fillup.pdf"), attachXlsx: att.includes("fillup.xlsx") };
  }
  const to = input.to.map((x) => x.trim().toLowerCase()).filter(Boolean);
  const cc = input.cc.map((x) => x.trim().toLowerCase()).filter(Boolean);
  const bad = [...to, ...cc].find((x) => !EMAIL.test(x));
  if (bad) return { ok: false, code: "VALIDATION", error: `Email tidak valid: ${bad}` };
  if (!to.length) return { ok: false, code: "VALIDATION", error: "Penerima kosong — isi email vendor di Vendor Master" };

  let outboxId = input.outboxId;
  if (!outboxId) {
    const q = await callRpc<{ id: string; status: string; duplicate: boolean }>("queue_fillup_email", { p: { fillup_id: input.fillup_id, idempotency_key: input.idempotency_key, to, cc, subject: input.subject, body: input.body,
      attachments: [input.attachPdf && "fillup.pdf", input.attachXlsx && "fillup.xlsx"].filter(Boolean) } });
    if (!q.ok) return q;
    if (q.data.duplicate && q.data.status !== "PENDING" && q.data.status !== "FAILED") return { ok: true, data: { status: q.data.status, message: "Email ini sudah diproses sebelumnya" } };
    outboxId = q.data.id;
  } else {
    const r = await callRpc("retry_email", { p_outbox: outboxId });
    if (!r.ok) return r;
  }
  const admin = supabaseAdmin();
  if (!admin) return { ok: false, code: "CONFIG", error: "Email ter-antri, tetapi server belum punya SUPABASE_SECRET_KEY untuk memproses outbox." };
  const { data: claimed } = await admin.rpc("mark_email_sending", { p_outbox: outboxId });
  if (!claimed) return { ok: true, data: { status: "SENDING", message: "Sedang diproses" } };

  if (!env.resendApiKey || !env.emailFrom) {
    await admin.rpc("record_email_result", { p_outbox: outboxId, p_success: false, p_provider: "none", p_message_id: null, p_error: "Email provider belum dikonfigurasi (RESEND_API_KEY / EMAIL_FROM)" });
    revalidatePath("/supply", "layout");
    return { ok: false, code: "EMAIL_NOT_CONFIGURED", error: "Email belum dikirim: RESEND_API_KEY / EMAIL_FROM belum dikonfigurasi. Status dicatat FAILED dan bisa di-retry setelah konfigurasi." };
  }
  try {
    const sb = await supabaseServer();
    const attachments: { filename: string; content: Buffer }[] = [];
    const model = await buildDocModel(sb, "FU", input.fillup_id);
    if (model && input.attachPdf) attachments.push({ filename: `${model.docNo}.pdf`, content: Buffer.from(await renderDocument(await loadTemplate(sb, "FU"), model)) });
    if (model && input.attachXlsx) {
      const ExcelJS = (await import("exceljs")).default; const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet("Fill Up");
      ws.addRow([`FILL UP ${model.docNo}`]); model.headerFields.forEach((f) => ws.addRow(f)); ws.addRow([]); ws.addRow(model.columns.map((c) => c.label)); model.rows.forEach((r) => ws.addRow(r));
      attachments.push({ filename: `${model.docNo}.xlsx`, content: Buffer.from(await wb.xlsx.writeBuffer()) });
    }
    const resend = new Resend(env.resendApiKey);
    const { data, error } = await resend.emails.send({ from: env.emailFrom, to, cc: cc.length ? cc : undefined, subject: input.subject, text: input.body, attachments }, { idempotencyKey: `oiltrack-${outboxId}-${Date.now() >> 16}` });
    if (error || !data?.id) {
      await admin.rpc("record_email_result", { p_outbox: outboxId, p_success: false, p_provider: "resend", p_message_id: null, p_error: error?.message ?? "Unknown provider error" });
      revalidatePath("/supply", "layout");
      return { ok: false, code: "EMAIL_FAILED", error: `Provider menolak: ${error?.message ?? "unknown"}` };
    }
    await admin.rpc("record_email_result", { p_outbox: outboxId, p_success: true, p_provider: "resend", p_message_id: data.id, p_error: null });
    revalidatePath("/supply", "layout");
    return { ok: true, data: { status: "SENT", message: `Diterima provider (id ${data.id})` } };
  } catch (e) {
    await admin.rpc("record_email_result", { p_outbox: outboxId, p_success: false, p_provider: "resend", p_message_id: null, p_error: (e as Error).message });
    revalidatePath("/supply", "layout");
    return { ok: false, code: "EMAIL_FAILED", error: (e as Error).message };
  }
}
