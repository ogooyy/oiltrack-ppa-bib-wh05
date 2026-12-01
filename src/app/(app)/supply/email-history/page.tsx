import type { Metadata } from "next";
import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { requireRole } from "@/lib/server/session";
import { integrationStatus } from "@/lib/env";
import { PageHeader, Card, ErrorState, StatusBadge, EmptyState } from "@/components/ui/primitives";
import { fmtDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Email History" };

export default async function EmailHistoryPage() {
  await requireRole("SUPPLY_PIC", "SUPERVISOR");
  const sb = await supabaseServer();
  const { data, error } = await sb.from("email_outbox").select("id, fillup_id, to_emails, cc_emails, subject, status, provider, provider_message_id, error_message, retry_count, sent_at, created_at, attachments, sent_by, fillup_headers(fillup_no)").order("created_at", { ascending: false }).limit(500);
  const { data: people } = await sb.from("profiles").select("id, full_name");
  const names = Object.fromEntries((people ?? []).map((p) => [p.id, p.full_name]));
  if (error) return <ErrorState message={error.message} />;
  const st = integrationStatus();
  return (
    <div>
      <PageHeader title="Email History" description="Outbox email Fill Up. Retry dilakukan dari halaman detail Fill Up." />
      {!st.email && <div className="mb-4"><ErrorState message="Email provider belum dikonfigurasi (RESEND_API_KEY + EMAIL_FROM). Pengiriman tercatat FAILED dan tidak pernah ditampilkan sebagai terkirim." /></div>}
      <Card>
        {(data ?? []).length === 0 ? <EmptyState title="Belum ada email" /> : (
          <div className="overflow-x-auto scroll-thin"><table className="w-full text-sm">
            <thead className="eyebrow border-b border-rule text-muted [&_th]:font-medium"><tr>{["Waktu", "Fill Up", "Recipient", "Subject", "Sent by", "Status", "Message ID / Error", "Retry", "Lampiran"].map((h) => <th key={h} className="whitespace-nowrap px-3 py-2 text-left font-semibold">{h}</th>)}</tr></thead>
            <tbody>{(data ?? []).map((e) => (
              <tr key={e.id} className="border-b border-border align-top">
                <td className="whitespace-nowrap px-3 py-2 text-xs text-muted">{fmtDateTime(e.sent_at ?? e.created_at)}</td>
                <td className="px-3 py-2"><Link className="font-mono text-xs text-accent-ink underline" href={`/supply/fillup/${e.fillup_id}`}>{(e.fillup_headers as unknown as { fillup_no: string })?.fillup_no}</Link></td>
                <td className="px-3 py-2 text-xs">{e.to_emails.join(", ")}{e.cc_emails.length ? <div className="text-muted">cc {e.cc_emails.join(", ")}</div> : null}</td>
                <td className="max-w-72 truncate px-3 py-2 text-xs">{e.subject}</td>
                <td className="px-3 py-2 text-xs">{e.sent_by ? names[e.sent_by] : ""}</td>
                <td className="px-3 py-2"><StatusBadge status={e.status} /></td>
                <td className="max-w-64 px-3 py-2 text-xs">{e.provider_message_id ? <span className="font-mono">{e.provider_message_id}</span> : <span className="text-danger">{e.error_message}</span>}</td>
                <td className="px-3 py-2 text-xs">{e.retry_count}</td><td className="px-3 py-2 text-xs">{(e.attachments as string[]).join(", ")}</td>
              </tr>
            ))}</tbody></table></div>
        )}
      </Card>
    </div>
  );
}
