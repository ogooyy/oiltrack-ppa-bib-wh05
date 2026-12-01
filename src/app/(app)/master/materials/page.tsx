import type { Metadata } from "next";
import { requireRole } from "@/lib/server/session";
import { loadMaterials, loadLookups } from "@/lib/server/ogdc";
import { PageHeader } from "@/components/ui/primitives";
import { MaterialsView } from "./materials-view";

export const metadata: Metadata = { title: "Master Material" };

export default async function MaterialsPage() {
  const s = await requireRole("ADMIN", "OPERATOR", "OILMAN", "VENDOR");
  const [rows, lk] = await Promise.all([loadMaterials(), loadLookups()]);
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Master Material" description="Current stock WH05 realtime. Mengubah current stock di sini dicatat sebagai adjustment di riwayat stok." />
      <MaterialsView rows={rows} vendors={lk.vendors.map((v) => v.code)} canEdit={s.can("ADMIN")} />
    </div>
  );
}
