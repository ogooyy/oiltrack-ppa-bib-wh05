import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { supabaseServer } from "@/lib/supabase/server";
import { getSession } from "@/lib/server/session";
import { buildDocModel, loadTemplate } from "@/lib/server/doc-models";
import { renderDocument } from "@/lib/server/pdf/documents";

const TYPES = { mr: "MR", dn: "DN", fu: "FU", tf: "TF" } as const;

/** PDF (default) or Excel (?format=xlsx) for MR / DN / Fill Up / Transfer Form, read with the caller's permissions. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/documents/[type]/[id]">) {
  const s = await getSession();
  if (!s?.isActive) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { type, id } = await ctx.params;
  const T = TYPES[type as keyof typeof TYPES];
  if (!T || !/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const sb = await supabaseServer();
  const model = await buildDocModel(sb, T, id);
  if (!model) return NextResponse.json({ error: "Dokumen tidak ditemukan" }, { status: 404 });
  const cfg = await loadTemplate(sb, T);
  if (req.nextUrl.searchParams.get("format") === "xlsx") {
    const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet(model.docNo.slice(0, 31));
    ws.addRow([`${cfg.title ?? T} ${model.docNo}`]).font = { bold: true, size: 13, color: { argb: "FF102C46" } };
    model.headerFields.forEach(([k, v]) => ws.addRow([k, v]));
    ws.addRow([]);
    const hr = ws.addRow(model.columns.map((c) => c.label));
    hr.eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF102C46" } }; });
    model.rows.forEach((r) => ws.addRow(r));
    ws.columns.forEach((c, i) => { c.width = Math.max(12, (model.columns[i]?.width ?? 10) * 0.9); });
    const buf = await wb.xlsx.writeBuffer();
    return new NextResponse(new Uint8Array(buf as ArrayBuffer), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${model.docNo}.xlsx"` } });
  }
  const pdf = await renderDocument(cfg, model);
  return new NextResponse(new Uint8Array(pdf), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${model.docNo}.pdf"` } });
}
