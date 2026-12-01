import { buildDnHtml } from "@/lib/print/templates";
import { html } from "@/lib/print/load";
import { getSession } from "@/lib/server/session";
import { supabaseServer } from "@/lib/supabase/server";

export async function GET(_req: Request, ctx: RouteContext<"/print/dn/[id]">) {
  const { id } = await ctx.params;
  const s = await getSession();
  if (!s?.isActive) return html("<p>Silakan login.</p>", 401);
  const { data: r } = await (await supabaseServer()).from("ibc_movements").select("*").eq("id", id).maybeSingle();
  if (!r) return html("<p>Dokumen tidak ditemukan atau Anda tidak memiliki akses.</p>", 404);
  return html(buildDnHtml({ ibcNo: r.ibc_no, noSj: r.no_sj, date: r.trx_date, tujuan: r.tujuan, vendor: r.vendor_name, driver: r.driver, vehicleNo: r.vehicle_no,
    pic: r.pic, receivedDate: r.received_date, receivedBy: r.received_by, notes: r.notes, items: r.items ?? [] }));
}
