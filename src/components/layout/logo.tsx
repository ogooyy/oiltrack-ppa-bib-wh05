import { cn } from "@/lib/utils";

/** OILTRACK mark: an oil drop sitting on a stacked inventory pallet. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} aria-hidden="true">
      <rect x="2" y="2" width="28" height="28" rx="7" fill="#102C46" />
      <path d="M16 6.5c-2.9 3.6-5.2 6.6-5.2 9.3a5.2 5.2 0 0 0 10.4 0c0-2.7-2.3-5.7-5.2-9.3Z" fill="#F59E0B" />
      <path d="M14.3 15.4a2 2 0 0 0 1.9 2.4" stroke="#102C46" strokeWidth="1.3" strokeLinecap="round" fill="none" opacity=".55" />
      <rect x="7" y="22.5" width="18" height="2.2" rx="1.1" fill="#C9D6E3" />
      <rect x="9" y="25.6" width="3" height="1.6" rx=".6" fill="#C9D6E3" />
      <rect x="14.5" y="25.6" width="3" height="1.6" rx=".6" fill="#C9D6E3" />
      <rect x="20" y="25.6" width="3" height="1.6" rx=".6" fill="#C9D6E3" />
    </svg>
  );
}

export function Logo({ collapsed, className }: { collapsed?: boolean; className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <LogoMark />
      {!collapsed && (
        <div className="leading-tight">
          <div className="text-[15px] font-bold tracking-[0.08em] text-white">OILTRACK</div>
          <div className="text-[10px] text-sidebar-fg">WH05 · PPA BIB</div>
        </div>
      )}
    </div>
  );
}
