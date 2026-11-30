import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { supabaseServer } from "@/lib/supabase/server";
import { requireRole } from "@/lib/server/session";
import { PageHeader, Card, ErrorState, Button } from "@/components/ui/primitives";
import { TransferList } from "./transfer-list";

export const metadata: Metadata = { title: "Stock Transfer" };

export default async function TransferPage() {
  const s = await requireRole("OPERATOR", "SUPERVISOR", "LUBE_PIC");
  const sb = await supabaseServer();
  const { data, error } = await sb.from("transfer_headers").select("id, transfer_no, transfer_date, status, has_discrepancy, driver_name, lube_stations(code, name), transfer_items(qty, received_qty, uom)").order("transfer_date", { ascending: false }).limit(1000);
  if (error) return <ErrorState message={error.message} />;
  return (
    <div>
      <PageHeader title="Stock Transfer WH05 → Lube Station" description="Draft tidak mengubah stok. Dispatch: WH05 → in transit. Receipt: in transit → lube station. Transfer bukan konsumsi akhir."
        actions={s.can("OPERATOR", "SUPERVISOR") && <Button asChild><Link href="/transactions/transfer/new"><Plus /> Buat transfer</Link></Button>} />
      <Card><TransferList rows={(data ?? []) as never} /></Card>
    </div>
  );
}
