"use server";

import { revalidatePath } from "next/cache";
import ExcelJS from "exceljs";
import { callRpc, type ActionResult } from "@/lib/server/rpc";

export async function postOpeningAction(input: { idempotency_key: string; location_id: string; as_of?: string; items: { material_id: string; qty: number }[] }) {
  if (!input.items.length) return { ok: false as const, code: "VALIDATION", error: "Tidak ada baris" };
  const res = await callRpc<{ lines: number; duplicate: boolean }>("post_opening_stock", { p: { ...input, as_of: input.as_of || null } });
  if (res.ok) revalidatePath("/", "layout");
  return res;
}

export async function parseOpeningAction(form: FormData): Promise<ActionResult<{ material_code: string; qty: number }[]>> {
  const f = form.get("file");
  if (!(f instanceof File) || !f.size) return { ok: false, code: "VALIDATION", error: "Pilih file .xlsx" };
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(await f.arrayBuffer()); } catch { return { ok: false, code: "VALIDATION", error: "File tidak valid" }; }
  const ws = wb.worksheets[0];
  const out: { material_code: string; qty: number }[] = [];
  ws?.eachRow((r, i) => {
    if (i === 1) return;
    const code = String(r.getCell(1).value ?? "").trim().toUpperCase();
    const raw = r.getCell(2).value;
    const qty = Number(typeof raw === "object" && raw && "result" in raw ? (raw as { result: unknown }).result : raw);
    if (code) out.push({ material_code: code, qty });
  });
  return { ok: true, data: out };
}
