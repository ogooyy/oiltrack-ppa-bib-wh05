"use client";

import * as React from "react";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import { RealtimeProvider } from "./realtime";
import type { RoleCode } from "@/lib/server/session";

export function AppShell({ children, user, shifts }: {
  children: React.ReactNode;
  user: { name: string; email: string; roles: RoleCode[] };
  shifts: { shift_no: number; name: string; start_time: string; end_time: string }[];
}) {
  const [mobileOpen, setMobileOpen] = React.useState(false);
  return (
    <RealtimeProvider>
      <div className="flex min-h-screen">
        <React.Suspense fallback={<div className="hidden w-64 bg-sidebar lg:block" />}>
          <Sidebar roles={user.roles} mobileOpen={mobileOpen} onMobileClose={() => setMobileOpen(false)} />
        </React.Suspense>
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar user={user} shifts={shifts} onMenu={() => setMobileOpen(true)} />
          <main className="flex-1 px-3 py-6 sm:px-6 lg:px-8">{children}</main>
          <footer className="eyebrow flex flex-wrap justify-between gap-2 border-t border-border px-6 py-3 text-muted/80 no-print lg:px-8">
            <span>PT Putra Perkasa Abadi · Jobsite BIB · SCM · WH05</span><span>Waktu WITA (UTC+8)</span>
          </footer>
        </div>
      </div>
    </RealtimeProvider>
  );
}
