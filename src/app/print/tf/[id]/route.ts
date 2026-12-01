import { buildTfHtml } from "@/lib/print/templates";
import { html, loadTrxForPrint } from "@/lib/print/load";

export async function GET(_req: Request, ctx: RouteContext<"/print/tf/[id]">) {
  const { id } = await ctx.params;
  const t = await loadTrxForPrint(id);
  if (!t) return html("<p>Dokumen tidak ditemukan atau Anda tidak memiliki akses.</p>", 404);
  const h = t.h;
  return html(buildTfHtml({ trxNo: h.trx_no, date: h.trx_date, unit: h.tujuan, oilman: h.penerima, jam: h.receiving_time, createdAt: h.created_at, lines: t.lines }));
}
