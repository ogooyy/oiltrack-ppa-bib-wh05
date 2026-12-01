import { buildBaHtml } from "@/lib/print/templates";
import { html, loadTrxForPrint } from "@/lib/print/load";

export async function GET(_req: Request, ctx: RouteContext<"/print/ba/[id]">) {
  const { id } = await ctx.params;
  const t = await loadTrxForPrint(id);
  if (!t) return html("<p>Dokumen tidak ditemukan atau Anda tidak memiliki akses.</p>", 404);
  const h = t.h;
  return html(buildBaHtml({ trxNo: h.trx_no, date: h.trx_date, receivingTime: h.receiving_time, createdAt: h.created_at, vendor: h.vendor_name, transporter: h.transporter,
    driver: h.driver, vehicleNo: h.vehicle_no, fillupNo: h.fillup_no, doNumber: h.do_number, penerima: h.penerima, security: h.security_name, groupLeader: h.group_leader,
    remarks: h.remarks, shift: h.shift, sumber: h.sumber, tujuan: h.tujuan, lines: t.lines }));
}
