import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { requireSession } from "@/lib/server/session";
import { TransferDetail } from "./transfer-detail";

export const metadata: Metadata = { title: "Transfer" };

export default async function TransferDetailPage({ params }: PageProps<"/transactions/transfer/[id]">) {
  const s = await requireSession();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await supabaseServer();
  const [{ data: h }, { data: disc }] = await Promise.all([
    sb.from("transfer_headers").select("*, lube_stations(code, name), transfer_items(*, materials(material_code, description), containers(serial_no)), transfer_documents(doc_no, status), delivery_notes:dn_id(id, dn_no)").eq("id", id).maybeSingle(),
    sb.from("transfer_discrepancies").select("*, transfer_items!inner(transfer_id)").eq("transfer_items.transfer_id", id),
  ]);
  if (!h) notFound();
  return <TransferDetail h={h as never} discrepancies={(disc ?? []) as never}
    perms={{ ops: s.can("OPERATOR", "SUPERVISOR"), supervisor: s.can("SUPERVISOR") }} />;
}
