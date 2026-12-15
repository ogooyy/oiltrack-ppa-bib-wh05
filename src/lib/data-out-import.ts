/**
 * Import Data OUT (pengeluaran) dari Excel. Memakai helper yang sama dengan import Data IN.
 *
 * Satu baris Excel = satu baris material. Baris dengan tanggal + shift + penerima + tujuan + no_mr yang sama
 * digabung menjadi SATU transaksi (satu Material Request), seperti satu form Data OUT dengan beberapa baris.
 *
 * Aturan stok database: stok tidak boleh minus saat posting (dicek terhadap stok SAAT INI, urutan posting = urutan file).
 * Preview memperkirakan stok berjalan sebagai peringatan; keputusan akhir tetap di database.
 */
import { deterministicKey, normDate, normQty, normShift, pick, SHIFTS, type ImportColumn, type ImportMaterial, type ParsedGroup } from "@/lib/data-in-import";

export const DATA_OUT_COLUMNS: ImportColumn[] = [
  { name: "tanggal", required: true, scope: "header", note: "Tanggal pengeluaran. Format YYYY-MM-DD (mis. 2026-12-15).", example: "2026-12-15", aliases: ["TANGGAL", "DATE"] },
  { name: "shift", required: false, scope: "header", note: "Opsional. Pilih: Shift 1 / Shift 2 / Non Shift.", example: "Shift 1", aliases: ["SHIFT"] },
  { name: "penerima", required: false, scope: "header", note: "Opsional. Diminta oleh / penerima.", example: "Gusti", aliases: ["PENERIMA", "NAMA PENERIMA", "DIMINTA OLEH"] },
  { name: "sumber", required: false, scope: "header", note: "Opsional. Kosong = WH05.", example: "WH05", aliases: ["SUMBER", "FROM", "DARI"] },
  { name: "tujuan", required: false, scope: "header", note: "Opsional tapi sebaiknya diisi: SLOC, lube station, atau unit (mis. LS01).", example: "LS01", aliases: ["TUJUAN", "TO", "KE"] },
  { name: "no_mr_dokumen", required: false, scope: "header", note: "Opsional. Kosong = nomor MR dibuat otomatis.", example: "", aliases: ["NO MR DOKUMEN", "NO MR", "NO DOKUMEN", "DO NUMBER"] },
  { name: "pat_number", required: true, scope: "line", note: "PAT number material persis seperti di sheet master.", example: "1400000291", aliases: ["PAT NUMBER", "PAT", "PART NUMBER", "MATERIAL"] },
  { name: "qty", required: true, scope: "line", note: "Jumlah keluar, lebih dari 0, tidak boleh melebihi stok.", example: "1000", aliases: ["QTY", "QTY OUT", "JUMLAH"] },
  { name: "satuan", required: false, scope: "line", note: "Opsional. Kosong = satuan bawaan material.", example: "LITER", aliases: ["SATUAN", "UOM"] },
  { name: "no_lambung", required: false, scope: "line", note: "Opsional. Beberapa No Lambung dipisah koma: qty dibagi rata.", example: "KKJ7290", aliases: ["NO LAMBUNG", "LAMBUNG"] },
];

export async function parseDataOutRows(rows: { row: number; data: Record<string, unknown> }[], materials: ImportMaterial[]): Promise<ParsedGroup[]> {
  const byPat = new Map(materials.map((m) => [m.pat.toUpperCase().trim(), m]));
  type Draft = { rows: number[]; head: Record<string, string>; lines: { materialId: string; qty: number; satuan: string; noLambung: string; pat: string }[]; issues: string[]; total: number };
  const drafts = new Map<string, Draft>();

  for (const { row, data } of rows) {
    const v: Record<string, string> = {};
    for (const c of DATA_OUT_COLUMNS) v[c.name] = pick(data, c);
    if (Object.values(v).every((x) => x === "")) continue;
    const date = normDate(v.tanggal);
    const gk = [date ?? v.tanggal, v.shift.toUpperCase(), v.penerima.toUpperCase(), v.tujuan.toUpperCase(), v.no_mr_dokumen.toUpperCase()].join("|");
    let d = drafts.get(gk);
    const first = !d;
    if (!d) { d = { rows: [], head: v, lines: [], issues: [], total: 0 }; drafts.set(gk, d); }
    d.rows.push(row);
    const at = `Baris ${row}`;

    if (first) {
      if (!v.tanggal) d.issues.push(`${at}: kolom tanggal wajib diisi.`);
      else if (!date) d.issues.push(`${at}: tanggal "${v.tanggal.slice(0, 10)}" tidak valid (pakai YYYY-MM-DD).`);
      if (v.shift && !normShift(v.shift)) d.issues.push(`${at}: shift "${v.shift}" tidak dikenal (pilih ${SHIFTS.join(" / ")}).`);
    }

    const pat = v.pat_number.toUpperCase().trim();
    const mat = byPat.get(pat);
    const qty = normQty(v.qty);
    if (!pat) d.issues.push(`${at}: pat_number wajib diisi.`);
    else if (!mat) d.issues.push(`${at}: material "${v.pat_number}" tidak ditemukan (cek sheet master).`);
    if (!Number.isFinite(qty) || qty <= 0) d.issues.push(`${at}: qty "${v.qty}" harus angka lebih dari 0.`);
    if (mat && Number.isFinite(qty) && qty > 0) { d.lines.push({ materialId: mat.id, qty, satuan: (v.satuan || mat.satuan).toUpperCase(), noLambung: v.no_lambung.toUpperCase(), pat: mat.pat }); d.total += qty; }
  }

  // Perkiraan stok berjalan menurut urutan posting. Hanya transaksi tanpa masalah yang mengurangi stok.
  const running = new Map(materials.map((m) => [m.id, m.cur]));
  const out: ParsedGroup[] = [];
  for (const d of drafts.values()) {
    const h = d.head;
    const date = normDate(h.tanggal);
    const warnings: string[] = [];
    if (!d.issues.length) {
      const need = new Map<string, number>();
      for (const l of d.lines) need.set(l.materialId, (need.get(l.materialId) ?? 0) + l.qty);
      for (const [id, q] of need) {
        const have = running.get(id);
        const pat = d.lines.find((l) => l.materialId === id)?.pat ?? id;
        if (have === undefined) continue;
        if (q > have + 1e-9) warnings.push(`Stok ${pat} kemungkinan tidak cukup: perkiraan tersedia ${have}, diminta ${q}. Database akan menolak kalau stok memang kurang.`);
        running.set(id, have - q);
      }
    }
    const payload: Record<string, unknown> = {
      type: "OUT", docKind: "STD", date: date ?? "", shift: normShift(h.shift) ?? "", penerima: h.penerima, sumber: (h.sumber || "WH05").toUpperCase(),
      tujuan: h.tujuan.toUpperCase(), doNumber: h.no_mr_dokumen,
      lines: d.lines.map((l) => ({ materialId: l.materialId, qty: l.qty, satuan: l.satuan, noLambung: l.noLambung })),
    };
    if (!d.issues.length) payload.idempotencyKey = await deterministicKey(JSON.stringify(payload));
    out.push({ rows: d.rows, label: `${h.no_mr_dokumen || "(MR otomatis)"} · ${h.tujuan || "tanpa tujuan"} · ${date ?? h.tanggal.slice(0, 10)}`, issues: d.issues, warnings, payload, totalQty: d.total });
  }
  return out;
}
