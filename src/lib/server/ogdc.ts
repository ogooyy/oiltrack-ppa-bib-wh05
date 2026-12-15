import "server-only";
import { supabaseServer } from "@/lib/supabase/server";

export const SHIFT_OPTIONS = ["Shift 1", "Shift 2", "Non Shift"] as const;
export const satuanLabel = (u: string | null | undefined) => (u === "L" ? "LITER" : u ?? "");

export interface MatRow {
  id: string; legacy_id: string | null; pat: string; description: string; oil_type: string; vendor: string;
  package_qty: number | null; uom: string | null; satuan: string; min: number; cur: number; status: string;
}

export async function loadMaterials(opts: { activeOnly?: boolean } = {}): Promise<MatRow[]> {
  const sb = await supabaseServer();
  const [{ data: mats }, { data: bal }] = await Promise.all([
    sb.from("materials").select("id, legacy_id, material_code, description, oil_type, packaging_capacity, packaging_type, base_uom, min_stock, status, vendors:preferred_vendor_id(code)").order("legacy_id", { nullsFirst: false }).order("material_code"),
    sb.from("inventory_balances").select("material_id, qty, locations!inner(code)").eq("locations.code", "WH05"),
  ]);
  const b = new Map((bal ?? []).map((r) => [r.material_id as string, Number(r.qty)]));
  const rows = (mats ?? []).map((m) => ({
    id: m.id, legacy_id: m.legacy_id, pat: m.material_code, description: m.description, oil_type: m.oil_type,
    vendor: (m.vendors as unknown as { code: string } | null)?.code ?? "", package_qty: m.packaging_capacity == null ? null : Number(m.packaging_capacity),
    uom: m.packaging_type, satuan: satuanLabel(m.base_uom), min: Number(m.min_stock ?? 0), cur: b.get(m.id) ?? 0, status: m.status,
  }));
  return opts.activeOnly ? rows.filter((r) => r.status !== "Inactive") : rows;
}

export async function loadLookups() {
  const sb = await supabaseServer();
  const [{ data: vendors }, { data: slocs }] = await Promise.all([
    sb.from("vendors").select("id, code, primary_email, is_active").order("code"),
    sb.from("slocs").select("id, name, keterangan, is_active").order("name"),
  ]);
  // "UNKNOWN" is an internal placeholder vendor, never a choice in filters or forms.
  return { vendors: (vendors ?? []).filter((v) => v.code !== "UNKNOWN"), slocs: slocs ?? [] };
}

export interface TrxLine {
  id: string; trx_id: string; trx_no: string; trx_type: "IN" | "OUT"; trx_date: string; shift: string | null; vendor: string | null;
  fillup_no: string | null; tujuan: string | null; sumber: string | null; do_number: string | null; created_at: string;
  material_id: string; pat: string; description: string; qty: number; satuan: string | null; no_lambung: string | null;
}

/** Posted IN/OUT detail lines joined with their header (RLS applies). */
export async function loadTrxLines(from?: string, to?: string): Promise<TrxLine[]> {
  const sb = await supabaseServer();
  let q = sb.from("trx_details").select("id, trx_id, material_id, qty, satuan, no_lambung, materials(material_code, description, vendors:preferred_vendor_id(code)), trx_headers!inner(trx_no, trx_type, trx_date, shift, vendor_name, fillup_no, tujuan, sumber, do_number, created_at, status)")
    .eq("trx_headers.status", "POSTED").limit(20000);
  if (from) q = q.gte("trx_headers.trx_date", from);
  if (to) q = q.lte("trx_headers.trx_date", to);
  const { data } = await q;
  return (data ?? []).map((d) => {
    const h = d.trx_headers as unknown as { trx_no: string; trx_type: "IN" | "OUT"; trx_date: string; shift: string | null; vendor_name: string | null; fillup_no: string | null; tujuan: string | null; sumber: string | null; do_number: string | null; created_at: string };
    const m = d.materials as unknown as { material_code: string; description: string; vendors: { code: string } | null };
    return { id: d.id, trx_id: d.trx_id, trx_no: h.trx_no, trx_type: h.trx_type, trx_date: h.trx_date, shift: h.shift, vendor: h.vendor_name || m.vendors?.code || null, fillup_no: h.fillup_no,
      tujuan: h.tujuan, sumber: h.sumber, do_number: h.do_number, created_at: h.created_at, material_id: d.material_id, pat: m.material_code,
      description: m.description, qty: Number(d.qty), satuan: d.satuan, no_lambung: d.no_lambung };
  });
}

// ---------------------------------------------------------------- readiness
export function readinessCategory(description: string, oilType: string) {
  const s = `${description} ${oilType}`.toUpperCase();
  if (/GREASE|GEMUK/.test(s)) return "Grease";
  if (/COOLANT|RADIATOR/.test(s)) return "Coolant";
  if (/ADBLUE|\bDEF\b|UREA/.test(s)) return "AdBlue / DEF";
  if (/HYDRAUL|HIDROLIK|TURALIK/.test(s)) return "Oli Hidrolik";
  if (/TRANSLIK|TRANSMI|TO-?4|TORQ/.test(s)) return "Oli Transmisi";
  if (/GEAR|AXLE|RORED|DIFFERENTIAL|FINAL DRIVE/.test(s)) return "Oli Gear / Axle";
  if (/DEGREASER|EONWASH|SOLV|CONDITIONER|CHEMICAL/.test(s)) return "Chemical";
  if (/OIL|OLI|MEDITRAN|ENGINE|MOTOR/.test(s)) return "Oli Mesin";
  return oilType.replace(/_/g, " ") || "Lainnya";
}
export const isAvailable = (m: MatRow) => (m.min > 0 ? m.cur >= m.min : m.cur > 0);

// ---------------------------------------------------------------- rencana & realisasi
export interface PlanRow {
  id: string; fillup_no: string; plan_date: string; pat_number: string; description: string | null; qty_order: number; satuan: string | null;
  vendor_name: string | null; status: string; incoming: number; selisih: number; progress: number; result: "Sesuai" | "Kurang" | "Lebih";
}

export async function loadPlans(range?: { from?: string; to?: string; vendor?: string }) {
  const sb = await supabaseServer();
  let pq = sb.from("fillup_plans").select("id, fillup_no, plan_date, pat_number, description, qty_order, satuan, vendor_name, status, updated_at").order("updated_at", { ascending: false });
  if (range?.vendor) pq = pq.eq("vendor_name", range.vendor);
  const [{ data: plans }, lines] = await Promise.all([pq, loadTrxLines(range?.from, range?.to)]);
  const incoming = new Map<string, number>();
  const usedBy = new Map<string, { trx_no: string; trx_date: string; qty: number; do_number: string | null }[]>();
  for (const l of lines) {
    if (l.trx_type !== "IN") continue;
    const k = `${(l.vendor ?? "").toUpperCase()}|${(l.fillup_no ?? "").toUpperCase()}|${l.pat}`;
    incoming.set(k, (incoming.get(k) ?? 0) + l.qty);
    const fk = `${(l.vendor ?? "").toUpperCase()}|${(l.fillup_no ?? "").toUpperCase()}`;
    const arr = usedBy.get(fk) ?? [];
    const ex = arr.find((x) => x.trx_no === l.trx_no);
    if (ex) ex.qty += l.qty; else arr.push({ trx_no: l.trx_no, trx_date: l.trx_date, qty: l.qty, do_number: l.do_number });
    usedBy.set(fk, arr);
  }
  const rows: PlanRow[] = (plans ?? []).map((p) => {
    const order = Number(p.qty_order);
    const inc = incoming.get(`${(p.vendor_name ?? "").toUpperCase()}|${p.fillup_no.toUpperCase()}|${p.pat_number}`) ?? 0;
    return { ...p, qty_order: order, incoming: inc, selisih: order - inc, progress: order ? (inc / order) * 100 : 0,
      result: inc === order ? "Sesuai" : inc > order ? "Lebih" : "Kurang" };
  });
  const byFillup = new Map<string, { fillup_no: string; vendor: string; qty_order: number; incoming: number; items: number }>();
  for (const r of rows) {
    const k = `${r.vendor_name ?? ""}|${r.fillup_no}`;
    const f = byFillup.get(k) ?? { fillup_no: r.fillup_no, vendor: r.vendor_name ?? "", qty_order: 0, incoming: 0, items: 0 };
    f.qty_order += r.qty_order; f.incoming += r.incoming; f.items += 1; byFillup.set(k, f);
  }
  const fillups = [...byFillup.values()].map((f) => ({ ...f, selisih: f.qty_order - f.incoming, progress: f.qty_order ? (f.incoming / f.qty_order) * 100 : 0,
    result: f.incoming === f.qty_order ? "Sesuai" : f.incoming > f.qty_order ? "Lebih" : "Kurang",
    receipts: usedBy.get(`${f.vendor.toUpperCase()}|${f.fillup_no.toUpperCase()}`) ?? [] }));
  return { rows, fillups };
}

// ---------------------------------------------------------------- stock opname
export async function loadOpnameMaterials(): Promise<import("@/lib/opname").OpnameMat[]> {
  const mats = await loadMaterials({ activeOnly: true });
  return mats.map((m) => ({
    id: m.id, pat: m.pat, description: m.description, vendor: m.vendor, oil_type: m.oil_type, category: readinessCategory(m.description, m.oil_type),
    kemasan: [m.uom, m.package_qty && m.package_qty > 1 ? `@${m.package_qty}` : null].filter(Boolean).join(" "), satuan: satuanLabel(m.satuan), cur: m.cur,
  }));
}
