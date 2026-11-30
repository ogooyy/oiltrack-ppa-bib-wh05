"use server";

import { revalidatePath } from "next/cache";
import { callRpc } from "@/lib/server/rpc";

export async function saveDnAction(input: { idempotency_key: string; movement_type: string; vendor_id?: string; origin_location_id?: string; destination_location_id: string; vehicle_no?: string; driver_name?: string; sender_name?: string; receiver_name?: string; ref_type?: string; ref_id?: string; ref_no?: string; notes?: string; items: { container_id: string; content_status: string; physical_condition: string; quantity?: number | null; remarks?: string }[] }) {
  if (!input.items.length) return { ok: false as const, code: "VALIDATION", error: "Pilih minimal satu container" };
  if (new Set(input.items.map((i) => i.container_id)).size !== input.items.length) return { ok: false as const, code: "VALIDATION", error: "Container yang sama dipilih dua kali" };
  const res = await callRpc<{ id: string; dn_no: string }>("save_delivery_note", { p: input });
  if (res.ok) revalidatePath("/containers", "layout");
  return res;
}
export async function dnAction(id: string, action: "ISSUE" | "IN_TRANSIT" | "CONFIRM" | "CANCEL", receiver?: string, reason?: string) {
  const res = await callRpc<{ status: string }>("dn_action", { p_id: id, p_action: action, p_receiver: receiver || null, p_reason: reason || null });
  if (res.ok) revalidatePath("/", "layout");
  return res;
}
export async function containerStatusAction(id: string, status: string, reason: string) {
  const res = await callRpc("set_container_status", { p_id: id, p_status: status, p_reason: reason });
  if (res.ok) revalidatePath("/containers", "layout");
  return res;
}
