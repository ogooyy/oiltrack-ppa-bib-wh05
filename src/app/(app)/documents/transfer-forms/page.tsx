import type { Metadata } from "next";
import { supabaseServer } from "@/lib/supabase/server";
import { requireSession } from "@/lib/server/session";
import { PageHeader, Card, ErrorState } from "@/components/ui/primitives";
import { DocList } from "../doc-list";

export const metadata: Metadata = { title: "Transfer Form" };

export default async function TransferFormsPage() {
  await requireSession();
  const sb = await supabaseServer();
  const { data, error } = await sb.from("transfer_documents").select("id, doc_no, status, created_at, transfer_headers(id, transfer_no, status, driver_name, lube_stations(name))").order("created_at", { ascending: false }).limit(2000);
  if (error) return <ErrorState message={error.message} />;
  const rows = (data ?? []).map((d) => { const t = d.transfer_headers as unknown as { id: string; transfer_no: string; status: string; driver_name: string | null; lube_stations: { name: string } };
    return { id: t.id, no: d.doc_no, date: d.created_at, status: d.status, a: t.transfer_no, b: t.lube_stations?.name, c: t.status.replaceAll("_", " "), d: t.driver_name }; });
  return (
    <div>
      <PageHeader title="Transfer Form" description="Dibuat otomatis untuk setiap transfer WH05 → Lube Station. Klik untuk detail, print PDF dan upload form bertanda tangan." />
      <Card><DocList rows={rows} base="/transactions/transfer" labels={["Form No", "Transfer No", "Lube Station", "Status transfer", "Driver"]} /></Card>
    </div>
  );
}
