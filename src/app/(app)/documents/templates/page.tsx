import type { Metadata } from "next";
import { supabaseServer } from "@/lib/supabase/server";
import { requireSession } from "@/lib/server/session";
import { PageHeader, Card } from "@/components/ui/primitives";
import { TemplateEditor } from "./template-editor";

export const metadata: Metadata = { title: "Document Templates" };

export default async function TemplatesPage() {
  const s = await requireSession();
  const sb = await supabaseServer();
  const { data } = await sb.from("document_templates").select("*").eq("is_active", true).order("doc_type");
  return (
    <div className="space-y-4">
      <PageHeader title="Document Templates" description="Template provisional (berlabel DRAFT TEMPLATE) untuk MR, DN, Fill Up dan Transfer Form. Mengganti template tidak mengubah logika transaksi." />
      <Card className="p-4 text-sm text-muted">Cara mengganti template resmi: ubah judul, kotak tanda tangan, footer, dan hapus watermark di bawah, lalu centang “Template resmi”. Jika layout resmi berbeda total, tambahkan renderer baru di <code>src/lib/server/pdf/documents.tsx</code> — data dokumen tetap disediakan oleh <code>doc-models.ts</code>.</Card>
      <div className="grid gap-4 lg:grid-cols-2">{(data ?? []).map((t) => <TemplateEditor key={t.id} t={t as never} canEdit={s.can("SUPER_ADMIN")} />)}</div>
    </div>
  );
}
