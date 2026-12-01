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
      <div className="flex h-14 items-center justify-between border-b border-white/[0.06] px-4">
        <Link href="/dashboard" onClick={onMobileClose}><Logo collapsed={!isMobile && collapsed} /></Link>
        {isMobile && <button onClick={onMobileClose} className="rounded p-1 text-sidebar-fg hover:bg-sidebar-active" aria-label="Tutup menu"><X className="size-5" /></button>}
      </div>
      <nav className="flex-1 overflow-y-auto px-2 pb-4 scroll-thin" aria-label="Navigasi utama">
        {NAV.map((g, gi) => {
          const items = g.items.filter((i) => visible(i.roles));
          if (!items.length) return null;
          return (
            <div key={g.label} className="mt-4">
              {(!collapsed || isMobile) ? <div className="eyebrow flex items-center gap-2 px-3 pb-1.5 text-sidebar-fg/55"><span className="text-accent/80">{String(gi + 1).padStart(2, "0")}</span>{g.label}</div> : <div className="mx-auto mb-1 h-px w-6 bg-white/10" />}
              {items.map((i) => {
                const active = isActive(i.href, path, search);
                return (
                  <Link key={i.href} href={i.href} onClick={onMobileClose} title={collapsed && !isMobile ? i.label : undefined}
                    aria-current={active ? "page" : undefined}
                    className={cn("group relative flex items-center gap-3 rounded-sm px-3 py-[7px] text-[13px] text-sidebar-fg transition-colors hover:bg-sidebar-active hover:text-white",
                      active && "bg-sidebar-active font-medium text-white", collapsed && !isMobile && "justify-center px-0")}>
                    {active && <span className="absolute inset-y-1 left-0 w-[3px] bg-accent" />}
                    <i.icon className={cn("size-4 shrink-0", active ? "text-accent" : "opacity-70 group-hover:opacity-100")} strokeWidth={1.75} />
                    {(!collapsed || isMobile) && <span className="truncate">{i.label}</span>}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>
      {!isMobile && (
        <button onClick={toggle} className="eyebrow flex h-11 cursor-pointer items-center gap-2 border-t border-white/[0.06] px-4 text-sidebar-fg hover:text-white" aria-label="Ciutkan sidebar">
          {collapsed ? <PanelLeftOpen className="size-4" /> : <><PanelLeftClose className="size-4" /> Ciutkan</>}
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
