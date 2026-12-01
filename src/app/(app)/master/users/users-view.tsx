"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { UserPlus, Copy, KeyRound } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/overlays";
import { Button, Card, Field, Input, Badge, ErrorState, NativeSelect } from "@/components/ui/primitives";
import { inviteUserAction, setRolesAction, setActiveAction, resetLinkAction } from "./actions";
import { setUserVendorAction } from "@/app/(app)/ogdc-actions";
import { fmtDateTime } from "@/lib/utils";

interface Profile { id: string; email: string | null; full_name: string; employee_id: string | null; is_active: boolean; created_at: string; last_seen_at: string | null; vendor_id: string | null }
interface UR { user_id: string; role_code: string; location_id: string | null }
interface RoleDef { code: string; name: string; description: string | null }
type Row = Profile & { roles: UR[] };

function RolePicker({ roleDefs, value, onChange, lubeLocations }: { roleDefs: RoleDef[]; value: UR[]; onChange: (v: UR[]) => void; lubeLocations: { id: string; code: string; name: string }[] }) {
  return (
    <div className="space-y-2">
      {roleDefs.map((r) => {
        const cur = value.find((v) => v.role_code === r.code);
        return (
          <div key={r.code} className="flex flex-wrap items-center gap-3 rounded-md border border-border p-2">
            <label className="flex flex-1 items-center gap-2 text-sm"><input type="checkbox" checked={!!cur} onChange={(e) => onChange(e.target.checked ? [...value, { user_id: "", role_code: r.code, location_id: null }] : value.filter((v) => v.role_code !== r.code))} className="size-4" />
              <span><b>{r.name}</b><span className="block text-xs text-muted">{r.description}</span></span></label>
            {cur && r.code === "LUBE_PIC" && (
              <NativeSelect className="h-9 w-56" value={cur.location_id ?? ""} onChange={(e) => onChange(value.map((v) => (v.role_code === r.code ? { ...v, location_id: e.target.value || null } : v)))}>
                <option value="">Semua lube station</option>{lubeLocations.map((l) => <option key={l.id} value={l.id}>{l.code} · {l.name}</option>)}
              </NativeSelect>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function UsersView({ me, profiles, roles, roleDefs, lubeLocations, vendors, canInvite }: { me: string; profiles: Profile[]; roles: UR[]; roleDefs: RoleDef[]; lubeLocations: { id: string; code: string; name: string }[]; vendors: { id: string; code: string }[]; canInvite: boolean }) {
  const router = useRouter();
  const rows: Row[] = profiles.map((p) => ({ ...p, roles: roles.filter((r) => r.user_id === p.id) }));
  const [inv, setInv] = React.useState(false);
  const [form, setForm] = React.useState({ email: "", full_name: "", roles: [] as UR[] });
  const [editVendor, setEditVendor] = React.useState("");
  const [link, setLink] = React.useState<string | null>(null);
  const [edit, setEdit] = React.useState<Row | null>(null);
  const [editRoles, setEditRoles] = React.useState<UR[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  const columns: ColumnDef<Row, unknown>[] = [
    { accessorKey: "full_name", header: "Nama", cell: (c) => <span className="font-medium">{c.getValue() as string}</span> },
    { accessorKey: "email", header: "Email" },
    { id: "roles", header: "Roles", accessorFn: (r) => r.roles.map((x) => x.role_code).join(", "), cell: (c) => <div className="flex flex-wrap gap-1">{c.row.original.roles.map((r) => <Badge key={r.role_code} tone={r.role_code === "SUPER_ADMIN" ? "navy" : "info"}>{r.role_code.replaceAll("_", " ")}</Badge>)}{!c.row.original.roles.length && <span className="text-xs text-muted">—</span>}</div> },
    { accessorKey: "is_active", header: "Status", cell: (c) => (c.getValue() ? <Badge tone="success">Active</Badge> : <Badge tone="danger">Inactive</Badge>) },
    { accessorKey: "created_at", header: "Dibuat", cell: (c) => <span className="text-xs text-muted">{fmtDateTime(c.getValue() as string)}</span> },
  ];

  const copy = async (t: string) => { try { await navigator.clipboard.writeText(t); toast.success("Link disalin"); } catch { toast.error("Gagal menyalin, salin manual"); } };

  return (
    <>
      <Card>
        <DataTable columns={columns} data={rows} onRowClick={(r) => { setEdit(r); setEditRoles(r.roles); setEditVendor(r.vendor_id ?? ""); setErr(null); }} searchPlaceholder="Cari user…"
          toolbar={<Button size="sm" disabled={!canInvite} onClick={() => { setInv(true); setLink(null); setErr(null); setForm({ email: "", full_name: "", roles: [] }); }}><UserPlus /> Undang user</Button>} />
      </Card>

      <Modal open={inv} onOpenChange={setInv} title="Undang user" size="lg" description="Sistem membuat link aktivasi sekali pakai. Kirim link ke user lewat kanal resmi (email/WA kantor). User membuat password sendiri."
        footer={link ? <Button onClick={() => { setInv(false); router.refresh(); }}>Selesai</Button> : <><Button variant="outline" onClick={() => setInv(false)}>Batal</Button>
          <Button loading={busy} onClick={async () => { setBusy(true); setErr(null); const r = await inviteUserAction({ ...form, origin: window.location.origin }); setBusy(false); if (!r.ok) return setErr(r.error); setLink(r.data.link); }}>Buat undangan</Button></>}>
        {link ? (
          <div className="space-y-3">
            <p className="text-sm">Undangan untuk <b>{form.email}</b> dibuat. Link berlaku terbatas dan hanya bisa dipakai sekali:</p>
            <div className="flex gap-2"><Input readOnly value={link} className="font-mono text-xs" /><Button variant="outline" onClick={() => copy(link)}><Copy /></Button></div>
            <p className="text-xs text-warning">Link ini memberi akses ke akun tersebut. Jangan bagikan di grup umum.</p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nama lengkap" required><Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></Field>
              <Field label="Email" required><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            </div>
            <RolePicker roleDefs={roleDefs} value={form.roles} onChange={(r) => setForm({ ...form, roles: r })} lubeLocations={lubeLocations} />
            {err && <ErrorState message={err} />}
          </div>
        )}
      </Modal>

      <Modal open={!!edit} onOpenChange={(o) => !o && setEdit(null)} title={edit?.full_name ?? ""} description={edit?.email ?? ""} size="lg"
        footer={<>
          {edit && edit.id !== me && <Button variant={edit.is_active ? "danger" : "success"} onClick={async () => { const r = await setActiveAction(edit.id, !edit.is_active); if (!r.ok) return toast.error(r.error); toast.success(edit.is_active ? "User dinonaktifkan" : "User diaktifkan"); setEdit(null); router.refresh(); }}>{edit.is_active ? "Nonaktifkan" : "Aktifkan"}</Button>}
          {canInvite && edit?.email && <Button variant="outline" onClick={async () => { const r = await resetLinkAction(edit.email!, window.location.origin); if (!r.ok) return toast.error(r.error); copy(r.data.link); }}><KeyRound /> Salin link reset password</Button>}
          <Button loading={busy} onClick={async () => {
            const isVendor = editRoles.some((r) => r.role_code === "VENDOR");
            if (isVendor && !editVendor) return setErr("Pilih vendor untuk akun VENDOR.");
            setBusy(true);
            const r = await setRolesAction(edit!.id, editRoles);
            const v = r.ok ? await setUserVendorAction(edit!.id, isVendor ? editVendor : null) : null;
            setBusy(false);
            if (!r.ok) return setErr(r.error); if (v && !v.ok) return setErr(v.error);
            toast.success("Role disimpan"); setEdit(null); router.refresh(); }}>Simpan role</Button>
        </>}>
        <RolePicker roleDefs={roleDefs} value={editRoles} onChange={setEditRoles} lubeLocations={lubeLocations} />
        {editRoles.some((r) => r.role_code === "VENDOR") && (
          <Field label="Vendor untuk akun ini" className="mt-3" hint="Akun VENDOR hanya melihat data vendor ini.">
            <NativeSelect value={editVendor} onChange={(e) => setEditVendor(e.target.value)}><option value="">Pilih vendor</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.code}</option>)}</NativeSelect>
          </Field>
        )}
        {err && <div className="mt-3"><ErrorState message={err} /></div>}
      </Modal>
    </>
  );
}
