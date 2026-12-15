import type { Metadata } from "next";
import { requireRole } from "@/lib/server/session";
import { loadFormProps } from "@/lib/server/ogdc-form";
import { PageHeader } from "@/components/ui/primitives";
import { TrxForm } from "@/components/ogdc/trx-form";
import { RecentTrx } from "@/components/ogdc/recent-trx";
import { DataInImport } from "@/components/ogdc/data-in-import";

export const metadata: Metadata = { title: "Data IN" };

export default async function DataInPage() {
  await requireRole("ADMIN", "OPERATOR", "OILMAN");
  const props = await loadFormProps();
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Data IN · Penerimaan" description="Stok bertambah saat disimpan. Berita Acara Penerimaan (PPA-BIB-F-FLO-27) bisa dicetak setelah tersimpan." />
      <div className="mb-4">
        <DataInImport materials={props.materials.map((m) => ({ id: m.id, pat: m.pat, vendor: m.vendor, satuan: m.satuan }))} vendors={props.vendors} />
      </div>
      <TrxForm mode="IN" {...props} />
      <RecentTrx type="IN" docKind="STD" />
    </div>
  );
}
