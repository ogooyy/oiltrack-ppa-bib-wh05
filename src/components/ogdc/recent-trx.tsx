import Link from "next/link";
import { Pencil, Printer } from "lucide-react";
import { supabaseServer } from "@/lib/supabase/server";
import { Card, CardHeader, Button } from "@/components/ui/primitives";
import { SimpleTable } from "@/components/ogdc/kpi";
import { fmtDate, fmtDateTime, fmtQty, todayWita } from "@/lib/utils";

/** Last few postings of one kind (3 days), so a wrong input can be fixed right after saving. */
export async function RecentTrx({ type, docKind }: { type: "IN" | "OUT"; docKind: "STD" | "TRANSFER_LT" }) {
  const sb = await supabaseServer();
  const { data } = await sb.from("trx_headers")
    .select("id, trx_no, trx_date, shift, sumber, tujuan, created_by_name, created_at, trx_details(qty, materials(description))")
    .eq("trx_type", type).eq("doc_kind", docKind).eq("status", "POSTED").gte("trx_date", todayWita(-3))
    .order("created_at", { ascending: false }).limit(8);
  const rows = data ?? [];
  const print = type === "IN" ? "ba" : docKind === "TRANSFER_LT" ? "tf" : "mr";
  return (
    <Card className="mt-6">
      <CardHeader title="Input terakhir" description="3 hari terakhir. Salah input? Klik Edit." actions={<Button asChild size="sm" variant="ghost"><Link href={`/history?type=${type}`}>Semua riwayat</Link></Button>} />
      <SimpleTable empty="Belum ada input dalam 3 hari terakhir"
        head={["Tanggal", "ID", "Material", "Qty", "Rute", "Input", ""]} align={["l", "l", "l", "r", "l", "l", "r"]}
        rows={rows.map((h) => {
          const det = (h.trx_details ?? []) as unknown as { qty: number; materials: { description: string } }[];
          return [
            <span key="d" className="whitespace-nowrap">{fmtDate(h.trx_date)} <span className="text-muted">· {h.shift ?? "-"}</span></span>,
            <span key="n" className="mono whitespace-nowrap text-xs">{h.trx_no}</span>,
            <span key="m" className="text-xs">{det.length > 1 ? `${det.length} item · ` : ""}{det[0]?.materials.description ?? "-"}</span>,
            fmtQty(det.reduce((a, d) => a + Number(d.qty), 0)),
            <span key="r" className="whitespace-nowrap text-xs">{h.sumber ?? "-"} → {h.tujuan ?? "-"}</span>,
            <span key="u" className="whitespace-nowrap text-xs text-muted">{h.created_by_name ?? "-"} · {fmtDateTime(h.created_at)}</span>,
            <div key="a" className="flex justify-end gap-1">
              <Button asChild size="sm" variant="outline" className="h-7 px-2"><Link href={`/history/${h.id}/edit`}><Pencil /> Edit</Link></Button>
              <Button asChild size="sm" variant="ghost" className="h-7 w-7 px-0" aria-label="Cetak" title="Cetak"><a href={`/print/${print}/${h.id}`} target="_blank" rel="noreferrer"><Printer /></a></Button>
            </div>,
          ];
        })} />
    </Card>
  );
}
