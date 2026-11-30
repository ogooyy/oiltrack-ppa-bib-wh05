"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Camera } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { PageHeader, Card, Button, ErrorState, Input, Field } from "@/components/ui/primitives";

interface Detector { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> }

/** Camera QR scanning via the BarcodeDetector API when the device supports it; manual entry otherwise. */
export default function ScanPage() {
  const router = useRouter();
  const video = React.useRef<HTMLVideoElement>(null);
  const [supported, setSupported] = React.useState<boolean | null>(null);
  const [running, setRunning] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [manual, setManual] = React.useState("");
  React.useEffect(() => { setSupported(typeof window !== "undefined" && "BarcodeDetector" in window && !!navigator.mediaDevices?.getUserMedia); }, []);

  const handle = React.useCallback((raw: string) => {
    const m = raw.match(/\/containers\/q\/([0-9a-f-]{36})/i);
    if (m) router.push(`/containers/q/${m[1]}`); else setErr(`QR tidak dikenali: ${raw}`);
  }, [router]);

  const start = async () => {
    setErr(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      if (!video.current) return;
      video.current.srcObject = stream; await video.current.play(); setRunning(true);
      const Ctor = (window as unknown as { BarcodeDetector: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
      const det = new Ctor({ formats: ["qr_code"] });
      const loop = async () => {
        if (!video.current || video.current.readyState < 2) return requestAnimationFrame(loop);
        try { const r = await det.detect(video.current); if (r[0]) { stream.getTracks().forEach((t) => t.stop()); setRunning(false); return handle(r[0].rawValue); } } catch { /* keep scanning */ }
        requestAnimationFrame(loop);
      };
      loop();
    } catch (e) { setErr(`Kamera tidak bisa dibuka: ${(e as Error).message}`); }
  };

  return (
    <div className="mx-auto max-w-lg">
      <PageHeader title="Scan QR Container" description="Arahkan kamera ke QR pada IBC / Grease Tank." />
      <Card className="space-y-4 p-4">
        {supported === false && <p className="text-sm text-muted">Browser/perangkat ini tidak mendukung scan QR langsung. Gunakan aplikasi kamera bawaan (QR akan membuka halaman container) atau cari nomor di bawah.</p>}
        {supported && (<>
          <video ref={video} className="aspect-square w-full rounded-md bg-black object-cover" playsInline muted />
          {!running && <Button size="lg" className="w-full" onClick={start}><Camera /> Mulai scan</Button>}
        </>)}
        {err && <ErrorState message={err} />}
        <form onSubmit={async (e) => { e.preventDefault(); if (!manual.trim()) return; setErr(null);
          const { data } = await supabaseBrowser().from("containers").select("id, serial_no").ilike("serial_no", `%${manual.trim().replace(/[%_]/g, "")}%`).limit(2);
          if (data?.length === 1) router.push(`/containers/${data[0].id}`); else setErr(data?.length ? "Lebih dari satu container cocok — perjelas nomor." : "Nomor tidak ditemukan."); }} className="flex items-end gap-2">
          <Field label="Atau cari nomor" className="flex-1"><Input value={manual} onChange={(e) => setManual(e.target.value.toUpperCase())} placeholder="mis. SEFAS-001" /></Field>
          <Button type="submit" variant="outline">Cari</Button>
        </form>
      </Card>
    </div>
  );
}
