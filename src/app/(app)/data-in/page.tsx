import type { Metadata } from "next";
import { requireRole } from "@/lib/server/session";
import { loadFormProps } from "@/lib/server/ogdc-form";
import { PageHeader } from "@/components/ui/primitives";
import { TrxForm } from "@/components/ogdc/trx-form";

export const metadata: Metadata = { title: "Data IN" };

export default async function DataInPage() {
  await requireRole("ADMIN", "OPERATOR", "OILMAN");
  const props = await loadFormProps();
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Data IN · Penerimaan" description="Stok bertambah saat disimpan. Berita Acara Penerimaan (PPA-BIB-F-FLO-27) bisa dicetak setelah tersimpan." />
      <TrxForm mode="IN" {...props} />
    </div>
  );
}
