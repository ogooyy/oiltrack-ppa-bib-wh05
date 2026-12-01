"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { UserPlus, KeyRound, Trash2, Eye, EyeOff } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/overlays";
import { Button, Card, Field, Input, Badge, ErrorState, NativeSelect } from "@/components/ui/primitives";
import { createUserAction, updateProfileAction, setPasswordAction, deleteUserAction, setRolesAction, setActiveAction } from "./actions";
import { setUserVendorAction } from "@/app/(app)/ogdc-actions";
import { displayLogin } from "@/lib/validation";
import { fmtDateTime } from "@/lib/utils";

interface Profile { id: string; email: string | null; full_name: string; employee_id: string | null; is_active: boolean; created_at: string; last_seen_at: string | null; vendor_id: string | null }
interface UR { user_id: string; role_code: string; location_id: string | null }
interface RoleDef { code: string; name: string; description: string | null }
type Row = Profile & { roles: UR[]; login: string };

const PW_HINT = "Minimal 10 karakter, ada huruf besar, huruf kecil, dan angka.";

function PasswordInput({ value, onChange, id }: { value: string; onChange: (v: string) => void; id?: string }) {
  const [show, setShow] = React.useState(false);
  return (
    <div className="relative">
      <Input id={id} type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="new-password" className="pr-10" />
      <button type="button" onClick={() => setShow((s) => !s)} className="absolute inset-y-0 right-0 flex w-10 cursor-pointer items-center justify-center text-muted hover:text-foreground" aria-label={show ? "Sembunyikan password" : "Tampilkan password"}>
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

function RolePicker({ roleDefs, value, onChange, lubeLocations, noSuperAdmin }: { roleDefs: RoleDef[]; value: UR[]; onChange: (v: UR[]) => void; lubeLocations: { id: string; code: string; name: string }[]; noSuperAdmin?: boolean }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {roleDefs.filter((r) => !(noSuperAdmin && r.code === "SUPER_ADMIN")).map((r) => {
        const cur = value.find((v) => v.role_code === r.code);
        return (
          <label key={r.code} className={`flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5 text-sm transition-colors ${cur ? "border-accent/60 bg-accent/5" : "border-border hover:border-rule"}`}>
            <input type="checkbox" checked={!!cur} onChange={(e) => onChange(e.target.checked ? [...value, { user_id: "", role_code: r.code, location_id: null }] : value.filter((v) => v.role_code !== r.code))} className="mt-0.5 size-4 accent-[var(--accent)]" />
            <span className="min-w-0"><span className="font-medium">{r.name}</span>{r.description && <span className="mt-0.5 block text-xs text-muted">{r.description}</span>}
              {cur && r.code === "LUBE_PIC" && (
                <NativeSelect className="mt-2 h-8" value={cur.location_id ?? ""} onChange={(e) => onChange(value.map((v) => (v.role_code === r.code ? { ...v, location_id: e.target.value || null } : v)))}>
                  <option value="">Semua lube station</option>{lubeLocations.map((l) => <option key={l.id} value={l.id}>{l.code} · {l.name}</option>)}
                </NativeSelect>
              )}
            </span>
          </label>
        );
      })}
    </div>
  );
}

function VendorField({ roles, value, onChange, vendors }: { roles: UR[]; value: string; onChange: (v: string) => void; vendors: { id: string; code: string }[] }) {
  if (!roles.some((r) => r.role_code === "VENDOR")) return null;
  return (
    <Field label="Vendor untuk akun ini" required hint="Akun VENDOR hanya melihat data vendor ini.">
      <NativeSelect value={value} onChange={(e) => onChange(e.target.value)}><option value="">Pilih vendor</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.code}</option>)}</NativeSelect>
    </Field>
  );
}

const EMPTY_NEW = { username: "", full_name: "", employee_id: "", password: "", roles: [] as UR[], vendor_id: "" };

export function UsersView({ me, profiles, roles, roleDefs, lubeLocations, vendors, canManage }: { me: string; profiles: Profile[]; roles: UR[]; roleDefs: RoleDef[]; lubeLocations: { id: string; code: string; name: string }[]; vendors: { id: string; code: string }[]; canManage: boolean }) {
  const router = useRouter();
  const rows: Row[] = profiles.map((p) => ({ ...p, roles: roles.filter((r) => r.user_id === p.id), login: displayLogin(p.email).login }));
  const vendorCode = (id: string | null) => vendors.find((v) => v.id === id)?.code;

  const [adding, setAdding] = React.useState(false);
  const [nu, setNu] = React.useState(EMPTY_NEW);
  const [edit, setEdit] = React.useState<Row | null>(null);
  const [ef, setEf] = React.useState({ full_name: "", employee_id: "", roles: [] as UR[], vendor_id: "" });
  const [pw, setPw] = React.useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  const openEdit = (r: Row) => { setEdit(r); setEf({ full_name: r.full_name, employee_id: r.employee_id ?? "", roles: r.roles, vendor_id: r.vendor_id ?? "" }); setPw(null); setConfirmDelete(false); setErr(null); };
  const close = () => { setEdit(null); router.refresh(); };

  const columns: ColumnDef<Row, unknown>[] = [
    { accessorKey: "full_name", header: "Nama", cell: (c) => <span className="font-medium">{c.getValue() as string}</span> },
    { accessorKey: "login", header: "Username", cell: (c) => <span className="mono text-[13px]">{c.getValue() as string}</span> },
    { accessorKey: "employee_id", header: "NRP", cell: (c) => <span className="num text-[13px]">{(c.getValue() as string) || "—"}</span> },
    { id: "roles", header: "Role", accessorFn: (r) => r.roles.map((x) => x.role_code).join(", "), cell: (c) => <div className="flex flex-wrap gap-1">{c.row.original.roles.map((r) => <Badge key={r.role_code} tone={r.role_code === "SUPER_ADMIN" ? "navy" : "info"}>{r.role_code.replaceAll("_", " ")}</Badge>)}{c.row.original.vendor_id && <Badge tone="neutral">{vendorCode(c.row.original.vendor_id)}</Badge>}{!c.row.original.roles.length && <span className="text-xs text-muted">—</span>}</div> },
    { accessorKey: "is_active", header: "Status", cell: (c) => (c.getValue() ? <Badge tone="success">Aktif</Badge> : <Badge tone="danger">Nonaktif</Badge>) },
    { accessorKey: "last_seen_at", header: "Terakhir aktif", cell: (c) => <span className="text-xs text-muted">{c.getValue() ? fmtDateTime(c.getValue() as string) : "Belum pernah"}</span> },
  ];

  const create = async () => {
    setErr(null);
    if (nu.roles.some((r) => r.role_code === "VENDOR") && !nu.vendor_id) return setErr("Pilih vendor untuk akun VENDOR.");
    setBusy(true);
    const r = await createUserAction({ ...nu, vendor_id: nu.vendor_id || null });
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    toast.success(`User ${r.data.username} dibuat. Berikan username dan password secara langsung ke user.`);
    setAdding(false); setNu(EMPTY_NEW); router.refresh();
  };

  const save = async () => {
    if (!edit) return;
    setErr(null);
    const isVendor = ef.roles.some((r) => r.role_code === "VENDOR");
    if (isVendor && !ef.vendor_id) return setErr("Pilih vendor untuk akun VENDOR.");
    setBusy(true);
    const p = await updateProfileAction(edit.id, { full_name: ef.full_name, employee_id: ef.employee_id });
    const r = p.ok ? await setRolesAction(edit.id, ef.roles) : p;
    const v = r.ok ? await setUserVendorAction(edit.id, isVendor ? ef.vendor_id : null) : null;
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    if (v && !v.ok) return setErr(v.error);
    toast.success("Perubahan disimpan"); close();
  };

  return (
    <>
      <Card>
        <DataTable columns={columns} data={rows} onRowClick={openEdit} searchPlaceholder="Cari nama, username, NRP…"
          toolbar={<Button size="sm" disabled={!canManage} onClick={() => { setAdding(true); setNu(EMPTY_NEW); setErr(null); }}><UserPlus /> Tambah user</Button>} />
      </Card>

      <Modal open={adding} onOpenChange={setAdding} title="Tambah user" size="lg" description="Akun dibuat dengan username dan password, tanpa email. User bisa mengganti password sendiri lewat menu Profil."
        footer={<><Button variant="outline" onClick={() => setAdding(false)}>Batal</Button><Button loading={busy} onClick={create}>Simpan user</Button></>}>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nama lengkap" required><Input value={nu.full_name} onChange={(e) => setNu({ ...nu, full_name: e.target.value })} /></Field>
            <Field label="NRP / ID karyawan"><Input value={nu.employee_id} onChange={(e) => setNu({ ...nu, employee_id: e.target.value })} /></Field>
            <Field label="Username" required hint="Untuk login. Huruf kecil, angka, titik, strip."><Input value={nu.username} onChange={(e) => setNu({ ...nu, username: e.target.value.toLowerCase().replace(/\s/g, "") })} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" className="mono" /></Field>
            <Field label="Password awal" required hint={PW_HINT}><PasswordInput value={nu.password} onChange={(v) => setNu({ ...nu, password: v })} /></Field>
          </div>
          <div>
            <div className="eyebrow mb-2 text-muted">Role</div>
            <RolePicker roleDefs={roleDefs} value={nu.roles} onChange={(r) => setNu({ ...nu, roles: r })} lubeLocations={lubeLocations} noSuperAdmin />
            <p className="mt-2 text-xs text-muted">Role Super Admin hanya untuk akun email, tidak tersedia untuk akun username.</p>
          </div>
          <VendorField roles={nu.roles} value={nu.vendor_id} onChange={(v) => setNu({ ...nu, vendor_id: v })} vendors={vendors} />
          {err && <ErrorState message={err} />}
        </div>
      </Modal>

      <Modal open={!!edit} onOpenChange={(o) => !o && setEdit(null)} title={edit?.full_name ?? ""} description={edit ? `Username: ${edit.login}` : ""} size="lg"
        footer={<>
          {edit && edit.id !== me && <Button variant="outline" onClick={async () => { const r = await setActiveAction(edit.id, !edit.is_active); if (!r.ok) return toast.error(r.error); toast.success(edit.is_active ? "User dinonaktifkan" : "User diaktifkan"); close(); }}>{edit.is_active ? "Nonaktifkan" : "Aktifkan"}</Button>}
          <Button loading={busy} onClick={save}>Simpan perubahan</Button>
        </>}>
        {edit && (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nama lengkap" required><Input value={ef.full_name} onChange={(e) => setEf({ ...ef, full_name: e.target.value })} /></Field>
              <Field label="NRP / ID karyawan"><Input value={ef.employee_id} onChange={(e) => setEf({ ...ef, employee_id: e.target.value })} /></Field>
            </div>
            <div>
              <div className="eyebrow mb-2 text-muted">Role</div>
              <RolePicker roleDefs={roleDefs} value={ef.roles} onChange={(r) => setEf({ ...ef, roles: r })} lubeLocations={lubeLocations} noSuperAdmin={displayLogin(edit.email).isUsername} />
            </div>
            <VendorField roles={ef.roles} value={ef.vendor_id} onChange={(v) => setEf({ ...ef, vendor_id: v })} vendors={vendors} />

            <div className="border-t border-border pt-4">
              <div className="eyebrow mb-2 text-muted">Password</div>
              {pw === null ? (
                <Button variant="outline" size="sm" disabled={!canManage} onClick={() => setPw("")}><KeyRound /> Ganti password</Button>
              ) : (
                <div className="flex flex-wrap items-end gap-2">
                  <Field label="Password baru" hint={PW_HINT} className="min-w-64 flex-1"><PasswordInput value={pw} onChange={setPw} /></Field>
                  <Button size="sm" className="mb-5" loading={busy} onClick={async () => { setBusy(true); setErr(null); const r = await setPasswordAction(edit.id, pw); setBusy(false); if (!r.ok) return setErr(r.error); toast.success("Password diganti. Berikan password baru langsung ke user."); setPw(null); }}>Simpan password</Button>
                  <Button size="sm" variant="ghost" className="mb-5" onClick={() => setPw(null)}>Batal</Button>
                </div>
              )}
            </div>

            {edit.id !== me && (
              <div className="border-t border-border pt-4">
                <div className="eyebrow mb-2 text-muted">Hapus user</div>
                {!confirmDelete ? (
                  <Button variant="ghost" size="sm" className="text-danger hover:text-danger" disabled={!canManage} onClick={() => setConfirmDelete(true)}><Trash2 /> Hapus user ini</Button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 rounded-md border border-danger/35 border-l-[3px] border-l-danger bg-danger/5 p-3 text-sm">
                    <span className="flex-1">Hapus <b>{edit.login}</b> permanen? Tidak bisa dibatalkan. User yang sudah punya riwayat data tidak bisa dihapus, nonaktifkan saja.</span>
                    <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>Batal</Button>
                    <Button size="sm" variant="danger" loading={busy} onClick={async () => { setBusy(true); const r = await deleteUserAction(edit.id); setBusy(false); if (!r.ok) { setConfirmDelete(false); return setErr(r.error); } toast.success("User dihapus"); close(); }}>Ya, hapus</Button>
                  </div>
                )}
              </div>
            )}
            {err && <ErrorState message={err} />}
          </div>
        )}
      </Modal>
    </>
  );
}
