"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Command } from "cmdk";
import { Dialog as D, DropdownMenu as DM, Popover as P } from "radix-ui";
import { Bell, Menu, Moon, Search, Sun, LogOut, User, CheckCheck } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { cn, fmtDateTime, APP_TZ } from "@/lib/utils";
import { RealtimeIndicator, useRealtime } from "./realtime";
import { displayLogin } from "@/lib/validation";

interface ShiftDef { shift_no: number; name: string; start_time: string; end_time: string }

function currentShift(defs: ShiftDef[], now: Date) {
  const t = new Intl.DateTimeFormat("en-GB", { timeZone: APP_TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(now);
  for (const d of defs) {
    const s = d.start_time.slice(0, 5), e = d.end_time.slice(0, 5);
    if (s < e ? t >= s && t < e : t >= s || t < e) return d;
  }
  return null;
}

function Clock({ shifts }: { shifts: ShiftDef[] }) {
  const [now, setNow] = React.useState<Date | null>(null);
  React.useEffect(() => { setNow(new Date()); const i = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(i); }, []);
  if (!now) return <div className="hidden w-48 lg:block" />;
  const sh = currentShift(shifts, now);
  return (
    <div className="hidden items-center gap-3 text-xs lg:flex">
      <div className="text-right leading-tight">
        <div className="font-medium cond">{new Intl.DateTimeFormat("id-ID", { timeZone: APP_TZ, weekday: "short", day: "2-digit", month: "short", year: "numeric" }).format(now)}</div>
        <div className="text-muted num">{new Intl.DateTimeFormat("id-ID", { timeZone: APP_TZ, hour: "2-digit", minute: "2-digit" }).format(now)} WITA</div>
      </div>
      {sh && <span className="mono flex items-center gap-1.5 rounded-sm border border-accent/50 bg-accent/10 px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-accent-ink"><span aria-hidden className="size-1.5 bg-accent" />{sh.name} <span className="text-muted">{sh.start_time.slice(0, 5)}–{sh.end_time.slice(0, 5)}</span></span>}
    </div>
  );
}

interface SearchHit { kind: string; ref_id: string; label: string; sublabel: string | null; link: string }

function GlobalSearch() {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState("");
  const [hits, setHits] = React.useState<SearchHit[]>([]);
  const [loading, setLoading] = React.useState(false);
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen(true); } };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, []);
  React.useEffect(() => {
    if (q.trim().length < 2) { setHits([]); return; }
    setLoading(true);
    const t = setTimeout(async () => {
      const { data } = await supabaseBrowser().rpc("global_search", { p_q: q.trim(), p_limit: 8 });
      setHits((data ?? []) as SearchHit[]); setLoading(false);
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <>
      <button onClick={() => setOpen(true)} className="flex h-9 w-full max-w-md cursor-pointer items-center gap-2 rounded-md border border-border bg-surface-2 px-3 text-sm text-muted transition-colors hover:border-rule hover:text-foreground">
        <Search className="size-4" /><span className="truncate">Cari material, Fill Up, DN, MR, IBC, GT…</span>
        <kbd className="mono ml-auto hidden rounded-sm border border-rule bg-surface px-1.5 text-[10px] sm:inline">Ctrl K</kbd>
      </button>
      <D.Root open={open} onOpenChange={setOpen}>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-50 bg-black/40" />
          <D.Content className="fixed left-1/2 top-[12vh] z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-lg border border-rule bg-surface shadow-[0_24px_48px_-24px_rgba(0,0,0,0.35)]">
            <D.Title className="sr-only">Global search</D.Title><D.Description className="sr-only">Cari data OILTRACK</D.Description>
            <Command shouldFilter={false}>
              <div className="flex items-center gap-2 border-b border-border px-3"><Search className="size-4 text-muted" />
                <Command.Input value={q} onValueChange={setQ} autoFocus placeholder="Material code, nama, FU-…, DN-…, MR-…, nomor IBC / GT" className="h-12 flex-1 bg-transparent text-sm outline-none" />
              </div>
              <Command.List className="max-h-96 overflow-y-auto p-2 scroll-thin">
                {q.trim().length >= 2 && !loading && hits.length === 0 && <Command.Empty className="py-8 text-center text-sm text-muted">Tidak ada hasil untuk “{q}”.</Command.Empty>}
                {q.trim().length < 2 && <div className="py-8 text-center text-xs text-muted">Ketik minimal 2 karakter.</div>}
                {hits.map((h) => (
                  <Command.Item key={h.kind + h.ref_id} value={h.kind + h.ref_id} onSelect={() => { setOpen(false); router.push(h.link); }}
                    className="flex cursor-pointer items-center gap-3 rounded px-3 py-2 text-sm data-[selected=true]:bg-surface-2">
                    <span className="eyebrow w-28 shrink-0 text-muted">{h.kind}</span>
                    <span className="font-medium">{h.label}</span><span className="truncate text-xs text-muted">{h.sublabel}</span>
                  </Command.Item>
                ))}
              </Command.List>
            </Command>
          </D.Content>
        </D.Portal>
      </D.Root>
    </>
  );
}

interface Notif { id: string; severity: string; title: string; message: string | null; link: string | null; created_at: string; is_read: boolean; is_resolved: boolean }

function Notifications() {
  const router = useRouter();
  const { lastSynced } = useRealtime();
  const [items, setItems] = React.useState<Notif[]>([]);
  const load = React.useCallback(async () => {
    const { data } = await supabaseBrowser().rpc("get_my_notifications", { p_limit: 30 });
    setItems((data ?? []) as Notif[]);
  }, []);
  React.useEffect(() => { load(); }, [load, lastSynced]);
  const unread = items.filter((i) => !i.is_read && !i.is_resolved).length;
  const markAll = async () => { await supabaseBrowser().rpc("mark_notifications_read", { p_ids: items.map((i) => i.id) }); load(); };
  return (
    <P.Root>
      <P.Trigger className="relative rounded-md p-2 hover:bg-surface-2" aria-label="Notifikasi">
        <Bell className="size-5" />
        {unread > 0 && <span className="mono absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-sm bg-accent px-1 text-[10px] font-semibold text-navy">{unread > 99 ? "99+" : unread}</span>}
      </P.Trigger>
      <P.Portal>
        <P.Content align="end" sideOffset={8} className="z-50 w-[22rem] max-w-[calc(100vw-1rem)] rounded-lg border border-rule bg-surface shadow-[0_16px_32px_-16px_rgba(0,0,0,0.3)]">
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <span className="text-sm font-semibold">Notifikasi</span>
            {unread > 0 && <button onClick={markAll} className="flex cursor-pointer items-center gap-1 text-xs text-accent-ink hover:underline"><CheckCheck className="size-3.5" /> Tandai dibaca</button>}
          </div>
          <div className="max-h-[60vh] overflow-y-auto scroll-thin">
            {items.length === 0 && <p className="px-4 py-8 text-center text-xs text-muted">Tidak ada notifikasi.</p>}
            {items.map((n) => (
              <button key={n.id} onClick={async () => { await supabaseBrowser().rpc("mark_notifications_read", { p_ids: [n.id] }); if (n.link) router.push(n.link); load(); }}
                className={cn("flex w-full gap-3 border-b border-border px-4 py-3 text-left last:border-0 hover:bg-surface-2", n.is_resolved && "opacity-55")}>
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.severity === "CRITICAL" ? "bg-danger" : n.severity === "WARNING" ? "bg-warning" : "bg-foreground/40", n.is_read && "opacity-30")} />
                <span className="min-w-0">
                  <span className={cn("block truncate text-sm", !n.is_read && "font-semibold")}>{n.title}</span>
                  {n.message && <span className="block truncate text-xs text-muted">{n.message}</span>}
                  <span className="text-[10px] text-muted">{fmtDateTime(n.created_at)}{n.is_resolved && " · resolved"}</span>
                </span>
              </button>
            ))}
          </div>
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}

export function Topbar({ user, shifts, onMenu }: { user: { name: string; email: string; roles: string[] }; shifts: ShiftDef[]; onMenu: () => void }) {
  const { theme, setTheme } = useTheme();
  const router = useRouter();
  const logout = async () => { await supabaseBrowser().auth.signOut(); router.replace("/login"); router.refresh(); };
  return (
    <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-border bg-background/95 px-3 backdrop-blur-sm sm:px-6 no-print">
      <button onClick={onMenu} className="rounded-md p-2 hover:bg-surface-2 lg:hidden" aria-label="Buka menu"><Menu className="size-5" /></button>
      <div className="min-w-0 flex-1"><GlobalSearch /></div>
      <RealtimeIndicator />
      <Clock shifts={shifts} />
      <button onClick={() => setTheme(theme === "dark" ? "light" : "dark")} className="rounded-md p-2 hover:bg-surface-2" aria-label="Ganti tema">
        <Sun className="size-5 dark:hidden" /><Moon className="hidden size-5 dark:block" />
      </button>
      <Notifications />
      <DM.Root>
        <DM.Trigger className="flex items-center gap-2 rounded-md p-1 pr-2 hover:bg-surface-2">
          <span className="mono flex size-8 items-center justify-center rounded-sm bg-navy text-xs font-semibold text-white ring-1 ring-inset ring-white/10">{user.name.slice(0, 2).toUpperCase()}</span>
          <span className="hidden text-left leading-tight xl:block"><span className="block text-xs font-semibold">{user.name}</span><span className="block text-[10px] text-muted">{user.roles.join(", ").replaceAll("_", " ") || "No role"}</span></span>
        </DM.Trigger>
        <DM.Portal>
          <DM.Content align="end" sideOffset={8} className="z-50 min-w-56 rounded-lg border border-rule bg-surface p-1 shadow-[0_16px_32px_-16px_rgba(0,0,0,0.3)]">
            <div className="px-3 py-2"><div className="text-sm font-semibold">{user.name}</div><div className="mono text-xs text-muted">{displayLogin(user.email).login}</div></div>
            <DM.Separator className="my-1 h-px bg-border" />
            <DM.Item asChild><Link href="/profile" className="flex cursor-pointer items-center gap-2 rounded px-3 py-2 text-sm outline-none data-[highlighted]:bg-surface-2"><User className="size-4" /> Profil & password</Link></DM.Item>
            <DM.Item onSelect={logout} className="flex cursor-pointer items-center gap-2 rounded px-3 py-2 text-sm text-danger outline-none data-[highlighted]:bg-surface-2"><LogOut className="size-4" /> Keluar</DM.Item>
          </DM.Content>
        </DM.Portal>
      </DM.Root>
    </header>
  );
}
