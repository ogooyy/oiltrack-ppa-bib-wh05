import type { Metadata } from "next";
import { supabaseServer } from "@/lib/supabase/server";
import { requireRole } from "@/lib/server/session";
import { PageHeader } from "@/components/ui/primitives";
import { DnForm } from "./dn-form";

export const metadata: Metadata = { title: "Buat Delivery Note" };

export default async function NewDnPage() {
  const s = await requireRole("OPERATOR", "SUPERVISOR");
  const sb = await supabaseServer();
  const [vendors, locations, containers, refs] = await Promise.all([
    sb.from("vendors").select("id, code, name, location_id").eq("is_active", true).order("code"),
    sb.from("locations").select("id, code, name, location_type").eq("is_active", true).in("location_type", ["WAREHOUSE", "LUBE_STATION", "VENDOR", "OTHER"]).order("location_type").order("code"),
    sb.from("containers").select("id, container_type, serial_no, owner_vendor_id, status, content_status, physical_condition, capacity, uom, current_location_id").eq("is_active", true).order("serial_no"),
    Promise.all([
      sb.from("receiving_headers").select("id, receiving_no").eq("status", "POSTED").order("received_at", { ascending: false }).limit(100),
      sb.from("transfer_headers").select("id, transfer_no").neq("status", "CANCELLED").order("transfer_date", { ascending: false }).limit(100),
    ]),
  ]);
  const [rcv, tf] = refs;
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Buat Delivery Note" description="Satu DN dapat berisi beberapa IBC dan Grease Tank. Nomor DN dibuat server." />
      <DnForm vendors={vendors.data ?? []} locations={locations.data ?? []} containers={containers.data ?? []} sender={s.fullName}
        refs={[...(rcv.data ?? []).map((r) => ({ type: "RECEIVING", id: r.id, no: r.receiving_no })), ...(tf.data ?? []).map((r) => ({ type: "TRANSFER", id: r.id, no: r.transfer_no }))]} />
    </div>
  );
}
