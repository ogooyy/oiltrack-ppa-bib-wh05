import { notFound, redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { requireSession } from "@/lib/server/session";

/** QR target: resolves the opaque token printed on the container to its detail page. */
export default async function QrResolve({ params }: PageProps<"/containers/q/[token]">) {
  await requireSession();
  const { token } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(token)) notFound();
  const sb = await supabaseServer();
  const { data } = await sb.from("containers").select("id").eq("qr_token", token).maybeSingle();
  if (!data) notFound();
  redirect(`/containers/${data.id}`);
}
