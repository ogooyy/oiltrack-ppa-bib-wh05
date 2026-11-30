"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";
import { NAV } from "./nav";
import type { RoleCode } from "@/lib/server/session";

function isActive(href: string, path: string, search: URLSearchParams) {
  const [p, q] = href.split("?");
  if (q) {
    const want = new URLSearchParams(q);
    return path === p && [...want.entries()].every(([k, v]) => search.get(k) === v);
  }
  if (p === "/containers") return path === p && !search.get("type");
  return path === p || (p !== "/dashboard" && path.startsWith(p + "/") && !NAV.some((g) => g.items.some((i) => i.href !== href && i.href.split("?")[0].startsWith(p + "/") && path.startsWith(i.href.split("?")[0]))));
}

export function Sidebar({ roles, mobileOpen, onMobileClose }: { roles: RoleCode[]; mobileOpen: boolean; onMobileClose: () => void }) {
  const path = usePathname();
  const search = useSearchParams();
  const [collapsed, setCollapsed] = React.useState(false);
  React.useEffect(() => { try { setCollapsed(localStorage.getItem("ot-sidebar") === "1"); } catch { /* storage unavailable */ } }, []);
  const toggle = () => setCollapsed((c) => { try { localStorage.setItem("ot-sidebar", c ? "0" : "1"); } catch { /* ignore */ } return !c; });
  const admin = roles.includes("SUPER_ADMIN");
  const visible = (r?: RoleCode[]) => !r || admin || r.some((x) => roles.includes(x));

  const body = (isMobile: boolean) => (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center justify-between px-4">
        <Link href="/dashboard" onClick={onMobileClose}><Logo collapsed={!isMobile && collapsed} /></Link>
        {isMobile && <button onClick={onMobileClose} className="rounded p-1 text-sidebar-fg hover:bg-sidebar-active" aria-label="Tutup menu"><X className="size-5" /></button>}
      </div>
      <nav className="flex-1 overflow-y-auto px-2 pb-4 scroll-thin" aria-label="Navigasi utama">
        {NAV.map((g) => {
          const items = g.items.filter((i) => visible(i.roles));
          if (!items.length) return null;
          return (
            <div key={g.label} className="mt-4">
              {(!collapsed || isMobile) && <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-sidebar-fg/60">{g.label}</div>}
              {items.map((i) => {
                const active = isActive(i.href, path, search);
                return (
                  <Link key={i.href} href={i.href} onClick={onMobileClose} title={collapsed && !isMobile ? i.label : undefined}
                    className={cn("group relative flex items-center gap-3 rounded-md px-3 py-2 text-[13px] text-sidebar-fg transition-colors hover:bg-sidebar-active hover:text-white",
                      active && "bg-sidebar-active font-medium text-white", collapsed && !isMobile && "justify-center px-0")}>
                    {active && <span className="absolute left-0 top-1.5 h-[calc(100%-12px)] w-0.5 rounded-r bg-accent" />}
                    <i.icon className="size-4 shrink-0" />
                    {(!collapsed || isMobile) && <span className="truncate">{i.label}</span>}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>
      {!isMobile && (
        <button onClick={toggle} className="flex h-11 items-center gap-2 border-t border-white/10 px-4 text-xs text-sidebar-fg hover:text-white" aria-label="Collapse sidebar">
          {collapsed ? <PanelLeftOpen className="size-4" /> : <><PanelLeftClose className="size-4" /> Collapse</>}
        </button>
      )}
    </div>
  );

  return (
    <>
      <aside className={cn("sticky top-0 hidden h-screen shrink-0 bg-sidebar transition-[width] lg:block", collapsed ? "w-16" : "w-64")}>{body(false)}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={onMobileClose} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-sidebar">{body(true)}</aside>
        </div>
      )}
    </>
  );
}
