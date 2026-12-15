"use server";

import { revalidatePath } from "next/cache";
import { callRpc, type ActionResult } from "@/lib/server/rpc";

type J = Record<string, unknown>;

function done<T>(r: ActionResult<T>, ...paths: string[]) {
  if (r.ok) for (const p of paths) revalidatePath(p);
  return r;
}

const TRX_PATHS = ["/dashboard", "/history", "/readiness", "/plans", "/master/materials"];

export async function submitTrxAction(p: J) { return done(await callRpc<{ id: string; trx_no: string; saved: number; duplicate: boolean }>("submit_trx", { p }), ...TRX_PATHS); }
export async function editTrxAction(id: string, p: J) { return done(await callRpc<{ id: string; trx_no: string }>("edit_trx", { p_id: id, p }), ...TRX_PATHS); }
export async function voidTrxAction(id: string, reason: string) { return done(await callRpc("void_trx", { p_id: id, p_reason: reason }), ...TRX_PATHS); }

export async function createOutRequestAction(p: J) { return done(await callRpc<{ id: string; request_no: string }>("create_out_request", { p }), "/out-requests"); }
export async function decideOutRequestAction(id: string, approve: boolean, reason?: string) {
  return done(await callRpc<{ status: string; trx: { id: string; trx_no: string } | null }>("decide_out_request", { p_id: id, p_approve: approve, p_reason: reason ?? null }), "/out-requests", ...TRX_PATHS);
}
export async function cancelOutRequestAction(id: string) { return done(await callRpc("cancel_out_request", { p_id: id }), "/out-requests"); }

export async function saveMaterialAction(p: J) { return done(await callRpc<{ id: string }>("save_material", { p }), "/master/materials", "/dashboard", "/readiness"); }
export async function saveSlocAction(p: J) { return done(await callRpc<{ id: string }>("save_sloc", { p }), "/master/slocs"); }
export async function saveVendorAction(p: J) { return done(await callRpc<{ id: string }>("save_vendor_simple", { p }), "/master/vendors"); }
export async function savePlanAction(p: J) { return done(await callRpc<{ id: string }>("save_plan", { p }), "/plans"); }
export async function deletePlanAction(id: string) { return done(await callRpc("delete_plan", { p_id: id }), "/plans"); }
export async function saveIbcAction(p: J) { return done(await callRpc<{ id: string; ibc_no: string }>("save_ibc", { p }), "/ibc", "/dashboard"); }
export async function setUserVendorAction(userId: string, vendorId: string | null) { return done(await callRpc("set_user_vendor", { p_user: userId, p_vendor: vendorId }), "/master/users"); }

/** Import Excel rows (sudah di-parse di browser) satu per satu lewat RPC yang sama dengan input manual. */
export async function importRowsAction(kind: "material" | "sloc" | "vendor" | "plan", rows: J[]) {
  const fn = { material: "save_material", sloc: "save_sloc", vendor: "save_vendor_simple", plan: "save_plan" }[kind];
  let ok = 0; const errors: string[] = [];
  for (let i = 0; i < Math.min(rows.length, 2000); i++) {
    const r = await callRpc(fn, { p: rows[i] });
    if (r.ok) ok++; else errors.push(`Baris ${i + 2}: ${r.error}`);
  }
  revalidatePath({ material: "/master/materials", sloc: "/master/slocs", vendor: "/master/vendors", plan: "/plans" }[kind]);
  return { ok, failed: errors.length, errors: errors.slice(0, 20) };
}

/**
 * Import Data IN / OUT dari Excel (sudah di-parse & divalidasi di browser). Tiap transaksi diposting lewat RPC `submit_trx`
 * yang sama dengan form, jadi semua validasi wajib-isi & aturan stok database tetap berlaku (termasuk stok OUT tidak boleh minus).
 * Kunci idempotensi bersifat deterministik: transaksi identik yang diupload ulang dilewati (duplicate), bukan digandakan.
 * Urutan posting = urutan file.
 */
export async function importTrxAction(type: "IN" | "OUT", groups: { label: string; payload: J }[]) {
  const posted: { label: string; trxNo: string }[] = [];
  const duplicates: string[] = [];
  const failed: { label: string; error: string }[] = [];
  for (const g of groups.slice(0, 200)) {
    if (g.payload.type !== type || !g.payload.idempotencyKey) { failed.push({ label: g.label, error: "Payload tidak valid." }); continue; }
    const r = await callRpc<{ id: string; trx_no: string; saved: number; duplicate: boolean }>("submit_trx", { p: g.payload });
    if (!r.ok) failed.push({ label: g.label, error: r.error });
    else if (r.data.duplicate) duplicates.push(`${g.label} (${r.data.trx_no})`);
    else posted.push({ label: g.label, trxNo: r.data.trx_no });
  }
  if (posted.length) for (const p of TRX_PATHS) revalidatePath(p);
  return { posted, duplicates, failed };
}

// ---------- Stock opname ----------
const OPNAME_PATHS = ["/opname", "/stock", "/dashboard", "/readiness", "/master/materials"];
export async function submitOpnameAction(p: { idempotency_key: string; notes?: string; pic_name?: string; items: { material_id: string; physical_qty: number; reason?: string }[] }) {
  return done(await callRpc<{ id: string; opname_no: string; has_variance: boolean; duplicate: boolean }>("submit_opname", { p }), ...OPNAME_PATHS);
}
export async function decideOpnameAction(id: string, approve: boolean, reason?: string) {
  return done(await callRpc<{ id: string; adjustments: number }>("approve_opname", { p_id: id, p_approve: approve, p_reason: reason ?? null }), ...OPNAME_PATHS);
}
