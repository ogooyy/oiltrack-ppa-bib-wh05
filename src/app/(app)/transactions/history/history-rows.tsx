"use client";

import * as React from "react";
import { toast } from "sonner";
import { Undo2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Drawer, ConfirmDialog } from "@/components/ui/overlays";
import { Button, StatusBadge, Skeleton } from "@/components/ui/primitives";
import { AttachmentList } from "@/components/attachments";
import { reverseAction } from "../actions";
import { cn, fmtDateTime, fmtQty, fmtDate } from "@/lib/utils";

export interface MvRow {
  id: string; occurred_at: string; operational_date: string; shift_no: number; movement_type: string; signed_qty: number; balance_after: number;
  ref_type: string; ref_id: string; ref_no: string | null; notes: string | null;
  materials: { material_code: string; description: string; base_uom: string } | null; locations: { code: string } | null;
}

type Doc = Record<string, unknown> & { status?: string; items?: Record<string, unknown>[] };

export function HistoryRows({ rows, canReverse }: { rows: MvRow[]; canReverse: boolean }) {
  const [sel, setSel] = React.useState<MvRow | null>(null);
  const [doc, setDoc] = React.useState<Doc | null>(null);
  const [rev, setRev] = React.useState(false);

  React.useEffect(() => {
    if (!sel) return;
    setDoc(null);
    const sb = supabaseBrowser();
    const load = async () => {
      if (sel.ref_type === "RECEIVING") {
        const { data } = await sb.from("receiving_headers").select("*, vendors(name), receiving_items(*, materials(material_code, description))").eq("id", sel.ref_id).maybeSingle();
        setDoc(data ? { ...data, items: data.receiving_items } : {});
      } else if (sel.ref_type === "ISSUING") {
        const { data } = await sb.from("issuing_headers").select("*, departments(name), material_requests(id, mr_no, status), issuing_items(*, materials(material_code, description))").eq("id", sel.ref_id).maybeSingle();
        setDoc(data ? { ...data, items: data.issuing_items } : {});
      } else if (sel.ref_type === "TRANSFER") {
        const { data } = await sb.from("transfer_headers").select("*, lube_stations(name), transfer_items(*, materials(material_code, description))").eq("id", sel.ref_id).maybeSingle();
        setDoc(data ? { ...data, items: data.transfer_items } : {});
      } else if (sel.ref_type === "ADJUSTMENT") {
        const { data } = await sb.from("stock_adjustments").select("*, materials(material_code, description)").eq("id", sel.ref_id).maybeSingle();
        setDoc(data ?? {});
      } else setDoc({});
    };
    load();
  }, [sel]);

  const reversible = sel && (sel.ref_type === "ISSUING" || sel.ref_type === "RECEIVING") && doc?.status === "POSTED";

  return (
    <>
      <div className="overflow-x-auto scroll-thin">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-surface-2 text-[11px] uppercase tracking-wide text-muted">
            <tr>{["Waktu", "Op. Date / Shift", "Lokasi", "Material", "Jenis", "Qty", "Saldo", "Referensi"].map((h) => <th key={h} className={cn("whitespace-nowrap px-3 py-2 text-left font-semibold", (h === "Qty" || h === "Saldo") && "text-right")}>{h}</th>)}</tr>
          </thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id} onClick={() => setSel(r)} className="cursor-pointer border-b border-border hover:bg-surface-2/70">
              <td className="whitespace-nowrap px-3 py-2 text-xs text-muted">{fmtDateTime(r.occurred_at)}</td>
              <td className="whitespace-nowrap px-3 py-2 text-xs">{fmtDate(r.operational_date)} · S{r.shift_no}</td>
              <td className="px-3 py-2 text-xs">{r.locations?.code}</td>
              <td className="px-3 py-2"><span className="font-mono text-xs font-semibold">{r.materials?.material_code}</span></td>
              <td className="whitespace-nowrap px-3 py-2 text-xs">{r.movement_type.replaceAll("_", " ")}</td>
              <td className={cn("whitespace-nowrap px-3 py-2 text-right font-medium num", r.signed_qty < 0 ? "text-danger" : "text-success")}>{r.signed_qty > 0 ? "+" : ""}{fmtQty(r.signed_qty, r.materials?.base_uom)}</td>
              <td className="whitespace-nowrap px-3 py-2 text-right text-muted num">{fmtQty(r.balance_after)}</td>
              <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">{r.ref_no}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <Drawer open={!!sel} onOpenChange={(o) => !o && setSel(null)} title={sel?.ref_no ?? ""} description={sel ? `${sel.ref_type} · ${fmtDateTime(sel.occurred_at)}` : undefined}
        footer={reversible && canReverse ? <Button variant="danger" onClick={() => setRev(true)}><Undo2 /> Reverse transaksi</Button> : undefined}>
        {!doc ? <Skeleton className="h-48" /> : (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3">
              {doc.status !== undefined && <div><div className="text-xs text-muted">Status</div><StatusBadge status={doc.status as string} /></div>}
              {Boolean(doc.vendors) && <div><div className="text-xs text-muted">Vendor</div>{(doc.vendors as { name: string }).name}</div>}
              {Boolean(doc.vendor_do_no) && <div><div className="text-xs text-muted">DO</div>{String(doc.vendor_do_no)}</div>}
              {Boolean(doc.departments) && <div><div className="text-xs text-muted">Department</div>{(doc.departments as { name: string }).name}</div>}
              {Boolean(doc.requester_name) && <div><div className="text-xs text-muted">Requester</div>{String(doc.requester_name)}</div>}
              {Boolean(doc.equipment_no) && <div><div className="text-xs text-muted">Equipment</div>{String(doc.equipment_no)}</div>}
              {Boolean(doc.lube_stations) && <div><div className="text-xs text-muted">Lube Station</div>{(doc.lube_stations as { name: string }).name}</div>}
              {Boolean(doc.receiver_name) && <div><div className="text-xs text-muted">Receiver</div>{String(doc.receiver_name)}</div>}
              {Boolean(doc.pic_name) && <div><div className="text-xs text-muted">PIC</div>{String(doc.pic_name)}</div>}
              {Boolean(doc.reason) && <div className="col-span-2"><div className="text-xs text-muted">Reason</div>{String(doc.reason)}</div>}
              {Boolean(doc.reversal_reason) && <div className="col-span-2 text-danger"><div className="text-xs">Alasan reversal</div>{String(doc.reversal_reason)} · {fmtDateTime(doc.reversed_at as string)}</div>}
              {Array.isArray(doc.material_requests) && doc.material_requests[0] ? (
                <div><div className="text-xs text-muted">MR</div><a className="font-mono text-navy-2 underline dark:text-accent" href={`/documents/mr/${(doc.material_requests[0] as { id: string }).id}`}>{(doc.material_requests[0] as { mr_no: string }).mr_no}</a></div>
              ) : doc.material_requests && !Array.isArray(doc.material_requests) ? (
                <div><div className="text-xs text-muted">MR</div><a className="font-mono text-navy-2 underline dark:text-accent" href={`/documents/mr/${(doc.material_requests as { id: string }).id}`}>{(doc.material_requests as { mr_no: string }).mr_no}</a></div>
              ) : null}
            </div>
            {doc.items && (
              <table className="w-full text-xs"><thead className="text-muted"><tr><th className="py-1 text-left">Material</th><th className="text-right">Qty</th><th className="text-left pl-3">Info</th></tr></thead>
                <tbody>{doc.items.map((it, i) => (
                  <tr key={i} className="border-t border-border"><td className="py-1.5"><span className="font-mono font-semibold">{(it.materials as { material_code: string })?.material_code}</span> <span className="text-muted">{(it.materials as { description: string })?.description}</span></td>
                    <td className="text-right num">{fmtQty((it.accepted_qty ?? it.issued_qty ?? it.qty) as number, it.uom as string)}</td>
                    <td className="pl-3 text-muted">{it.rejected_qty ? `rejected ${fmtQty(it.rejected_qty as number)}` : ""}{it.received_qty !== undefined && sel?.ref_type === "TRANSFER" ? `received ${fmtQty(it.received_qty as number)}` : ""}{it.non_fillup_reason ? ` · non-FU: ${it.non_fillup_reason}` : ""}</td></tr>
                ))}</tbody></table>
            )}
            {sel?.ref_type === "RECEIVING" && <div><h4 className="mb-1 text-xs font-semibold uppercase text-muted">Lampiran</h4><AttachmentList entityType="RECEIVING" entityId={sel.ref_id} /></div>}
          </div>
        )}
      </Drawer>
      <ConfirmDialog open={rev} onOpenChange={setRev} title={`Reverse ${sel?.ref_no}?`} tone="danger" requireReason confirmLabel="Reverse"
        description="Reversal membuat transaksi kebalikan di ledger (data asli tidak dihapus). Untuk issuing, MR terkait akan di-void."
        onConfirm={async (reason) => {
          const r = await reverseAction(sel!.ref_type === "ISSUING" ? "issuing" : "receiving", sel!.ref_id, reason);
          if (!r.ok) { toast.error(r.error); throw new Error(r.error); }
          toast.success(`${sel!.ref_no} di-reverse`); setSel(null);
        }} />
    </>
  );
}
