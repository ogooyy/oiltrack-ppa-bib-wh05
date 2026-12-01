import { buildIbcMonitoringHtml } from "@/lib/print/templates";
import { html } from "@/lib/print/load";
import { getSession } from "@/lib/server/session";
import { supabaseServer } from "@/lib/supabase/server";

export async function GET(req: Request) {
  const s = await getSession();
  if (!s?.isActive) return html("<p>Silakan login.</p>", 401);
  const sp = new URL(req.url).searchParams;
  let q = (await supabaseServer()).from("ibc_movements").select("*").order("trx_date", { ascending: false }).limit(5000);
  if (sp.get("from")) q = q.gte("trx_date", sp.get("from")!);
  if (sp.get("to")) q = q.lte("trx_date", sp.get("to")!);
  if (sp.get("vendor")) q = q.eq("vendor_name", sp.get("vendor")!);
  if (sp.get("status")) q = q.eq("status", sp.get("status")!);
  if (sp.get("type")) q = q.eq("transaction_type", sp.get("type")!);
  const { data } = await q;
  const rows = (data ?? []).map((r) => ({ ...r, qty_ibc: Number(r.qty_ibc), codes: ((r.items ?? []) as { code?: string }[]).map((i) => i.code).filter(Boolean).join(", ") }));
  const sum = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).reduce((a, r) => a + r.qty_ibc, 0);
  const filterText = [sp.get("from") && `Mulai: ${sp.get("from")}`, sp.get("to") && `Akhir: ${sp.get("to")}`, sp.get("type") && `Jenis: ${sp.get("type")}`,
    sp.get("vendor") && `Vendor: ${sp.get("vendor")}`, sp.get("status") && `Status: ${sp.get("status")}`].filter(Boolean).join(" | ");
  return html(buildIbcMonitoringHtml(rows, { total: rows.length, qty: sum(() => true), pending: sum((r) => !["SELESAI", "DITERIMA VENDOR", "DIBATALKAN"].includes(r.status)),
    done: sum((r) => ["SELESAI", "DITERIMA VENDOR"].includes(r.status)), returned: sum((r) => r.transaction_type === "PENGEMBALIAN KE VENDOR") }, filterText));
}
