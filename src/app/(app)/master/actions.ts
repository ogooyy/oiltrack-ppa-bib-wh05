"use server";

import { revalidatePath } from "next/cache";
import ExcelJS from "exceljs";
import { MASTERS, type MasterDef } from "@/lib/master-config";
import { supabaseServer } from "@/lib/supabase/server";
import { getSession } from "@/lib/server/session";
import type { ActionResult } from "@/lib/server/rpc";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function coerce(def: MasterDef, input: Record<string, unknown>, isNew: boolean): { row: Record<string, unknown>; error?: string } {
  const row: Record<string, unknown> = {};
  for (const f of def.fields) {
    let v = input[f.name];
    if (v === undefined && !isNew) continue;
    if (typeof v === "string") v = v.trim();
    switch (f.type) {
      case "number": case "int": v = v === "" || v === null || v === undefined ? null : Number(v); if (v !== null && (!Number.isFinite(v as number) || (v as number) < 0)) return { row, error: `${f.label} harus angka ≥ 0` }; if (f.type === "int" && v !== null) v = Math.round(v as number); break;
      case "bool": v = v === true || v === "true" || v === "on" || v === 1 || v === "1" || (v === undefined && isNew); break;
      case "email": v = v ? String(v).toLowerCase() : null; if (v && !EMAIL.test(v as string)) return { row, error: `${f.label} tidak valid` }; break;
      case "emails": { const list = (Array.isArray(v) ? v : String(v ?? "").split(/[,;\s]+/)).map((x) => String(x).trim().toLowerCase()).filter(Boolean); const bad = list.find((x) => !EMAIL.test(x)); if (bad) return { row, error: `Email tidak valid: ${bad}` }; v = list; break; }
      case "select": v = v ? String(v) : null; if (f.staticOptions && v && !f.staticOptions.some((o) => o.value === v)) return { row, error: `${f.label} tidak valid` }; break;
      default: v = v ? String(v) : null; if (v && f.upper) v = (v as string).toUpperCase();
    }
    if (f.required && (v === null || v === "")) return { row, error: `${f.label} wajib diisi` };
    row[f.name] = v;
  }
  return { row };
}

function friendly(msg: string) {
  if (/duplicate key/.test(msg)) return "Kode / nomor sudah ada (duplikat).";
  if (/row-level security|permission denied/.test(msg)) return "Hanya Super Admin yang dapat mengubah master data ini.";
  if (/materials_minmax_chk/.test(msg)) return "Max stock harus ≥ min stock.";
  return msg.replace(/^[A-Z_]+:\s*/, "");
}

export async function saveMasterAction(key: string, id: string | null, input: Record<string, unknown>): Promise<ActionResult<{ id: string }>> {
  const def = MASTERS[key];
  if (!def) return { ok: false, code: "VALIDATION", error: "Master tidak dikenal" };
  const s = await getSession();
  if (!s?.isActive) return { ok: false, code: "AUTH", error: "Silakan login" };
  const { row, error } = coerce(def, input, !id);
  if (error) return { ok: false, code: "VALIDATION", error };
  const sb = await supabaseServer();
  if (def.rpc) {
    const { data, error: e } = await sb.rpc(def.rpc, { p: { ...row, id } });
    if (e) return { ok: false, code: null, error: friendly(e.message) };
    revalidatePath("/master", "layout");
    return { ok: true, data: { id: (data as { id: string }).id } };
  }
  if (key === "containers" && !id) {
    const { data: v } = await sb.from("vendors").select("location_id").eq("id", row.owner_vendor_id as string).maybeSingle();
    Object.assign(row, { current_location_id: v?.location_id ?? null, status: "AT_VENDOR", content_status: "EMPTY" });
  }
  const q = id ? sb.from(def.table).update(row).eq("id", id).select("id").maybeSingle() : sb.from(def.table).insert(row).select("id").single();
  const { data, error: e } = await q;
  if (e) return { ok: false, code: null, error: friendly(e.message) };
  if (!data) return { ok: false, code: "FORBIDDEN", error: "Data tidak tersimpan (tidak ada izin atau data tidak ditemukan)." };
  revalidatePath("/master", "layout");
  return { ok: true, data: { id: data.id as string } };
}

/* ---------------- Excel import (preview -> commit) ---------------- */
export interface ImportPreview { rows: { line: number; values: Record<string, unknown>; status: "NEW" | "UPDATE" | "ERROR"; error?: string }[]; headers: string[] }

async function lookups(sb: Awaited<ReturnType<typeof supabaseServer>>) {
  const [v, c, u] = await Promise.all([sb.from("vendors").select("id, code"), sb.from("material_categories").select("id, code, name"), sb.from("uoms").select("code")]);
  return {
    vendors: new Map((v.data ?? []).map((x) => [String(x.code).toUpperCase(), x.id as string])),
    categories: new Map((c.data ?? []).flatMap((x) => [[String(x.code).toUpperCase(), x.id as string], [String(x.name).toUpperCase(), x.id as string]])),
    uoms: new Set((u.data ?? []).map((x) => String(x.code).toUpperCase())),
  };
}

export async function previewImportAction(key: string, form: FormData): Promise<ActionResult<ImportPreview>> {
  const def = MASTERS[key];
  const file = form.get("file");
  if (!def?.importable) return { ok: false, code: "VALIDATION", error: "Master ini tidak mendukung import" };
  if (!(file instanceof File) || file.size === 0) return { ok: false, code: "VALIDATION", error: "Pilih file .xlsx" };
  if (file.size > 5 * 1024 * 1024) return { ok: false, code: "VALIDATION", error: "Maksimal 5 MB" };
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(await file.arrayBuffer()); } catch { return { ok: false, code: "VALIDATION", error: "File bukan .xlsx yang valid" }; }
  const ws = wb.worksheets[0];
  if (!ws) return { ok: false, code: "VALIDATION", error: "Sheet kosong" };
  const headers: string[] = [];
  ws.getRow(1).eachCell((c, i) => { headers[i - 1] = String(c.value ?? "").trim().toLowerCase(); });
  const sb = await supabaseServer();
  const lk = await lookups(sb);
  const { data: existing } = await sb.from(def.table).select(`id, ${def.codeField}${key === "containers" ? ", owner_vendor_id, container_type" : ""}`);
  const exist = new Map(((existing ?? []) as unknown as Record<string, string>[]).map((r) => [key === "containers" ? `${r.owner_vendor_id}|${r.container_type}|${String(r.serial_no).toUpperCase()}` : String(r[def.codeField]).toUpperCase(), r.id]));
  const seen = new Set<string>();
  const rows: ImportPreview["rows"] = [];
  ws.eachRow((r, ln) => {
    if (ln === 1 || rows.length >= 2000) return;
    const raw: Record<string, unknown> = {};
    headers.forEach((h, i) => { const cv = r.getCell(i + 1).value; raw[h] = cv && typeof cv === "object" && "text" in cv ? (cv as { text: string }).text : cv && typeof cv === "object" && "result" in cv ? (cv as { result: unknown }).result : cv; });
    if (Object.values(raw).every((v) => v === null || v === undefined || v === "")) return;
    const values: Record<string, unknown> = {};
    let err: string | undefined;
    for (const f of def.fields) {
      let v = raw[f.name] ?? raw[f.label.toLowerCase()];
      if (f.type === "select" && f.options === "vendors" && v) { const id = lk.vendors.get(String(v).toUpperCase()); if (!id) err = `Vendor "${v}" tidak ada`; v = id; }
      if (f.type === "select" && f.options === "categories" && v) { const id = lk.categories.get(String(v).toUpperCase()); if (!id) err = `Kategori "${v}" tidak ada`; v = id; }
      if (f.type === "select" && f.options === "uoms" && v) { if (!lk.uoms.has(String(v).toUpperCase())) err = `UOM "${v}" tidak ada`; v = String(v).toUpperCase(); }
      values[f.name] = v ?? (f.type === "bool" ? true : undefined);
    }
    const c = coerce(def, values, true);
    err = err ?? c.error;
    const code = String(c.row[def.codeField] ?? "").toUpperCase();
    const k = key === "containers" ? `${c.row.owner_vendor_id}|${c.row.container_type}|${code}` : code;
    if (!err && seen.has(k)) err = "Duplikat di dalam file";
    seen.add(k);
    rows.push({ line: ln, values: c.row, status: err ? "ERROR" : exist.has(k) ? "UPDATE" : "NEW", error: err });
  });
  return { ok: true, data: { rows, headers } };
}

export async function commitImportAction(key: string, rows: Record<string, unknown>[], updateExisting: boolean): Promise<ActionResult<{ inserted: number; updated: number; failed: { line: number; error: string }[] }>> {
  const def = MASTERS[key];
  if (!def?.importable) return { ok: false, code: "VALIDATION", error: "Tidak didukung" };
  const s = await getSession();
  if (!s?.can("SUPER_ADMIN")) return { ok: false, code: "FORBIDDEN", error: "Hanya Super Admin" };
  const sb = await supabaseServer();
  const { data: existing } = await sb.from(def.table).select(`id, ${def.codeField}${key === "containers" ? ", owner_vendor_id, container_type" : ""}`);
  const exist = new Map(((existing ?? []) as unknown as Record<string, string>[]).map((r) => [key === "containers" ? `${r.owner_vendor_id}|${r.container_type}|${String(r.serial_no).toUpperCase()}` : String(r[def.codeField]).toUpperCase(), r.id]));
  let inserted = 0, updated = 0; const failed: { line: number; error: string }[] = [];
  for (const [i, r] of rows.entries()) {
    const code = String(r[def.codeField] ?? "").toUpperCase();
    const id = exist.get(key === "containers" ? `${r.owner_vendor_id}|${r.container_type}|${code}` : code) ?? null;
    if (id && !updateExisting) continue;
    const res = await saveMasterAction(key, id, r);
    if (res.ok) { if (id) updated++; else inserted++; } else failed.push({ line: i + 1, error: res.error });
  }
  revalidatePath("/master", "layout");
  return { ok: true, data: { inserted, updated, failed } };
}

export async function templateHeaders(key: string) {
  return MASTERS[key]?.fields.map((f) => f.name) ?? [];
}
