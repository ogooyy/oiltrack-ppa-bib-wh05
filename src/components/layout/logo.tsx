import { cn } from "@/lib/utils";

/** OILTRACK mark: an oil drop with a dipstick level line, on a safety-orange plate. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="3" fill="#E8590C" />
      <path d="M16 6c-3.4 4.2-6 7.6-6 10.7a6 6 0 0 0 12 0C22 13.6 19.4 10.2 16 6Z" fill="#1D1C1A" />
      <path d="M10.6 17.5h10.8" stroke="#E8590C" strokeWidth="1.4" />
      <path d="M13.2 14.6l1.6-2.2" stroke="#F3F1EC" strokeWidth="1.3" strokeLinecap="round" opacity=".7" />
      <path d="M6 27h20" stroke="#1D1C1A" strokeWidth="1.6" />
      <path d="M8 25.2v1.8M12 25.8v1.2M16 25.2v1.8M20 25.8v1.2M24 25.2v1.8" stroke="#1D1C1A" strokeWidth="1.1" />
    </svg>
  );
}

export function Logo({ collapsed, className }: { collapsed?: boolean; className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <LogoMark />
      {!collapsed && (
        <div className="leading-none">
          <div className="mono text-[14px] font-semibold tracking-[0.14em] text-white">OILTRACK</div>
          <div className="eyebrow mt-1 text-[9.5px] text-sidebar-fg/80">WH05 · PPA BIB</div>
        </div>
      )}
    </div>
  );
}
