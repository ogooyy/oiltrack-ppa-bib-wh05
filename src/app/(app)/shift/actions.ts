"use server";

import { revalidatePath } from "next/cache";
import { callRpc } from "@/lib/server/rpc";

export async function openShiftAction(date: string | null, shift: number | null, pic: string | null) {
  const res = await callRpc<{ id: string }>("open_shift", { p_date: date, p_shift: shift, p_pic_name: pic });
  if (res.ok) revalidatePath("/shift");
  return res;
}
export async function closeShiftAction(id: string, notes: string, handover: string, handoverTo: string) {
  const res = await callRpc<{ version: number }>("close_shift", { p_shift_id: id, p_notes: notes || null, p_handover_notes: handover || null, p_handover_to: handoverTo || null });
  if (res.ok) revalidatePath("/", "layout");
  return res;
}
export async function reopenShiftAction(id: string, reason: string) {
  const res = await callRpc("reopen_shift", { p_shift_id: id, p_reason: reason });
  if (res.ok) revalidatePath("/", "layout");
  return res;
}
