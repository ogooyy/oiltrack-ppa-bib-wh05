import type { Metadata } from "next";
import { requireRole } from "@/lib/server/session";
import { loadFormProps } from "@/lib/server/ogdc-form";
import { PageHeader } from "@/components/ui/primitives";
import { TrxForm } from "@/components/ogdc/trx-form";
import { RecentTrx } from "@/components/ogdc/recent-trx";

export const metadata: Metadata = { title: "Data OUT" };

export default async function DataOutPage() {
  const s = await requireRole("ADMIN", "OPERATOR", "OILMAN", "GENERAL");
  const direct = s.can("ADMIN", "OPERATOR", "OILMAN");
  const props = await loadFormProps();
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={direct ? "Data OUT · Pengeluaran" : "Pengajuan Data OUT"}
        description={direct ? "Stok berkurang saat disimpan. Material Request bisa dicetak setelah tersimpan." : "Pengajuan dikirim ke Admin. Stok baru berkurang setelah disetujui."} />
      <TrxForm mode={direct ? "OUT" : "REQUEST"} {...props} />
      {direct && <RecentTrx type="OUT" docKind="STD" />}
    </div>
  );
}
