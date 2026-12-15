import { getSession } from "@/lib/server/session";
import { supabaseServer } from "@/lib/supabase/server";
import { satuanLabel } from "@/lib/server/ogdc";
import { buildOpnameResultHtml } from "@/lib/print/templates";
import { html } from "@/lib/print/load";

export async function GET(_req: Request, ctx: RouteContext<"/print/opname/[id]">) {
  const s = await getSession();
  if (!s || !s.isActive) return html("<p>Silakan login terlebih dulu.</p>", 401);
  const { id } = await ctx.params;
  const sb = await supabaseServer();
  const { data: o } = await sb.from("stock_opnames")
    .select("opname_no, counted_at, status, pic_name, notes, stock_opname_items(system_qty, physical_qty, variance_qty, reason, materials(material_code, description, base_uom, vendors:preferred_vendor_id(code)))")
    .eq("id", id).maybeSingle();
  if (!o) return html("<p>Dokumen tidak ditemukan atau Anda tidak memiliki akses.</p>", 404);
  const items = (o.stock_opname_items ?? []) as unknown as { system_qty: number; physical_qty: number; variance_qty: number; reason: string | null; materials: { material_code: string; description: string; base_uom: string; vendors: { code: string } | null } }[];
  const rows = items.map((i) => ({ pat: i.materials.material_code, description: i.materials.description, vendor: i.materials.vendors?.code ?? "", kemasan: "", satuan: satuanLabel(i.materials.base_uom),
    system: Number(i.system_qty), physical: Number(i.physical_qty), variance: Number(i.variance_qty), reason: i.reason }))
    .sort((a, b) => a.vendor.localeCompare(b.vendor) || a.description.localeCompare(b.description));
  return html(buildOpnameResultHtml({ opnameNo: o.opname_no, countedAt: o.counted_at, status: o.status, pic: o.pic_name, notes: o.notes, rows: rows.map((r) => ({ ...r, system: r.system })) }));
}
