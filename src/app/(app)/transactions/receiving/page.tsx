import type { Metadata } from "next";
import { supabaseServer } from "@/lib/supabase/server";
import { requireRole } from "@/lib/server/session";
import { PageHeader } from "@/components/ui/primitives";
import { ReceivingForm } from "./receiving-form";

export const metadata: Metadata = { title: "Receiving" };

export default async function ReceivingPage() {
  const s = await requireRole("OPERATOR", "SUPERVISOR");
  const supabase = await supabaseServer();
  const [vendors, materials, outstanding, containers, wh] = await Promise.all([
    supabase.from("vendors").select("id, code, name").eq("is_active", true).order("code"),
    supabase.from("materials").select("id, material_code, description, base_uom, packaging_type, packaging_capacity").eq("is_active", true).order("material_code"),
    supabase.from("v_fillup_outstanding").select("fillup_item_id, fillup_id, fillup_no, vendor_id, material_id, outstanding_qty, uom, due_date, status")
      .in("status", ["APPROVED", "SENT_TO_VENDOR", "CONFIRMED", "IN_TRANSIT", "PARTIAL_RECEIVED"]).order("due_date"),
    supabase.from("containers").select("id, container_type, serial_no, owner_vendor_id, status").eq("is_active", true).in("status", ["AT_VENDOR", "IN_TRANSIT", "RETURNED"]).order("serial_no"),
    supabase.from("warehouses").select("code, name").eq("is_active", true).limit(1).maybeSingle(),
  ]);
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Receiving Material" description={`Penerimaan oli & grease di ${wh.data?.code ?? "WH05"}. Hanya accepted qty yang menambah stok dan mengurangi outstanding Fill Up.`} />
      <ReceivingForm vendors={vendors.data ?? []} materials={materials.data ?? []} outstanding={(outstanding.data ?? []) as never} containers={containers.data ?? []} defaultReceiver={s.fullName} />
    </div>
  );
}
