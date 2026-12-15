/**
 * Import Data IN (penerimaan) dari Excel.
 * Dipakai bersama oleh template (server) dan upload (browser), jadi tanpa "server-only".
 *
 * Satu baris Excel = satu baris material. Baris dengan kombinasi
 * tanggal + vendor + No PO/Fill Up + No Surat Jalan/DO yang sama digabung menjadi SATU transaksi,
 * sama seperti satu form Data IN dengan beberapa baris material.
 */

export const SHIFTS = ["Shift 1", "Shift 2", "Non Shift"] as const;

export interface ImportColumn {
  name: string;
  required: boolean;
  scope: "header" | "line";
  note: string;
  example: string;
  aliases: string[];
}

export const DATA_IN_COLUMNS: ImportColumn[] = [
  { name: "tanggal", required: true, scope: "header", note: "Tanggal penerimaan. Format YYYY-MM-DD (mis. 2026-12-15).", example: "2026-12-15", aliases: ["TANGGAL", "TANGGAL PENERIMAAN", "DATE"] },
  { name: "shift", required: true, scope: "header", note: "Pilih: Shift 1 / Shift 2 / Non Shift.", example: "Shift 1", aliases: ["SHIFT"] },
  { name: "vendor", required: true, scope: "header", note: "Kode vendor persis seperti di sheet master (mis. PPN).", example: "PPN", aliases: ["VENDOR", "SUPPLIER", "SUPPLIER VENDOR"] },
  { name: "jam_penerimaan", required: true, scope: "header", note: "Jam penerimaan format HH:MM (WITA).", example: "08:30", aliases: ["JAM PENERIMAAN", "JAM", "RECEIVING TIME"] },
  { name: "penerima", required: true, scope: "header", note: "Nama penerima / crew oil storage.", example: "Budi", aliases: ["PENERIMA", "CREW OIL STORAGE"] },
  { name: "transportir", required: true, scope: "header", note: "Nama transportir / ekspedisi.", example: "PT Angkut Jaya", aliases: ["TRANSPORTIR", "EKSPEDISI", "TRANSPORTER"] },
  { name: "driver", required: true, scope: "header", note: "Nama driver supplier.", example: "Andi", aliases: ["DRIVER", "DRIVER SUPPLIER"] },
  { name: "no_polisi", required: true, scope: "header", note: "Nomor polisi kendaraan.", example: "DA 1234 XX", aliases: ["NO POLISI", "NOPOL", "VEHICLE NO"] },
  { name: "no_po_fillup", required: true, scope: "header", note: "Nomor PO / No Fill Up (dipakai untuk realisasi rencana Fill Up).", example: "FU-001", aliases: ["NO PO FILLUP", "NO PO", "FILLUP NO", "NO FILL UP", "NOMOR PO"] },
  { name: "no_surat_jalan_do", required: true, scope: "header", note: "Nomor surat jalan / DO.", example: "DO-2026-0001", aliases: ["NO SURAT JALAN DO", "NO DO", "SURAT JALAN", "DO NUMBER", "NOMOR DO"] },
  { name: "security", required: true, scope: "header", note: "Nama security (diperiksa oleh).", example: "Rahmat", aliases: ["SECURITY", "DIPERIKSA OLEH"] },
  { name: "group_leader", required: true, scope: "header", note: "Nama group leader (diketahui oleh).", example: "Joko", aliases: ["GROUP LEADER", "DIKETAHUI OLEH"] },
  { name: "sumber", required: false, scope: "header", note: "Opsional. Sumber barang (mis. PERTAMINA).", example: "PERTAMINA", aliases: ["SUMBER", "SOURCE"] },
  { name: "remarks", required: false, scope: "header", note: "Opsional. Catatan.", example: "", aliases: ["REMARKS", "CATATAN", "KETERANGAN"] },
  { name: "pat_number", required: true, scope: "line", note: "PAT number material persis seperti di sheet master.", example: "1400000088", aliases: ["PAT NUMBER", "PAT", "PART NUMBER", "MATERIAL"] },
  { name: "qty", required: true, scope: "line", note: "Jumlah diterima, lebih dari 0.", example: "200", aliases: ["QTY", "QTY IN", "JUMLAH"] },
  { name: "satuan", required: false, scope: "line", note: "Opsional. Kosong = satuan bawaan material.", example: "LITER", aliases: ["SATUAN", "UOM"] },
  { name: "no_lambung", required: false, scope: "line", note: "Opsional. Beberapa No Lambung dipisah koma: qty dibagi rata.", example: "", aliases: ["NO LAMBUNG", "LAMBUNG"] },
];

export interface ImportMaterial { id: string; pat: string; vendor: string; satuan: string; /** stok WH05 saat halaman dibuka (untuk perkiraan Data OUT) */ cur?: number }

export interface ParsedGroup {
  /** Nomor baris Excel yang membentuk transaksi ini (baris 1 = header). */
  rows: number[];
  label: string;
  issues: string[];
  /** Peringatan yang tidak memblokir posting (mis. perkiraan stok kurang); database tetap yang memutuskan. */
  warnings: string[];
  payload: Record<string, unknown>;
  /** Total qty per transaksi (untuk preview). */
  totalQty: number;
}

const norm = (k: string) => k.toUpperCase().replace(/[^A-Z0-9]/g, "");

export function pick(row: Record<string, unknown>, col: ImportColumn): string {
  const m = new Map(Object.entries(row).map(([k, v]) => [norm(k), v]));
  for (const a of [col.name, ...col.aliases]) {
    const v = m.get(norm(a));
    if (v !== undefined && v !== null && String(v).trim() !== "") return cellText(v);
  }
  return "";
}

export function cellText(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object" && v !== null) {
    if ("result" in v) return cellText((v as { result: unknown }).result);
    if ("text" in v) return String((v as { text: unknown }).text).trim();
    if ("richText" in v) return (v as { richText: { text: string }[] }).richText.map((t) => t.text).join("").trim();
  }
  return String(v).trim();
}

/** Terima YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, atau tanggal Excel (ISO dari Date). */
export function normDate(s: string): string | null {
  if (!s) return null;
  let iso: string | null = null;
  const a = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (a) iso = `${a[1]}-${a[2]}-${a[3]}`;
  else { const b = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s); if (b) iso = `${b[3]}-${b[2].padStart(2, "0")}-${b[1].padStart(2, "0")}`; }
  if (!iso) return null;
  const t = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== iso ? null : iso;
}

/** Terima HH:MM, HH.MM, pecahan hari Excel, atau jam dari sel waktu Excel (ISO 1899-12-30THH:MM). */
export function normTime(s: string): string | null {
  if (!s) return null;
  const iso = /T(\d{2}):(\d{2})/.exec(s);
  if (iso) return `${iso[1]}:${iso[2]}`;
  const hm = /^(\d{1,2})[:.](\d{2})/.exec(s);
  if (hm && Number(hm[1]) < 24 && Number(hm[2]) < 60) return `${hm[1].padStart(2, "0")}:${hm[2]}`;
  if (/^0?\.\d+$|^0$|^1$/.test(s)) { const mins = Math.round(Number(s) * 1440) % 1440; return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`; }
  return null;
}

export function normQty(s: string): number {
  if (!s) return NaN;
  let t = s.replace(/\s/g, "");
  if (t.includes(",") && t.includes(".")) t = t.replace(/\./g, "").replace(",", ".");
  else if (t.includes(",")) t = t.replace(",", ".");
  return Number(t);
}

export function normShift(s: string): string | null {
  const k = s.toUpperCase().replace(/\s+/g, " ").trim();
  return SHIFTS.find((x) => x.toUpperCase() === k) ?? null;
}

/** UUID deterministik dari isi transaksi: file yang sama diupload ulang tidak menggandakan stok. */
export async function deterministicKey(seed: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(seed));
  const b = new Uint8Array(buf).slice(0, 16);
  b[6] = (b[6] & 0x0f) | 0x50; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const HEADER_COLS = DATA_IN_COLUMNS.filter((c) => c.scope === "header");

export async function parseDataInRows(rows: { row: number; data: Record<string, unknown> }[], materials: ImportMaterial[], vendors: string[]): Promise<ParsedGroup[]> {
  const byPat = new Map(materials.map((m) => [m.pat.toUpperCase().trim(), m]));
  const vendorSet = new Set(vendors.map((v) => v.toUpperCase()));
  type Draft = { rows: number[]; head: Record<string, string>; lines: { materialId: string; qty: number; satuan: string; noLambung: string }[]; issues: string[]; total: number };
  const drafts = new Map<string, Draft>();

  for (const { row, data } of rows) {
    const v: Record<string, string> = {};
    for (const c of DATA_IN_COLUMNS) v[c.name] = pick(data, c);
    if (Object.values(v).every((x) => x === "")) continue; // baris kosong
    const date = normDate(v.tanggal);
    const gk = [date ?? v.tanggal, v.vendor.toUpperCase(), v.no_po_fillup.toUpperCase(), v.no_surat_jalan_do.toUpperCase()].join("|");
    let d = drafts.get(gk);
    const first = !d;
    if (!d) { d = { rows: [], head: v, lines: [], issues: [], total: 0 }; drafts.set(gk, d); }
    d.rows.push(row);
    const at = `Baris ${row}`;

    if (first) {
      for (const c of HEADER_COLS) if (c.required && !v[c.name]) d.issues.push(`${at}: kolom ${c.name} wajib diisi.`);
      if (v.tanggal && !date) d.issues.push(`${at}: tanggal "${v.tanggal.slice(0, 10)}" tidak valid (pakai YYYY-MM-DD).`);
      if (v.shift && !normShift(v.shift)) d.issues.push(`${at}: shift "${v.shift}" tidak dikenal (pilih ${SHIFTS.join(" / ")}).`);
      if (v.vendor && !vendorSet.has(v.vendor.toUpperCase())) d.issues.push(`${at}: vendor "${v.vendor}" tidak ada di master.`);
      if (v.jam_penerimaan && !normTime(v.jam_penerimaan)) d.issues.push(`${at}: jam_penerimaan "${v.jam_penerimaan}" tidak valid (pakai HH:MM).`);
    } else {
      // Kolom header harus sama di semua baris satu transaksi (selain tanggal/vendor/PO/DO yang sudah jadi kunci).
      for (const c of HEADER_COLS) {
        // remarks = catatan bebas, boleh beda per baris (yang terisi pertama dipakai).
        if (["tanggal", "vendor", "no_po_fillup", "no_surat_jalan_do", "remarks"].includes(c.name)) continue;
        if (v[c.name] && d.head[c.name] && v[c.name].toUpperCase() !== d.head[c.name].toUpperCase() && !(c.name === "jam_penerimaan" && normTime(v[c.name]) === normTime(d.head[c.name]))) {
          d.issues.push(`${at}: ${c.name} "${v[c.name]}" beda dengan baris pertama transaksi ini ("${d.head[c.name]}").`);
        }
      }
      if (!d.head.remarks && v.remarks) d.head.remarks = v.remarks;
    }

    const pat = v.pat_number.toUpperCase().trim();
    const mat = byPat.get(pat);
    const qty = normQty(v.qty);
    if (!pat) d.issues.push(`${at}: pat_number wajib diisi.`);
    else if (!mat) d.issues.push(`${at}: material "${v.pat_number}" tidak ditemukan (cek sheet master).`);
    else if (v.vendor && mat.vendor && mat.vendor.toUpperCase() !== v.vendor.toUpperCase()) d.issues.push(`${at}: material ${mat.pat} milik vendor ${mat.vendor}, bukan ${v.vendor}.`);
    if (!Number.isFinite(qty) || qty <= 0) d.issues.push(`${at}: qty "${v.qty}" harus angka lebih dari 0.`);
    if (mat && Number.isFinite(qty) && qty > 0) { d.lines.push({ materialId: mat.id, qty, satuan: (v.satuan || mat.satuan).toUpperCase(), noLambung: v.no_lambung.toUpperCase() }); d.total += qty; }
  }

  const out: ParsedGroup[] = [];
  for (const d of drafts.values()) {
    const h = d.head;
    const date = normDate(h.tanggal);
    const payload: Record<string, unknown> = {
      type: "IN", docKind: "STD", date: date ?? "", shift: normShift(h.shift) ?? "", vendor: h.vendor.toUpperCase(), receivingTime: normTime(h.jam_penerimaan) ?? "",
      penerima: h.penerima, transporter: h.transportir, driver: h.driver, vehicleNo: h.no_polisi, fillupNo: h.no_po_fillup.toUpperCase(),
      doNumber: h.no_surat_jalan_do, security: h.security, groupLeader: h.group_leader, sumber: h.sumber.toUpperCase(), remarks: h.remarks, lines: d.lines,
    };
    if (!d.issues.length) payload.idempotencyKey = await deterministicKey(JSON.stringify(payload));
    out.push({ rows: d.rows, label: `${h.no_surat_jalan_do || "(tanpa DO)"} · ${h.vendor || "?"} · ${date ?? h.tanggal.slice(0, 10)}`, issues: d.issues, warnings: [], payload, totalQty: d.total });
  }
  return out;
}
