import type { NextRequest } from "next/server";
import { getSession } from "@/lib/server/session";
import { loadOpnameMaterials } from "@/lib/server/ogdc";
import { filterOpname, parseScope, scopeText } from "@/lib/opname";
import { buildOpnameSheetHtml } from "@/lib/print/templates";
import { html } from "@/lib/print/load";

export async function GET(req: NextRequest) {
  const s = await getSession();
  if (!s || !s.isActive) return html("<p>Silakan login terlebih dulu.</p>", 401);
  const scope = parseScope(req.nextUrl.searchParams);
  const rows = filterOpname(await loadOpnameMaterials(), scope);
  if (!rows.length) return html("<p>Tidak ada material dalam lingkup ini.</p>", 404);
  return html(buildOpnameSheetHtml({
    rows: rows.map((m) => ({ pat: m.pat, description: m.description, vendor: m.vendor, kemasan: m.kemasan, satuan: m.satuan, system: m.cur })),
    showSystem: scope.sys, scope: scopeText(scope), date: scope.date, shift: scope.shift,
  }));
}
