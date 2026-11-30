import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { MASTERS } from "@/lib/master-config";
import { getSession } from "@/lib/server/session";

/** Empty import template with the exact header names the importer expects. */
export async function GET(_: NextRequest, ctx: RouteContext<"/api/import-template/[key]">) {
  const s = await getSession();
  if (!s?.isActive) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { key } = await ctx.params;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("import");
  if (key === "opening-stock") {
    ws.addRow(["material_code", "qty"]);
  } else {
    const def = MASTERS[key];
    if (!def?.importable) return NextResponse.json({ error: "Not found" }, { status: 404 });
    ws.addRow(def.fields.map((f) => f.name));
    const notes = wb.addWorksheet("petunjuk");
    notes.addRow(["kolom", "label", "keterangan"]);
    for (const f of def.fields) notes.addRow([f.name, f.label, [f.required ? "wajib" : "opsional", f.options === "vendors" ? "isi kode vendor (mis. SEFAS)" : f.options === "categories" ? "isi kode/nama kategori" : f.options === "uoms" ? "L / KG / DRUM / PAIL" : f.type === "bool" ? "TRUE/FALSE" : f.staticOptions ? f.staticOptions.map((o) => o.value).join(" / ") : ""].filter(Boolean).join(" · ")]);
  }
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF102C46" } };
  ws.columns.forEach((c) => { c.width = 22; });
  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(new Uint8Array(buf as ArrayBuffer), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="OILTRACK_template_${key}.xlsx"` } });
}
