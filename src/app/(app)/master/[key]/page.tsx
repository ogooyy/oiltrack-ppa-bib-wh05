import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { MASTERS } from "@/lib/master-config";
import { supabaseServer } from "@/lib/supabase/server";
import { requireSession } from "@/lib/server/session";
import { PageHeader, ErrorState, Button } from "@/components/ui/primitives";
import { MasterCrud } from "./master-crud";

export async function generateMetadata({ params }: PageProps<"/master/[key]">): Promise<Metadata> {
  const { key } = await params;
  return { title: MASTERS[key]?.title ?? "Master" };
}

export default async function MasterPage({ params }: PageProps<"/master/[key]">) {
  const s = await requireSession();
  const { key } = await params;
  const def = MASTERS[key];
  if (!def) notFound();
  const sb = await supabaseServer();
  const [rows, vendors, cats, uoms] = await Promise.all([
    sb.from(def.table).select("*").order(def.orderBy).limit(5000),
    sb.from("vendors").select("id, code, name").order("code"),
    sb.from("material_categories").select("id, code, name").order("sort_order"),
    sb.from("uoms").select("code, name").order("code"),
  ]);
  if (rows.error) return <ErrorState message={rows.error.message} />;
  let data = rows.data ?? [];
  if (key === "locations") data = data.filter((r) => r.location_type !== "VENDOR");
  const lookups = {
    vendors: (vendors.data ?? []).map((v) => ({ value: v.id, label: `${v.code} · ${v.name}` })),
    categories: (cats.data ?? []).map((c) => ({ value: c.id, label: c.name })),
    uoms: (uoms.data ?? []).map((u) => ({ value: u.code, label: `${u.code} · ${u.name}` })),
  };
  return (
    <div>
      <PageHeader title={def.title} description={def.description}
        actions={key === "materials" ? <><Button variant="outline" size="sm" asChild><Link href="/master/categories">Kategori</Link></Button><Button variant="outline" size="sm" asChild><Link href="/master/opening-stock">Opening stock</Link></Button></> : undefined} />
      <MasterCrud def={def} rows={data} lookups={lookups} canEdit={s.can("SUPER_ADMIN") || (key === "containers" && s.can("SUPERVISOR", "OPERATOR"))} canImport={s.can("SUPER_ADMIN")} />
    </div>
  );
}
