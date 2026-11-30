import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getSession } from "@/lib/server/session";
import { getReport, parseFilters } from "@/lib/server/reports";
import { toCsv, toXlsx, uomTotals } from "@/lib/server/export";
import { tablePdf } from "@/lib/server/pdf/table-pdf";
import { rateLimit } from "@/lib/server/rate-limit";

/** Exports the FULL dataset matching the active filters, read with the caller's own permissions (RLS). */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/export/[report]">) {
  const session = await getSession();
  if (!session?.isActive) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await rateLimit(`export:${session.userId}`, 30, 60_000))) return NextResponse.json({ error: "Terlalu banyak permintaan export" }, { status: 429 });
  const { report } = await ctx.params;
  const def = getReport(report);
  if (!def) return NextResponse.json({ error: "Report tidak dikenal" }, { status: 404 });
  const sp = req.nextUrl.searchParams;
  const format = sp.get("format") ?? "xlsx";
  const f = parseFilters(sp);
  try {
    const sb = await supabaseServer();
    const rows = await def.fetch(sb, f);
    const subtitle = def.filters.includes("date") ? `Periode ${f.from} s/d ${f.to} (WITA) · ${rows.length} baris` : `${rows.length} baris`;
    const base = `OILTRACK_${def.key}_${f.from}_${f.to}`;
    if (format === "csv") {
      return new NextResponse(toCsv(def.columns, rows), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${base}.csv"` } });
    }
    if (format === "pdf") {
      const buf = await tablePdf(def.title, subtitle, def.columns, rows, uomTotals(rows, def.sumColumns));
      return new NextResponse(new Uint8Array(buf), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${base}.pdf"` } });
    }
    const buf = await toXlsx(def.title, subtitle, def.columns, rows, def.sumColumns);
    return new NextResponse(new Uint8Array(buf), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${base}.xlsx"` } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
