"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { callRpc, type ActionResult } from "@/lib/server/rpc";

const uuid = z.string().uuid();
const qty = z.coerce.number().finite().nonnegative();

const receivingSchema = z.object({
  idempotency_key: uuid,
  vendor_id: uuid,
  vendor_do_no: z.string().trim().min(1, "Nomor DO wajib diisi").max(60),
  po_no: z.string().trim().max(60).optional(),
  vehicle_no: z.string().trim().max(30).optional(),
  driver_name: z.string().trim().max(80).optional(),
  receiver_name: z.string().trim().max(80).optional(),
  remarks: z.string().trim().max(500).optional(),
  confirm_duplicate_do: z.boolean().optional(),
  items: z.array(z.object({
    material_id: uuid,
    received_qty: qty, accepted_qty: qty, rejected_qty: qty,
    packaging_type: z.string().max(40).optional(), packaging_count: z.union([qty, z.literal("")]).optional(),
    container_id: z.union([uuid, z.literal("")]).optional(), batch_no: z.string().max(40).optional(),
    non_fillup_reason: z.string().max(300).optional(), notes: z.string().max(300).optional(),
    allocations: z.array(z.object({ fillup_item_id: uuid, qty })).default([]),
  })).min(1, "Minimal satu material"),
});

export async function postReceivingAction(input: unknown): Promise<ActionResult<{ id: string; receiving_no: string; duplicate: boolean }>> {
  const p = receivingSchema.safeParse(input);
  if (!p.success) return { ok: false, code: "VALIDATION", error: p.error.issues[0].message };
  const res = await callRpc<{ id: string; receiving_no: string; duplicate: boolean }>("post_receiving", { p: p.data });
  if (res.ok) { revalidatePath("/", "layout"); }
  return res;
}

const issuingSchema = z.object({
  idempotency_key: uuid,
  department_id: uuid,
  destination_location_id: z.union([uuid, z.literal("")]).optional(),
  destination_text: z.string().trim().max(120).optional(),
  requester_name: z.string().trim().min(1, "Nama requester wajib diisi").max(80),
  employee_id: z.string().trim().max(30).optional(),
  equipment_no: z.string().trim().max(40).optional(),
  cost_center: z.string().trim().max(40).optional(),
  work_order_no: z.string().trim().max(40).optional(),
  pic_name: z.string().trim().max(80).optional(),
  purpose: z.string().trim().max(200).optional(),
  remarks: z.string().trim().max(500).optional(),
  items: z.array(z.object({ material_id: uuid, requested_qty: qty, issued_qty: z.coerce.number().positive("Issued qty harus > 0"), packaging: z.string().max(40).optional(), notes: z.string().max(300).optional() })).min(1, "Minimal satu material"),
});

export async function postIssuingAction(input: unknown): Promise<ActionResult<{ id: string; issuing_no: string; mr_id: string; mr_no: string; duplicate: boolean }>> {
  const p = issuingSchema.safeParse(input);
  if (!p.success) return { ok: false, code: "VALIDATION", error: p.error.issues[0].message };
  const res = await callRpc<{ id: string; issuing_no: string; mr_id: string; mr_no: string; duplicate: boolean }>("post_issuing", { p: p.data });
  if (res.ok) revalidatePath("/", "layout");
  return res;
}

export async function reverseAction(kind: "issuing" | "receiving", id: string, reason: string): Promise<ActionResult> {
  if (!uuid.safeParse(id).success) return { ok: false, code: "VALIDATION", error: "ID tidak valid" };
  const res = await callRpc(kind === "issuing" ? "reverse_issuing" : "reverse_receiving", { p_id: id, p_reason: reason });
  if (res.ok) revalidatePath("/", "layout");
  return res;
}

export async function checkDuplicateDoAction(vendorId: string, doNo: string) {
  if (!uuid.safeParse(vendorId).success || !doNo.trim()) return [];
  const res = await callRpc<{ receiving_no: string; received_at: string }[]>("check_duplicate_do", { p_vendor: vendorId, p_do: doNo });
  return res.ok ? res.data : [];
}

/* ---------- Transfer ---------- */
const transferSchema = z.object({
  idempotency_key: uuid, lube_station_id: uuid,
  requester_name: z.string().trim().max(80).optional(), sender_name: z.string().trim().max(80).optional(),
  receiver_name: z.string().trim().max(80).optional(), driver_name: z.string().trim().max(80).optional(),
  vehicle_no: z.string().trim().max(30).optional(), remarks: z.string().trim().max(500).optional(),
  items: z.array(z.object({ material_id: uuid, qty: z.coerce.number().positive("Qty harus > 0"), packaging: z.string().max(40).optional(), container_id: z.union([uuid, z.literal("")]).optional(), notes: z.string().max(300).optional() })).min(1, "Minimal satu material"),
});
export async function createTransferAction(input: unknown) {
  const p = transferSchema.safeParse(input);
  if (!p.success) return { ok: false as const, code: "VALIDATION", error: p.error.issues[0].message };
  const res = await callRpc<{ id: string; transfer_no: string; duplicate: boolean }>("create_transfer", { p: p.data });
  if (res.ok) revalidatePath("/", "layout");
  return res;
}
export async function transferAction(id: string, action: "APPROVE" | "DISPATCH" | "CANCEL", reason?: string) {
  const res = await callRpc("transfer_action", { p_id: id, p_action: action, p_reason: reason ?? null });
  if (res.ok) revalidatePath("/", "layout");
  return res;
}
export async function receiveTransferAction(input: { transfer_id: string; idempotency_key: string; receiver_name?: string; notes?: string; items: { transfer_item_id: string; received_qty: number }[] }) {
  const res = await callRpc("receive_transfer", { p: input });
  if (res.ok) revalidatePath("/", "layout");
  return res;
}
export async function resolveDiscrepancyAction(itemId: string, qtyV: number, resolution: "RETURN_TO_ORIGIN" | "WRITE_OFF", reason: string) {
  const res = await callRpc("resolve_transfer_discrepancy", { p_item: itemId, p_qty: qtyV, p_resolution: resolution, p_reason: reason });
  if (res.ok) revalidatePath("/", "layout");
  return res;
}

/* ---------- Opname & adjustment ---------- */
export async function submitOpnameAction(input: { idempotency_key: string; location_id?: string; notes?: string; items: { material_id: string; physical_qty: number; reason?: string }[] }) {
  if (!input.items.length) return { ok: false as const, code: "VALIDATION", error: "Minimal satu material dihitung" };
  const res = await callRpc<{ id: string; opname_no: string; has_variance: boolean; duplicate: boolean }>("submit_opname", { p: input });
  if (res.ok) revalidatePath("/", "layout");
  return res;
}
export async function approveOpnameAction(id: string, approve: boolean, reason?: string) {
  const res = await callRpc("approve_opname", { p_id: id, p_approve: approve, p_reason: reason ?? null });
  if (res.ok) revalidatePath("/", "layout");
  return res;
}
export async function requestAdjustmentAction(input: { idempotency_key: string; material_id: string; direction: "IN" | "OUT"; qty: number; reason: string; location_id?: string }) {
  const res = await callRpc<{ id: string; adjustment_no: string }>("request_adjustment", { p: input });
  if (res.ok) revalidatePath("/", "layout");
  return res;
}
export async function approveAdjustmentAction(id: string, approve: boolean, reason?: string) {
  const res = await callRpc("approve_adjustment", { p_id: id, p_approve: approve, p_reason: reason ?? null });
  if (res.ok) revalidatePath("/", "layout");
  return res;
}
