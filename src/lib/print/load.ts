import "server-only";
import { supabaseServer } from "@/lib/supabase/server";
import { getSession } from "@/lib/server/session";

export function html(body: string, status = 200) {
  return new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" } });
}

export async function loadTrxForPrint(id: string) {
  const s = await getSession();
  if (!s || !s.isActive) return null;
  const sb = await supabaseServer();
  const { data } = await sb.from("trx_headers").select("*, trx_details(line_no, qty, satuan, no_lambung, materials(material_code, description, vendors:preferred_vendor_id(code)))").eq("id", id).maybeSingle();
  if (!data) return null;
  const lines = ((data.trx_details ?? []) as unknown as { line_no: number; qty: number; satuan: string | null; no_lambung: string | null; materials: { material_code: string; description: string; vendors: { code: string } | null } }[])
    .sort((a, b) => a.line_no - b.line_no)
    .map((d) => ({ pat: d.materials.material_code, description: d.materials.description, qty: Number(d.qty), satuan: d.satuan, noLambung: d.no_lambung, vendor: d.materials.vendors?.code ?? null }));
  return { h: data, lines };
}
