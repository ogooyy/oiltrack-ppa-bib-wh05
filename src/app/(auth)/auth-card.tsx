import { LogoMark } from "@/components/layout/logo";

export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.15fr_1fr]">
      <div
        className="relative hidden flex-col justify-between overflow-hidden bg-sidebar p-10 text-white lg:flex"
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)",
          backgroundSize: "32px 32px",
        }}
      >
        <div className="flex items-center gap-3">
          <LogoMark className="size-10" />
          <div className="leading-none">
            <div className="mono text-lg font-semibold tracking-[0.16em]">OILTRACK</div>
            <div className="eyebrow mt-1.5 text-sidebar-fg">Oil Stock &amp; Transaction Management</div>
          </div>
        </div>

        <div className="max-w-lg">
          <div className="eyebrow flex items-center gap-2 text-accent"><span aria-hidden className="h-px w-6 bg-accent" />Warehouse WH05</div>
          <p className="mt-4 text-[34px] font-semibold leading-[1.08] [font-stretch:88%]">
            Setiap liter oli dan grease tercatat per transaksi, per shift, saat itu juga.
          </p>
          <dl className="mt-10 grid grid-cols-3 border-t border-white/10 pt-5 text-sm">
            <div><dt className="eyebrow text-sidebar-fg">Perusahaan</dt><dd className="mt-1.5 font-medium">PT Putra Perkasa Abadi</dd></div>
            <div className="border-l border-white/10 pl-5"><dt className="eyebrow text-sidebar-fg">Jobsite</dt><dd className="mt-1.5 font-medium">Borneo Indobara</dd></div>
            <div className="border-l border-white/10 pl-5"><dt className="eyebrow text-sidebar-fg">Dept · Gudang</dt><dd className="mt-1.5 font-medium">SCM · WH05</dd></div>
          </dl>
        </div>

        <p className="eyebrow text-sidebar-fg/70">Akses khusus user terdaftar · Waktu operasional WITA (UTC+8)</p>
      </div>

      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-10 flex items-center gap-3 lg:hidden">
            <LogoMark className="size-9" />
            <div className="mono font-semibold tracking-[0.16em]">OILTRACK</div>
          </div>
          <div className="eyebrow flex items-center gap-2 text-muted"><span aria-hidden className="h-px w-5 bg-accent" />WH05 · PPA BIB</div>
          <h1 className="mt-2 text-[26px] font-semibold leading-tight">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-muted">{subtitle}</p>}
          <div className="mt-7">{children}</div>
        </div>
      </div>
    </div>
  );
}
