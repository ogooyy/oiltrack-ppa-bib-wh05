import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { ArrowLeft } from "lucide-react";
import { supabaseServer } from "@/lib/supabase/server";
import { requireSession } from "@/lib/server/session";
import { env } from "@/lib/env";
import { PageHeader, Card, CardHeader, StatusBadge } from "@/components/ui/primitives";
import { AttachmentList } from "@/components/attachments";
import { ContainerActions } from "./container-actions";
import { fmtDate, fmtDateTime, fmtQty } from "@/lib/utils";

export const metadata: Metadata = { title: "Container" };

export default async function ContainerPage({ params }: PageProps<"/containers/[id]">) {
  const s = await requireSession();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await supabaseServer();
  const [{ data: c }, { data: moves }] = await Promise.all([
    sb.from("containers").select("*, vendors:owner_vendor_id(code, name), locations:current_location_id(name), materials:content_material_id(material_code)").eq("id", id).maybeSingle(),
    sb.from("container_movements").select("*, from:locations!container_movements_from_location_id_fkey(name), to:locations!container_movements_to_location_id_fkey(name)").eq("container_id", id).order("moved_at", { ascending: false }),
  ]);
  if (!c) notFound();
  const h = await headers();
  const origin = env.appUrl || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const qr = await QRCode.toDataURL(`${origin}/containers/q/${c.qr_token}`, { margin: 1, width: 220, color: { dark: "#102C46" } });
  const v = c.vendors as { code: string; name: string };
  return (
    <div className="space-y-4">
      <Link href={`/containers?type=${c.container_type}`} className="inline-flex items-center gap-1 text-xs text-muted hover:text-foreground"><ArrowLeft className="size-3" /> {c.container_type === "IBC" ? "IBC" : "Grease Tank"}</Link>
      <PageHeader title={`${c.container_type === "IBC" ? "IBC" : "Grease Tank"} ${c.serial_no}`} description={`${v.code} · ${v.name}`} />
      <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
        <Card className="grid gap-3 p-4 text-sm sm:grid-cols-3">
          {[["Status", <StatusBadge key="s" status={c.status} />], ["Lokasi", (c.locations as { name: string } | null)?.name], ["Custody", c.current_custody], ["Isi", `${c.content_status}${c.materials ? ` · ${(c.materials as { material_code: string }).material_code}` : ""}`],
            ["Kondisi", c.physical_condition], ["Kapasitas", fmtQty(c.capacity, c.uom)], ["Last receiving", fmtDateTime(c.last_received_at)], ["Expected return", fmtDate(c.expected_return_date)], ["Last movement", fmtDateTime(c.last_movement_at)]].map(([k, val]) => (
            <div key={String(k)}><div className="text-xs text-muted">{k}</div><div className="font-medium">{val ?? "—"}</div></div>
          ))}
          {c.notes && <div className="sm:col-span-3"><div className="text-xs text-muted">Notes</div>{c.notes}</div>}
        </Card>
        <Card className="flex flex-col items-center p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt={`QR ${c.serial_no}`} className="size-44" />
          <div className="mt-2 font-mono text-sm font-semibold">{c.serial_no}</div>
          <a href={qr} download={`QR_${c.serial_no}.png`} className="mt-1 text-xs text-navy-2 underline dark:text-accent">Download QR</a>
        </Card>
      </div>
      {s.can("OPERATOR", "SUPERVISOR") && <ContainerActions id={c.id} status={c.status} />}
      <Card>
        <CardHeader title="Movement history" />
        <div className="overflow-x-auto scroll-thin"><table className="w-full text-sm">
          <thead className="bg-surface-2 text-[11px] uppercase text-muted"><tr>{["Waktu", "Pergerakan", "Dari", "Ke", "Status", "Isi", "Kondisi", "Custody", "Referensi"].map((x) => <th key={x} className="whitespace-nowrap px-3 py-2 text-left font-semibold">{x}</th>)}</tr></thead>
          <tbody>{(moves ?? []).map((m) => (
            <tr key={m.id} className="border-b border-border"><td className="whitespace-nowrap px-3 py-2 text-xs text-muted">{fmtDateTime(m.moved_at)}</td><td className="px-3 py-2 text-xs">{m.movement_kind.replaceAll("_", " ")}</td>
              <td className="px-3 py-2 text-xs">{(m.from as { name: string } | null)?.name}</td><td className="px-3 py-2 text-xs">{(m.to as { name: string } | null)?.name}</td>
              <td className="px-3 py-2"><StatusBadge status={m.to_status} /></td><td className="px-3 py-2 text-xs">{m.content_status}</td><td className="px-3 py-2 text-xs">{m.physical_condition}</td>
              <td className="px-3 py-2 text-xs">{m.custody}</td><td className="px-3 py-2 font-mono text-xs">{m.ref_type === "DN" ? <Link className="text-navy-2 underline dark:text-accent" href={`/containers/dn/${m.ref_id}`}>{m.ref_no}</Link> : m.ref_no ?? m.notes}</td></tr>
          ))}</tbody></table>
          {(moves ?? []).length === 0 && <p className="p-4 text-sm text-muted">Belum ada pergerakan.</p>}
        </div>
      </Card>
      <Card><CardHeader title="Foto / lampiran" /><div className="p-4"><AttachmentList entityType="CONTAINER" entityId={c.id} uploadCategory="PHOTO" uploadLabel="Upload foto" /></div></Card>
    </div>
  );
}
