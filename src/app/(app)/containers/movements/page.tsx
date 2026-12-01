import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { supabaseServer } from "@/lib/supabase/server";
import { requireSession } from "@/lib/server/session";
import { dateRange } from "@/lib/server/params";
import { PageHeader, Card, ErrorState, StatusBadge, EmptyState } from "@/components/ui/primitives";
import { FilterBar } from "@/components/filter-bar";
import { fmtDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Container Movement History" };

export default async function MovementsPage({ searchParams }: PageProps<"/containers/movements">) {
  await requireSession();
  const { from, to } = dateRange(await searchParams, 29);
  const sb = await supabaseServer();
  const { data, error } = await sb.from("container_movements").select("id, moved_at, movement_kind, to_status, content_status, custody, ref_type, ref_id, ref_no, notes, containers(id, container_type, serial_no), from:locations!container_movements_from_location_id_fkey(name), to:locations!container_movements_to_location_id_fkey(name)")
    .gte("moved_at", `${from}T00:00:00+08:00`).lte("moved_at", `${to}T23:59:59+08:00`).order("moved_at", { ascending: false }).limit(1000);
  if (error) return <ErrorState message={error.message} />;
  return (
    <div>
      <PageHeader title="Container Movement History" description="Seluruh perpindahan IBC & Grease Tank (receiving, transfer, DN, perubahan status)." />
      <Suspense><FilterBar defaults={{ from, to }} /></Suspense>
      <Card>
        {(data ?? []).length === 0 ? <EmptyState title="Tidak ada pergerakan" /> : (
          <div className="overflow-x-auto scroll-thin"><table className="w-full text-sm">
            <thead className="eyebrow border-b border-rule text-muted [&_th]:font-medium"><tr>{["Waktu", "Container", "Pergerakan", "Dari", "Ke", "Status", "Isi", "Custody", "Ref"].map((h) => <th key={h} className="whitespace-nowrap px-3 py-2 text-left font-semibold">{h}</th>)}</tr></thead>
            <tbody>{(data ?? []).map((m) => { const c = m.containers as unknown as { id: string; container_type: string; serial_no: string }; return (
              <tr key={m.id} className="border-b border-border"><td className="whitespace-nowrap px-3 py-2 text-xs text-muted">{fmtDateTime(m.moved_at)}</td>
                <td className="px-3 py-2"><Link className="font-mono text-xs font-semibold text-accent-ink underline" href={`/containers/${c.id}`}>{c.container_type === "IBC" ? "IBC" : "GT"} {c.serial_no}</Link></td>
                <td className="px-3 py-2 text-xs">{m.movement_kind.replaceAll("_", " ")}</td><td className="px-3 py-2 text-xs">{(m.from as unknown as { name: string } | null)?.name}</td><td className="px-3 py-2 text-xs">{(m.to as unknown as { name: string } | null)?.name}</td>
                <td className="px-3 py-2"><StatusBadge status={m.to_status} /></td><td className="px-3 py-2 text-xs">{m.content_status}</td><td className="px-3 py-2 text-xs">{m.custody}</td>
                <td className="px-3 py-2 font-mono text-xs">{m.ref_no ?? m.notes}</td></tr>); })}</tbody></table></div>
        )}
      </Card>
    </div>
  );
}
