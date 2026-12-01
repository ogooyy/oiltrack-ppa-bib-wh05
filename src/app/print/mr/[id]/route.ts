import { buildMrHtml } from "@/lib/print/templates";
import { html, loadTrxForPrint } from "@/lib/print/load";

export async function GET(_req: Request, ctx: RouteContext<"/print/mr/[id]">) {
  const { id } = await ctx.params;
  const t = await loadTrxForPrint(id);
  if (!t) return html("<p>Dokumen tidak ditemukan atau Anda tidak memiliki akses.</p>", 404);
  const h = t.h;
  return html(buildMrHtml({ trxNo: h.trx_no, date: h.trx_date, shift: h.shift, penerima: h.penerima, tujuan: h.tujuan, sumber: h.sumber, doNumber: h.do_number,
    vendor: h.vendor_name, username: h.created_by_name, createdAt: h.created_at, lines: t.lines }));
}
