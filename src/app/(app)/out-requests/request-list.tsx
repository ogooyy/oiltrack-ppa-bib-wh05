"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, X, Ban, Printer } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/overlays";
import { SimpleTable } from "@/components/ogdc/kpi";
import { fmtQty, fmtDate, fmtDateTime } from "@/lib/utils";
import { decideOutRequestAction, cancelOutRequestAction } from "@/app/(app)/ogdc-actions";

export interface RRow {
  id: string; request_no: string; request_date: string; shift: string | null; vendor_name: string | null; penerima: string | null; sumber: string | null; tujuan: string | null;
  do_number: string | null; requested_by: string | null; requested_by_name: string | null; status: string; admin_note: string | null; decided_by_name: string | null;
  decided_at: string | null; trx_id: string | null; created_at: string; trx_headers: { trx_no: string } | null;
  out_request_items: { id: string; line_no: number; qty_request: number; qty_approved: number | null; satuan: string | null; no_lambung: string | null; stock_snapshot: number | null; materials: { material_code: string; description: string } }[];
}
const tone = (s: string) => (s === "DISETUJUI" ? "success" : s === "DITOLAK" ? "danger" : s === "MENUNGGU" ? "warning" : "neutral") as "success" | "danger" | "warning" | "neutral";

export function RequestList({ rows, isAdmin, userId }: { rows: RRow[]; isAdmin: boolean; userId: string }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [reject, setReject] = React.useState<RRow | null>(null);
  const [cancel, setCancel] = React.useState<RRow | null>(null);
  const approve = async (r: RRow) => {
    setBusy(r.id);
    const res = await decideOutRequestAction(r.id, true);
    setBusy(null);
    if (!res.ok) return toast.error(res.error);
    toast.success(`Pengajuan ${r.request_no} disetujui. Transaksi ${res.data.trx?.trx_no ?? ""} dibuat dan stok dikurangi.`); router.refresh();
  };
  if (!rows.length) return <EmptyState title="Tidak ada pengajuan" description="Belum ada pengajuan dengan status ini." />;
  return (
    <div className="space-y-3">
      {rows.map((r) => (
        <Card key={r.id} className="overflow-hidden">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border p-4">
            <div>
              <div className="flex items-center gap-2"><span className="font-mono text-sm font-semibold">{r.request_no}</span><Badge tone={tone(r.status)}>{r.status}</Badge></div>
              <div className="mt-1 text-xs text-muted">{fmtDate(r.request_date)} · {r.shift ?? "-"} · oleh {r.requested_by_name ?? "-"} · {fmtDateTime(r.created_at)}</div>
              <div className="mt-1 text-sm">Penerima <b>{r.penerima ?? "-"}</b> · {r.sumber ?? "-"} → <b>{r.tujuan ?? "-"}</b>{r.do_number ? ` · ${r.do_number}` : ""}</div>
              {r.admin_note && <div className="mt-1 text-xs text-muted">Catatan admin: {r.admin_note}{r.decided_by_name ? ` (${r.decided_by_name})` : ""}</div>}
            </div>
            <div className="flex flex-wrap gap-2">
              {isAdmin && r.status === "MENUNGGU" && <>
                <Button size="sm" variant="success" loading={busy === r.id} onClick={() => approve(r)}><Check /> Setujui</Button>
                <Button size="sm" variant="danger" onClick={() => setReject(r)}><X /> Tolak</Button>
              </>}
              {!isAdmin && r.status === "MENUNGGU" && r.requested_by === userId && <Button size="sm" variant="outline" onClick={() => setCancel(r)}><Ban /> Batalkan</Button>}
              {r.trx_id && <Button asChild size="sm" variant="outline"><a href={`/print/mr/${r.trx_id}`} target="_blank" rel="noreferrer"><Printer /> MR {r.trx_headers?.trx_no}</a></Button>}
            </div>
          </div>
          <SimpleTable head={["Material", "Deskripsi", "Qty", "Satuan", "No Lambung", "Stok saat pengajuan"]} align={["l", "l", "r", "l", "l", "r"]}
            rows={[...r.out_request_items].sort((a, b) => a.line_no - b.line_no).map((i) => [<span key="m" className="font-mono text-xs">{i.materials.material_code}</span>, i.materials.description,
              fmtQty(i.qty_request), i.satuan, i.no_lambung ?? "-", i.stock_snapshot == null ? "-" : fmtQty(i.stock_snapshot)])} />
        </Card>
      ))}
      <ConfirmDialog open={!!reject} onOpenChange={(o) => !o && setReject(null)} title={`Tolak ${reject?.request_no ?? ""}`} tone="danger" requireReason confirmLabel="Tolak"
        onConfirm={async (reason) => { const res = await decideOutRequestAction(reject!.id, false, reason); if (!res.ok) { toast.error(res.error); throw new Error(); } toast.success("Pengajuan ditolak."); router.refresh(); }} />
      <ConfirmDialog open={!!cancel} onOpenChange={(o) => !o && setCancel(null)} title={`Batalkan ${cancel?.request_no ?? ""}?`} tone="danger" confirmLabel="Batalkan pengajuan"
        onConfirm={async () => { const res = await cancelOutRequestAction(cancel!.id); if (!res.ok) { toast.error(res.error); throw new Error(); } toast.success("Pengajuan dibatalkan."); router.refresh(); }} />
    </div>
  );
}
