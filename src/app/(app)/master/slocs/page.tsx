import type { Metadata } from "next";
import { requireRole } from "@/lib/server/session";
import { loadLookups } from "@/lib/server/ogdc";
import { PageHeader } from "@/components/ui/primitives";
import { SimpleMaster } from "@/components/ogdc/simple-master";

export const metadata: Metadata = { title: "Populasi SLOC" };

export default async function SlocPage() {
  await requireRole("ADMIN");
  const { slocs } = await loadLookups();
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Populasi SLOC" description="Lokasi untuk sumber / tujuan Data IN, Data OUT, dan IBC (WH05, lube station, unit, vendor)." />
      <SimpleMaster kind="sloc" rows={slocs.map((s) => ({ id: s.id, name: s.name, extra: s.keterangan ?? "", isActive: s.is_active }))} extraLabel="Keterangan" />
    </div>
  );
}
