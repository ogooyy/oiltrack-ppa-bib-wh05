import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileText, FileSpreadsheet } from "lucide-react";
import { supabaseServer } from "@/lib/supabase/server";
import { requireSession } from "@/lib/server/session";
import { PageHeader, Card, CardHeader, StatusBadge, Button } from "@/components/ui/primitives";
import { AttachmentList } from "@/components/attachments";
import { MrActions } from "./mr-actions";
import { fmtDate, fmtDateTime, fmtQty } from "@/lib/utils";

export const metadata: Metadata = { title: "Material Request" };

export default async function MrDetail({ params }: PageProps<"/documents/mr/[id]">) {
  const s = await requireSession();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await supabaseServer();
  const [{ data: m }, { data: logs }] = await Promise.all([
    sb.from("material_requests").select("*, departments(name), issuing_headers(issuing_no, issued_at), material_request_items(line_no, qty, uom, materials(material_code, description))").eq("id", id).maybeSingle(),
    sb.from("approval_logs").select("action, to_status, reason, created_at").eq("entity_type", "MR").eq("entity_id", id).order("created_at"),
  ]);
  if (!m) notFound();
  const iss = m.issuing_headers as { issuing_no: string; issued_at: string };
  const items = ((m.material_request_items ?? []) as { line_no: number; qty: number; uom: string; materials: { material_code: string; description: string } }[]).sort((a, b) => a.line_no - b.line_no);
  return (
    <div className="space-y-4">
      <Link href="/documents/mr" className="inline-flex items-center gap-1 text-xs text-muted hover:text-foreground"><ArrowLeft className="size-3" /> Material Request</Link>
      <PageHeader title={m.mr_no} description={`Dari issuing ${iss?.issuing_no} · ${fmtDateTime(iss?.issued_at)}`}
        actions={<><Button variant="outline" size="sm" asChild><a href={`/api/documents/mr/${m.id}`} target="_blank" rel="noreferrer"><FileText /> Preview / Print PDF</a></Button>
          <Button variant="outline" size="sm" asChild><a href={`/api/documents/mr/${m.id}?format=xlsx`}><FileSpreadsheet /> Excel</a></Button></>} />
      <div className="flex items-center gap-3"><StatusBadge status={m.status} />{m.void_reason && <span className="text-xs text-danger">{m.void_reason}</span>}</div>
      <MrActions id={m.id} status={m.status} canSubmit={s.can("OPERATOR", "SUPERVISOR")} canApprove={s.can("SUPERVISOR")} />
      <Card className="grid gap-3 p-4 text-sm sm:grid-cols-4">
        {[["Request date", fmtDate(m.request_date)], ["Department", (m.departments as { name: string } | null)?.name], ["Requester", m.requester_name], ["Cost center", m.cost_center], ["Equipment", m.equipment_no], ["Purpose", m.purpose], ["Prepared by", m.prepared_by], ["Checked by", m.checked_by], ["Approved by", m.approved_by]].map(([k, v]) => <div key={k as string}><div className="text-xs text-muted">{k}</div><div className="font-medium">{v || "—"}</div></div>)}
      </Card>
      <Card><CardHeader title="Material" description="Diambil dari data issuing — tidak perlu input ulang." />
        <table className="w-full text-sm"><tbody>{items.map((i) => <tr key={i.line_no} className="border-b border-border"><td className="px-4 py-2 w-10">{i.line_no}</td><td className="px-2 py-2 font-mono text-xs font-semibold">{i.materials.material_code}</td><td className="px-2 py-2">{i.materials.description}</td><td className="px-4 py-2 text-right num">{fmtQty(i.qty, i.uom)}</td></tr>)}</tbody></table>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Document history" /><ul className="divide-y divide-border text-sm">
          <li className="px-4 py-2">GENERATED · <span className="text-muted">{fmtDateTime(m.created_at)}</span></li>
          {(logs ?? []).map((l, i) => <li key={i} className="px-4 py-2">{l.to_status} · <span className="text-muted">{fmtDateTime(l.created_at)}</span>{l.reason && ` · ${l.reason}`}</li>)}
        </ul></Card>
        <Card><CardHeader title="Signed MR" description="Upload MR yang sudah ditandatangani." /><div className="p-4"><AttachmentList entityType="MR" entityId={m.id} uploadCategory="SIGNED_DOC" uploadLabel="Upload signed MR" /></div></Card>
      </div>
    </div>
  );
}
