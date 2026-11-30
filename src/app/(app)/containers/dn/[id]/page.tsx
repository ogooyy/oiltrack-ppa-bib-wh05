import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileText } from "lucide-react";
import { supabaseServer } from "@/lib/supabase/server";
import { requireSession } from "@/lib/server/session";
import { PageHeader, Card, CardHeader, StatusBadge, Button } from "@/components/ui/primitives";
import { AttachmentList } from "@/components/attachments";
import { DnActions } from "./dn-actions";
import { fmtDateTime, fmtQty } from "@/lib/utils";

export const metadata: Metadata = { title: "Delivery Note" };

export default async function DnDetail({ params }: PageProps<"/containers/dn/[id]">) {
  const s = await requireSession();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await supabaseServer();
  const { data: d } = await sb.from("delivery_notes").select("*, vendors(code, name), origin:locations!delivery_notes_origin_location_id_fkey(name), dest:locations!delivery_notes_destination_location_id_fkey(name), delivery_note_items(*, containers(id, container_type, serial_no, capacity, uom, status))").eq("id", id).maybeSingle();
  if (!d) notFound();
  const items = ((d.delivery_note_items ?? []) as { id: string; line_no: number; content_status: string; physical_condition: string; remarks: string | null; containers: { id: string; container_type: string; serial_no: string; capacity: number | null; uom: string | null; status: string } }[]).sort((a, b) => a.line_no - b.line_no);
  return (
    <div className="space-y-4">
      <Link href="/containers/dn" className="inline-flex items-center gap-1 text-xs text-muted hover:text-foreground"><ArrowLeft className="size-3" /> Delivery Note</Link>
      <PageHeader title={d.dn_no} description={`${d.movement_type} · ${fmtDateTime(d.dn_date)}`} actions={<Button variant="outline" size="sm" asChild><a href={`/api/documents/dn/${d.id}`} target="_blank" rel="noreferrer"><FileText /> Preview / Print PDF</a></Button>} />
      <div className="flex flex-wrap items-center gap-3"><StatusBadge status={d.status} />{d.confirmed_at && <span className="text-xs text-muted">Handover dikonfirmasi {fmtDateTime(d.confirmed_at)}</span>}</div>
      {s.can("OPERATOR", "SUPERVISOR", "LUBE_PIC") && <DnActions id={d.id} status={d.status} receiver={d.receiver_name ?? ""} />}
      <Card className="grid gap-3 p-4 text-sm sm:grid-cols-3">
        {[["Vendor", (d.vendors as { name: string } | null)?.name], ["Origin", (d.origin as { name: string } | null)?.name], ["Destination", (d.dest as { name: string } | null)?.name], ["Vehicle", d.vehicle_no], ["Driver", d.driver_name], ["Sender", d.sender_name], ["Receiver", d.receiver_name], ["Reference", d.ref_no], ["Notes", d.notes]].map(([k, v]) => (
          <div key={k as string}><div className="text-xs text-muted">{k}</div><div className="font-medium">{v || "—"}</div></div>
        ))}
      </Card>
      <Card>
        <CardHeader title={`Container (${items.length})`} />
        <table className="w-full text-sm"><thead className="bg-surface-2 text-[11px] uppercase text-muted"><tr>{["#", "Type", "Nomor", "Kapasitas", "Isi", "Kondisi", "Status saat ini", "Remarks"].map((h) => <th key={h} className="px-3 py-2 text-left font-semibold">{h}</th>)}</tr></thead>
          <tbody>{items.map((i) => (
            <tr key={i.id} className="border-b border-border"><td className="px-3 py-2">{i.line_no}</td><td className="px-3 py-2">{i.containers.container_type === "IBC" ? "IBC" : "Grease Tank"}</td>
              <td className="px-3 py-2"><Link className="font-mono text-xs font-semibold text-navy-2 underline dark:text-accent" href={`/containers/${i.containers.id}`}>{i.containers.serial_no}</Link></td>
              <td className="px-3 py-2">{fmtQty(i.containers.capacity, i.containers.uom)}</td><td className="px-3 py-2">{i.content_status}</td><td className="px-3 py-2">{i.physical_condition}</td>
              <td className="px-3 py-2"><StatusBadge status={i.containers.status} /></td><td className="px-3 py-2 text-xs">{i.remarks}</td></tr>
          ))}</tbody></table>
      </Card>
      <Card><CardHeader title="Signed DN / lampiran" description="Upload DN yang sudah ditandatangani. Sistem tidak membuat tanda tangan otomatis." /><div className="p-4"><AttachmentList entityType="DN" entityId={d.id} uploadCategory="SIGNED_DOC" uploadLabel="Upload signed DN" /></div></Card>
    </div>
  );
}
