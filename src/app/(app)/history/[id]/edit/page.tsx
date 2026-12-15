import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/server/session";
import { supabaseServer } from "@/lib/supabase/server";
import { loadFormProps } from "@/lib/server/ogdc-form";
import { PageHeader } from "@/components/ui/primitives";
import { TrxForm } from "@/components/ogdc/trx-form";

export const metadata: Metadata = { title: "Edit transaksi" };

export default async function EditTrxPage({ params }: PageProps<"/history/[id]/edit">) {
  await requireRole("ADMIN", "OPERATOR", "OILMAN");
  const { id } = await params;
  const sb = await supabaseServer();
  const { data: h } = await sb.from("trx_headers").select("*, trx_details(material_id, qty, satuan, no_lambung, line_no, sounding_awal, sounding_akhir, flowmeter_awal, flowmeter_akhir)").eq("id", id).maybeSingle();
  if (!h || h.status !== "POSTED") notFound();
  const props = await loadFormProps();
  const det = ((h.trx_details ?? []) as { material_id: string; qty: number; satuan: string | null; no_lambung: string | null; line_no: number; sounding_awal: number | null; sounding_akhir: number | null; flowmeter_awal: number | null; flowmeter_akhir: number | null }[]).sort((a, b) => a.line_no - b.line_no);
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={`Edit ${h.trx_type} · ${h.trx_no}`} eyebrow="Riwayat · Edit" description="Ubah data yang salah lalu simpan. Stok dihitung ulang otomatis; nomor transaksi tetap sama, dan versi lama tersimpan di Riwayat beserta alasan edit." />
      <TrxForm mode={h.doc_kind === "TRANSFER_LT" ? "TRANSFER" : h.trx_type} editId={h.id} {...props} initial={{
        date: h.trx_date, shift: h.shift ?? "", vendor: h.vendor_name ?? "", penerima: h.penerima ?? "", sumber: h.sumber ?? "", tujuan: h.tujuan ?? "",
        doNumber: h.do_number ?? "", fillupNo: h.fillup_no ?? "", receivingTime: h.receiving_time ?? "", transporter: h.transporter ?? "", driver: h.driver ?? "",
        vehicleNo: h.vehicle_no ?? "", security: h.security_name ?? "", groupLeader: h.group_leader ?? "", remarks: h.remarks ?? "",
        lines: det.map((d) => ({ materialId: d.material_id, qty: Number(d.qty), satuan: d.satuan ?? "", noLambung: d.no_lambung ?? "",
          soundingAwal: d.sounding_awal, soundingAkhir: d.sounding_akhir, flowmeterAwal: d.flowmeter_awal, flowmeterAkhir: d.flowmeter_akhir })),
      }} />
    </div>
  );
}
