import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { supabaseServer } from "@/lib/supabase/server";
import { requireSession } from "@/lib/server/session";
import { str } from "@/lib/server/params";
import { PageHeader, Card, Button, ErrorState } from "@/components/ui/primitives";
import { FillupList } from "./fillup-list";

export const metadata: Metadata = { title: "Fill Up / ReStock" };

export default async function FillupPage({ searchParams }: PageProps<"/supply/fillup">) {
  const s = await requireSession();
  const sp = await searchParams;
  const archive = str(sp, "archive") === "1";
  const sb = await supabaseServer();
  let q = sb.from("fillup_headers").select("id, fillup_no, request_date, eta_date, priority, status, approval_status, email_status, fulfillment_status, vendors(code, name), fillup_items(requested_qty, received_qty, cancelled_qty, uom)")
    .order("created_at", { ascending: false }).limit(1000);
  q = archive ? q.in("status", ["FULLY_RECEIVED", "CLOSED", "REJECTED", "CANCELLED"]) : q.not("status", "in", "(CLOSED,REJECTED,CANCELLED)");
  const { data, error } = await q;
  if (error) return <ErrorState message={error.message} />;
  return (
    <div>
      <PageHeader title={archive ? "Fill Up Archive" : "Fill Up / ReStock"} description="Status approval, email dan fulfillment dipisah agar status operasional tidak tercampur."
        actions={<>{s.can("SUPPLY_PIC", "SUPERVISOR") && !archive && <Button asChild><Link href="/supply/fillup/new"><Plus /> Buat Fill Up</Link></Button>}
          <Button variant="outline" asChild><Link href={archive ? "/supply/fillup" : "/supply/fillup?archive=1"}>{archive ? "Fill Up aktif" : "Archive"}</Link></Button></>} />
      <Card><FillupList rows={(data ?? []) as never} /></Card>
    </div>
  );
}
