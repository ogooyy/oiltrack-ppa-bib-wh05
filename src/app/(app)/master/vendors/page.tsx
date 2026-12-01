import type { Metadata } from "next";
import { requireRole } from "@/lib/server/session";
import { loadLookups } from "@/lib/server/ogdc";
import { PageHeader } from "@/components/ui/primitives";
import { SimpleMaster } from "@/components/ogdc/simple-master";

export const metadata: Metadata = { title: "Master Vendor" };

export default async function VendorPage() {
  await requireRole("ADMIN");
  const { vendors } = await loadLookups();
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Master Vendor" description="Nama vendor dipakai di material, Data IN, rencana Fill Up, dan akun VENDOR." />
      <SimpleMaster kind="vendor" rows={vendors.map((v) => ({ id: v.id, name: v.code, extra: v.primary_email ?? "", isActive: v.is_active }))} extraLabel="Email" />
    </div>
  );
}
