import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { supabaseServer } from "@/lib/supabase/server";
import { requireSession } from "@/lib/server/session";
import { str } from "@/lib/server/params";
import { PageHeader, Card, ErrorState, Button } from "@/components/ui/primitives";
import { DnList } from "./dn-list";

export const metadata: Metadata = { title: "Delivery Note" };

export default async function DnPage({ searchParams }: PageProps<"/containers/dn">) {
  const s = await requireSession();
  const archive = str(await searchParams, "archive") === "1";
  const sb = await supabaseServer();
  let q = sb.from("delivery_notes").select("id, dn_no, dn_date, movement_type, status, ref_no, driver_name, vendors(code), dest:locations!delivery_notes_destination_location_id_fkey(name), delivery_note_items(id)").order("dn_date", { ascending: false }).limit(1000);
  q = archive ? q.in("status", ["COMPLETED", "CANCELLED"]) : q.not("status", "in", "(COMPLETED,CANCELLED)");
  const { data, error } = await q;
  if (error) return <ErrorState message={error.message} />;
  return (
    <div>
      <PageHeader title={archive ? "Delivery Note Archive" : "Delivery Note"} description="Lokasi & custody container hanya berubah saat handover DN dikonfirmasi."
        actions={<>{s.can("OPERATOR", "SUPERVISOR") && <Button asChild><Link href="/containers/dn/new"><Plus /> Buat DN</Link></Button>}
          <Button variant="outline" asChild><Link href={archive ? "/containers/dn" : "/containers/dn?archive=1"}>{archive ? "DN aktif" : "Archive"}</Link></Button></>} />
      <Card><DnList rows={(data ?? []) as never} /></Card>
    </div>
  );
}
