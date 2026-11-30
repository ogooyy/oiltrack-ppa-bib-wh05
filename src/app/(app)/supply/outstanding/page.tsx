import type { Metadata } from "next";
import { Suspense } from "react";
import { supabaseServer } from "@/lib/supabase/server";
import { requireSession } from "@/lib/server/session";
import { str, uuid } from "@/lib/server/params";
import { PageHeader, Card, ErrorState } from "@/components/ui/primitives";
import { FilterBar } from "@/components/filter-bar";
import { ExportMenu } from "@/components/export-menu";
import { OutstandingView } from "./outstanding-view";

export const metadata: Metadata = { title: "Outstanding Supply" };

export default async function OutstandingPage({ searchParams }: PageProps<"/supply/outstanding">) {
  await requireSession();
  const sp = await searchParams;
  const vendor = uuid(sp, "vendor"); const material = uuid(sp, "material");
  const sb = await supabaseServer();
  let q = sb.from("v_fillup_outstanding").select("*").order("due_date", { ascending: true, nullsFirst: false });
  if (vendor) q = q.eq("vendor_id", vendor);
  if (material) q = q.eq("material_id", material);
  if (str(sp, "overdue") === "1") q = q.eq("is_overdue", true);
  const [{ data, error }, v, m] = await Promise.all([q, sb.from("vendors").select("id, code").order("code"), sb.from("materials").select("id, material_code").order("material_code")]);
  if (error) return <ErrorState message={error.message} />;
  return (
    <div>
      <PageHeader title="Outstanding Supply" description="Sisa Fill Up per vendor, material dan nomor Fill Up. Dibedakan yang belum vs sudah dikirim ke vendor." actions={<Suspense><ExportMenu report="outstanding" /></Suspense>} />
      <Suspense><FilterBar dateRange={false} defaults={{}} selects={[
        { name: "vendor", label: "Vendor", options: (v.data ?? []).map((x) => ({ value: x.id, label: x.code })) },
        { name: "material", label: "Material", options: (m.data ?? []).map((x) => ({ value: x.id, label: x.material_code })) },
        { name: "overdue", label: "Overdue", options: [{ value: "1", label: "Hanya overdue" }] },
      ]} /></Suspense>
      <Card><OutstandingView rows={(data ?? []) as never} /></Card>
    </div>
  );
}
