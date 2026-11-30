"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";

type Status = "connected" | "reconnecting" | "disconnected";
interface RealtimeState { status: Status; lastSynced: Date | null; bump: () => void }
const Ctx = React.createContext<RealtimeState>({ status: "reconnecting", lastSynced: null, bump: () => {} });
export const useRealtime = () => React.useContext(Ctx);

const TABLES = ["inventory_balances", "stock_movements", "fillup_headers", "containers", "notifications", "transfer_headers", "operational_shifts"];

/**
 * One realtime channel for the whole app. Any change on the watched tables
 * triggers a debounced router.refresh(): server components re-read the database
 * (the source of truth). After a reconnect we always re-fetch.
 */
export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [status, setStatus] = React.useState<Status>("reconnecting");
  const [lastSynced, setLastSynced] = React.useState<Date | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasDown = React.useRef(false);

  const bump = React.useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { router.refresh(); setLastSynced(new Date()); }, 600);
  }, [router]);

  React.useEffect(() => {
    const sb = supabaseBrowser();
    let channel = sb.channel("oiltrack-live");
    for (const t of TABLES) channel = channel.on("postgres_changes", { event: "*", schema: "public", table: t }, () => bump());
    channel.subscribe((s: string) => {
      if (s === "SUBSCRIBED") {
        setStatus("connected");
        setLastSynced(new Date());
        if (wasDown.current) { wasDown.current = false; bump(); }
      } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") { wasDown.current = true; setStatus("reconnecting"); }
      else if (s === "CLOSED") { wasDown.current = true; setStatus("disconnected"); }
    });
    const onOnline = () => { setStatus("reconnecting"); bump(); };
    const onOffline = () => { wasDown.current = true; setStatus("disconnected"); };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      sb.removeChannel(channel);
    };
  }, [bump]);

  return <Ctx.Provider value={{ status, lastSynced, bump }}>{children}</Ctx.Provider>;
}

export function RealtimeIndicator() {
  const { status, lastSynced } = useRealtime();
  const color = status === "connected" ? "bg-success" : status === "reconnecting" ? "bg-warning animate-pulse" : "bg-danger";
  const label = status === "connected" ? "Connected" : status === "reconnecting" ? "Reconnecting" : "Disconnected";
  return (
    <div className="hidden items-center gap-2 rounded-md border border-border px-2.5 py-1.5 text-xs md:flex" title={lastSynced ? `Last synced ${lastSynced.toLocaleTimeString("id-ID")}` : undefined}>
      <span className={`size-2 rounded-full ${color}`} />
      <span className="font-medium">{label}</span>
      {lastSynced && <span className="text-muted">· {lastSynced.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>}
    </div>
  );
}
