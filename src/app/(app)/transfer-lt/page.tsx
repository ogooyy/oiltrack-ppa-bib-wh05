import type { Metadata } from "next";
import { requireRole } from "@/lib/server/session";
import { loadFormProps } from "@/lib/server/ogdc-form";
import { PageHeader } from "@/components/ui/primitives";
import { TrxForm } from "@/components/ogdc/trx-form";
import { RecentTrx } from "@/components/ogdc/recent-trx";

export const metadata: Metadata = { title: "Transfer ke LT" };

export default async function TransferLtPage() {
  await requireRole("ADMIN", "OPERATOR", "OILMAN");
  const props = await loadFormProps();
  // Unit LT dulu di daftar saran
  props.slocs = [...props.slocs.filter((s) => s.startsWith("LT")), ...props.slocs.filter((s) => !s.startsWith("LT"))];
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Transfer Oli & Coolant ke LT" description="Dicatat sebagai pengeluaran WH05 (stok langsung berkurang). Form Transfer PPA-BIB-F-SCM-29 bisa dicetak setelah tersimpan." />
      <TrxForm mode="TRANSFER" {...props} />
      <RecentTrx type="OUT" docKind="TRANSFER_LT" />
    </div>
  );
}
