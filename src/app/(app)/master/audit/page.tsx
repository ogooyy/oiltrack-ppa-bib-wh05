import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { supabaseServer } from "@/lib/supabase/server";
import { requireRole } from "@/lib/server/session";
import { dateRange, str } from "@/lib/server/params";
import { PageHeader, Card, ErrorState, Button, EmptyState } from "@/components/ui/primitives";
import { FilterBar } from "@/components/filter-bar";
import { AuditRows } from "./audit-rows";

export const metadata: Metadata = { title: "Audit Trail" };
const PAGE = 50;

export default async function AuditPage({ searchParams }: PageProps<"/master/audit">) {
  await requireRole("SUPER_ADMIN");
  const sp = await searchParams;
  const { from, to } = dateRange(sp, 6);
  const mod = /^[a-z_]+$/.test(str(sp, "module")) ? str(sp, "module") : "";
  const page = Math.max(1, Number(str(sp, "page", "1")) || 1);
  const sb = await supabaseServer();
  let q = sb.from("audit_logs").select("*", { count: "exact" }).gte("occurred_at", `${from}T00:00:00+08:00`).lte("occurred_at", `${to}T23:59:59+08:00`)
    .order("occurred_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  if (mod) q = q.eq("module", mod);
  const [{ data, error, count }, { data: users }] = await Promise.all([q, sb.from("profiles").select("id, full_name")]);
  if (error) return <ErrorState message={error.message} />;
  const names = Object.fromEntries((users ?? []).map((u) => [u.id, u.full_name]));
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const base = new URLSearchParams({ from, to, ...(mod ? { module: mod } : {}) });
  const modules = ["receiving", "issuing", "inventory", "fillup_headers", "transfer_headers", "stock_adjustments", "operational_shifts", "materials", "vendors", "user_roles", "profiles", "system_settings", "containers", "delivery_notes", "material_requests", "email_outbox"];
  return (
    <div>
      <PageHeader title="Audit Trail" description="User, waktu, aksi, modul, record, nilai sebelum & sesudah, alasan." />
      <Suspense><FilterBar defaults={{ from, to }} selects={[{ name: "module", label: "Modul", options: modules.map((m) => ({ value: m, label: m })) }]} /></Suspense>
      <Card>
        {(data ?? []).length === 0 ? <EmptyState title="Tidak ada log" /> : <AuditRows rows={(data ?? []) as never} names={names} />}
        <div className="flex items-center justify-between border-t border-border px-3 py-2 text-xs text-muted">
          <span>{count ?? 0} log · halaman {page}/{pages}</span>
          <div className="flex gap-2">
            {page > 1 && <Button size="sm" variant="outline" asChild><Link href={`?${base}&page=${page - 1}`}>Sebelumnya</Link></Button>}
            {page < pages && <Button size="sm" variant="outline" asChild><Link href={`?${base}&page=${page + 1}`}>Berikutnya</Link></Button>}
          </div>
        </div>
      </Card>
    </div>
  );
}
