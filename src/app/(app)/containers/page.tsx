import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ScanLine, Plus } from "lucide-react";
import { supabaseServer } from "@/lib/supabase/server";
import { requireSession } from "@/lib/server/session";
import { str } from "@/lib/server/params";
import { PageHeader, Card, ErrorState, Button } from "@/components/ui/primitives";
import { ExportMenu } from "@/components/export-menu";
import { DonutChart, C } from "@/components/charts";
import { ContainerTable } from "./container-table";

export const metadata: Metadata = { title: "Container Monitoring" };

export default async function ContainersPage({ searchParams }: PageProps<"/containers">) {
  const s = await requireSession();
  const sp = await searchParams;
  const type = str(sp, "type") === "GREASE_TANK" ? "GREASE_TANK" : str(sp, "type") === "IBC" ? "IBC" : "";
  const sb = await supabaseServer();
  let q = sb.from("containers").select("id, container_type, serial_no, status, content_status, physical_condition, current_custody, last_received_at, expected_return_date, last_movement_at, capacity, uom, vendors:owner_vendor_id(code, name), locations:current_location_id(name), delivery_notes:last_dn_id(dn_no)").eq("is_active", true).order("serial_no");
  if (type) q = q.eq("container_type", type);
  const [{ data, error }, aging, cfg] = await Promise.all([q, sb.rpc("get_container_aging"), sb.from("system_settings").select("value").eq("key", "aging_buckets").maybeSingle()]);
  if (error) return <ErrorState message={error.message} />;
  const buckets = (cfg.data?.value as number[] | undefined) ?? [7, 14, 30];
  const labels = [`0-${buckets[0]}`, `${buckets[0] + 1}-${buckets[1]}`, `${buckets[1] + 1}-${buckets[2]}`, `>${buckets[2]}`];
  const ag = ((aging.data ?? []) as { container_type: string; bucket: string }[]).filter((a) => !type || a.container_type === type);
  const title = type === "IBC" ? "IBC Monitoring" : type === "GREASE_TANK" ? "Grease Tank Monitoring" : "Container Monitoring";
  return (
    <div className="space-y-4">
      <PageHeader title={title} description="Tracking per nomor individual. Pergerakan container kosong tidak mengubah stok oli." actions={<>
        <Button variant="outline" size="sm" asChild><Link href="/containers/scan"><ScanLine /> Scan QR</Link></Button>
        {s.can("OPERATOR", "SUPERVISOR") && <Button size="sm" asChild><Link href="/containers/dn/new"><Plus /> Delivery Note</Link></Button>}
        <Suspense><ExportMenu report={type === "GREASE_TANK" ? "grease-tank" : "ibc"} /></Suspense></>} />
      <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
        <DonutChart title="Aging outstanding" subtitle="Hari sejak diterima (belum kembali ke vendor)" data={labels.map((l, i) => ({ name: `${l} hari`, value: ag.filter((a) => a.bucket === l).length, color: [C.green, C.blue, C.amber, C.red][i] }))} />
        <Card><ContainerTable rows={(data ?? []) as never} /></Card>
      </div>
    </div>
  );
}
