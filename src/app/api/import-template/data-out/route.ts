import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getSession } from "@/lib/server/session";
import { loadFormProps } from "@/lib/server/ogdc-form";
import { SHIFTS } from "@/lib/data-in-import";
import { DATA_OUT_COLUMNS } from "@/lib/data-out-import";

const ROWS = 500; // jumlah baris yang diberi dropdown / format

/** Template Excel Data OUT (pengeluaran). Sheet pertama ("template") adalah yang dibaca saat upload. */
export async function GET() {
  const s = await getSession();
  if (!s?.isActive) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!s.can("ADMIN", "OPERATOR", "OILMAN")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { materials, slocs } = await loadFormProps();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("template");
  ws.addRow(DATA_OUT_COLUMNS.map((c) => c.name));

  // sheet master: pilihan valid + stok saat ini (saat template diunduh)
  const master = wb.addWorksheet("master");
  master.addRow(["shift", "tujuan_sloc", "", "pat_number", "deskripsi", "vendor_material", "satuan", "stok_saat_ini"]);
  const n = Math.max(SHIFTS.length, slocs.length, materials.length);
  for (let i = 0; i < n; i++) {
    const m = materials[i];
    master.addRow([SHIFTS[i] ?? "", slocs[i] ?? "", "", m?.pat ?? "", m?.description ?? "", m?.vendor ?? "", m?.satuan ?? "", m?.cur ?? ""]);
  }

  const notes = wb.addWorksheet("petunjuk");
  notes.addRow(["kolom", "wajib?", "keterangan"]);
  for (const c of DATA_OUT_COLUMNS) notes.addRow([c.name, c.required ? "wajib" : "opsional", c.note]);
  notes.addRow([]);
  notes.addRow(["Cara pakai"]);
  notes.addRow(["1. Satu baris = satu material. Isi kolom di sheet 'template' (sheet pertama), jangan ubah nama kolom."]);
  notes.addRow(["2. Baris dengan tanggal + shift + penerima + tujuan + no_mr_dokumen yang sama digabung menjadi SATU transaksi (satu Material Request)."]);
  notes.addRow(["3. Isi pat_number persis seperti sheet 'master'. Kolom stok_saat_ini di sheet master adalah stok saat template diunduh."]);
  notes.addRow(["4. Stok tidak boleh minus. Kalau stok belum masuk, import Data IN dulu. Transaksi diposting sesuai urutan baris."]);
  notes.addRow(["5. Upload di halaman Data OUT. Akan ada preview dulu; stok baru berkurang setelah kamu klik Posting."]);
  notes.addRow(["6. File yang sama diupload dua kali tidak menggandakan pengeluaran (transaksi identik dilewati)."]);

  const ex = wb.addWorksheet("contoh");
  ex.addRow(DATA_OUT_COLUMNS.map((c) => c.name));
  const sample = DATA_OUT_COLUMNS.map((c) => c.example);
  ex.addRow(sample);
  const second = [...sample]; second[DATA_OUT_COLUMNS.findIndex((c) => c.name === "pat_number")] = "1400000088"; second[DATA_OUT_COLUMNS.findIndex((c) => c.name === "qty")] = "500";
  ex.addRow(second);
  ex.addRow([]);
  ex.addRow(["Contoh saja, tidak ikut diupload. Dua baris di atas = satu transaksi (satu MR) dengan dua material."]);

  // dropdown + format di sheet template
  const col = (name: string) => DATA_OUT_COLUMNS.findIndex((c) => c.name === name) + 1;
  const shiftCol = col("shift"), dateCol = col("tanggal"), patCol = col("pat_number"), tujuanCol = col("tujuan");
  ws.getColumn(dateCol).numFmt = "yyyy-mm-dd";
  for (let r = 2; r <= ROWS + 1; r++) {
    ws.getCell(r, shiftCol).dataValidation = { type: "list", allowBlank: true, formulae: [`master!$A$2:$A$${SHIFTS.length + 1}`] };
    if (materials.length) ws.getCell(r, patCol).dataValidation = { type: "list", allowBlank: true, showErrorMessage: false, formulae: [`master!$D$2:$D$${materials.length + 1}`] };
    if (slocs.length) ws.getCell(r, tujuanCol).dataValidation = { type: "list", allowBlank: true, showErrorMessage: false, formulae: [`master!$B$2:$B$${slocs.length + 1}`] };
  }

  for (const sheet of [ws, master, notes, ex]) {
    sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF102C46" } };
    sheet.columns.forEach((c) => { c.width = 22; });
    sheet.views = [{ state: "frozen", ySplit: 1 }];
  }
  notes.getColumn(3).width = 80;
  master.getColumn(5).width = 44;

  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(new Uint8Array(buf as ArrayBuffer), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": 'attachment; filename="OILTRACK_template_data-out.xlsx"',
      "cache-control": "no-store",
    },
  });
}
