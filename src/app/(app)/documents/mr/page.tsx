import type { Metadata } from "next";
import { Suspense } from "react";
import { supabaseServer } from "@/lib/supabase/server";
import { requireSession } from "@/lib/server/session";
import { dateRange } from "@/lib/server/params";
import { PageHeader, Card, ErrorState } from "@/components/ui/primitives";
import { FilterBar } from "@/components/filter-bar";
import { ExportMenu } from "@/components/export-menu";
import { DocList } from "../doc-list";

export const metadata: Metadata = { title: "Material Request" };

export default async function MrListPage({ searchParams }: PageProps<"/documents/mr">) {
  await requireSession();
  const { from, to } = dateRange(await searchParams, 29);
  const sb = await supabaseServer();
  const { data, error } = await sb.from("material_requests").select("id, mr_no, request_date, status, requester_name, equipment_no, departments(name), issuing_headers(issuing_no)").gte("request_date", from).lte("request_date", to).order("created_at", { ascending: false }).limit(2000);
  if (error) return <ErrorState message={error.message} />;
  const rows = (data ?? []).map((r) => ({ id: r.id, no: r.mr_no, date: r.request_date, status: r.status, a: (r.issuing_headers as unknown as { issuing_no: string })?.issuing_no, b: (r.departments as unknown as { name: string })?.name, c: r.requester_name, d: r.equipment_no }));
  return (
    <div>
      <PageHeader title="Material Request (MR)" description="Dibuat otomatis dari setiap issuing yang terposting. Dokumen internal OILTRACK (bukan dokumen SAP)." actions={<Suspense><ExportMenu report="mr" extra={{ from, to }} /></Suspense>} />
      <Suspense><FilterBar defaults={{ from, to }} /></Suspense>
      <Card><DocList rows={rows} base="/documents/mr" labels={["MR No", "Issuing No", "Department", "Requester", "Equipment"]} /></Card>
    </div>
  );
}
