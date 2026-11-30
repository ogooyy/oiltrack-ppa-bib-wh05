import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { requireSession } from "@/lib/server/session";
import { integrationStatus } from "@/lib/env";
import { FillupDetail } from "./fillup-detail";

export const metadata: Metadata = { title: "Fill Up Detail" };

export default async function FillupDetailPage({ params }: PageProps<"/supply/fillup/[id]">) {
  const s = await requireSession();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await supabaseServer();
  const [h, items, hist, conf, emails] = await Promise.all([
    sb.from("fillup_headers").select("*, vendors(code, name, primary_email, additional_emails, cc_emails, pic_name)").eq("id", id).maybeSingle(),
    sb.from("fillup_items").select("*, materials(material_code, description)").eq("fillup_id", id).order("line_no"),
    sb.from("fillup_status_history").select("*").eq("fillup_id", id).order("created_at"),
    sb.from("vendor_confirmations").select("*").eq("fillup_id", id).order("created_at"),
    sb.from("email_outbox").select("id, to_emails, cc_emails, subject, status, provider_message_id, error_message, retry_count, sent_at, created_at").eq("fillup_id", id).order("created_at", { ascending: false }),
  ]);
  if (!h.data) notFound();
  const itemIds = (items.data ?? []).map((i) => i.id);
  const { data: alloc } = itemIds.length ? await sb.from("fillup_receiving_allocations").select("qty, is_reversed, created_at, fillup_item_id, receiving_items(receiving_headers(receiving_no, received_at, vendor_do_no))").in("fillup_item_id", itemIds).order("created_at") : { data: [] };
  return <FillupDetail h={h.data as never} items={(items.data ?? []) as never} history={(hist.data ?? []) as never} confirmations={(conf.data ?? []) as never} emails={(emails.data ?? []) as never}
    allocations={(alloc ?? []) as never} emailConfigured={integrationStatus().email}
    perms={{ supply: s.can("SUPPLY_PIC", "SUPERVISOR"), supervisor: s.can("SUPERVISOR") }} />;
}
