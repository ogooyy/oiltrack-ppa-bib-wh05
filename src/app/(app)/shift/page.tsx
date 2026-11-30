import type { Metadata } from "next";
import { Suspense } from "react";
import { supabaseServer } from "@/lib/supabase/server";
import { requireSession } from "@/lib/server/session";
import { str } from "@/lib/server/params";
import { PageHeader, ErrorState } from "@/components/ui/primitives";
import { ExportMenu } from "@/components/export-menu";
import { ShiftView } from "./shift-view";

export const metadata: Metadata = { title: "Shiftly & Daily Summary" };

export default async function ShiftPage({ searchParams }: PageProps<"/shift">) {
  const s = await requireSession();
  const sp = await searchParams;
  const supabase = await supabaseServer();
  const { data: cur, error } = await supabase.rpc("resolve_shift", { p_ts: new Date().toISOString() });
  if (error) return <ErrorState message={error.message} />;
  const current = (cur as { operational_date: string; shift_no: number }[])[0];
  const date = /^\d{4}-\d{2}-\d{2}$/.test(str(sp, "date")) ? str(sp, "date") : current.operational_date;
  const shiftNo = ["1", "2", "3", "4"].includes(str(sp, "shift")) ? Number(str(sp, "shift")) : (date === current.operational_date ? current.shift_no : 1);
  const [summary, record, history, defs] = await Promise.all([
    supabase.rpc("get_shift_summary", { p_date: date, p_shift: shiftNo }),
    supabase.from("operational_shifts").select("*").eq("operational_date", date).eq("shift_no", shiftNo).maybeSingle(),
    supabase.from("operational_shifts").select("id, operational_date, shift_no, status, pic_name, closed_at, version, handover_to, notes, handover_notes, reopen_reason").order("operational_date", { ascending: false }).order("shift_no", { ascending: false }).limit(30),
    supabase.from("shift_definitions").select("shift_no, name, start_time, end_time").eq("is_active", true).order("shift_no"),
  ]);
  return (
    <div>
      <PageHeader title="Shiftly & Daily Historical Stock" description={`Shift aktif sekarang: Shift ${current.shift_no} · operational date ${current.operational_date}. Shift malam yang melewati 00.00 tetap ikut tanggal mulai shift.`}
        actions={<Suspense><ExportMenu report={`shift${shiftNo}`} extra={{ from: date, to: date }} /></Suspense>} />
      <ShiftView date={date} shiftNo={shiftNo} current={current} defs={defs.data ?? []} summary={(summary.data ?? []) as never} record={record.data as never}
        history={(history.data ?? []) as never} canOperate={s.can("OPERATOR", "SUPERVISOR")} canReopen={s.can("SUPERVISOR")} userName={s.fullName} />
    </div>
  );
}
