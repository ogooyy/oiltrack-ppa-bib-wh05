import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getSession } from "@/lib/server/session";
import { loadFormProps } from "@/lib/server/ogdc-form";
import { DATA_IN_COLUMNS, SHIFTS } from "@/lib/data-in-import";

const ROWS = 500; // jumlah baris yang diberi dropdown / format

/** Template Excel Data IN (penerimaan). Sheet pertama ("template") adalah yang dibaca saat upload. */
export async function GET() {
  const s = await getSession();
  if (!s?.isActive) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!s.can("ADMIN", "OPERATOR", "OILMAN")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { materials, vendors } = await loadFormProps();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("template");
  ws.addRow(DATA_IN_COLUMNS.map((c) => c.name));

  // sheet master: daftar pilihan yang valid
  const master = wb.addWorksheet("master");
  master.addRow(["vendor", "shift", "", "pat_number", "deskripsi", "vendor_material", "satuan"]);
  const n = Math.max(vendors.length, SHIFTS.length, materials.length);
  for (let i = 0; i < n; i++) {
    const m = materials[i];
    master.addRow([vendors[i] ?? "", SHIFTS[i] ?? "", "", m?.pat ?? "", m?.description ?? "", m?.vendor ?? "", m?.satuan ?? ""]);
  }

  const notes = wb.addWorksheet("petunjuk");
  notes.addRow(["kolom", "wajib?", "keterangan"]);
  for (const c of DATA_IN_COLUMNS) notes.addRow([c.name, c.required ? "wajib" : "opsional", c.note]);
  notes.addRow([]);
  notes.addRow(["Cara pakai"]);
  notes.addRow(["1. Satu baris = satu material. Isi kolom di sheet 'template' (sheet pertama), jangan ubah nama kolom."]);
  notes.addRow(["2. Baris dengan tanggal + vendor + no_po_fillup + no_surat_jalan_do yang sama digabung menjadi SATU transaksi."]);
  notes.addRow(["3. Kolom header transaksi (penerima, driver, security, dst.) isi sama di semua baris transaksi itu."]);
  notes.addRow(["4. Isi vendor dan pat_number persis seperti sheet 'master'. Material harus milik vendor yang sama."]);
  notes.addRow(["5. Upload di halaman Data IN. Akan ada preview dulu; stok baru bertambah setelah kamu klik Posting."]);
  notes.addRow(["6. File yang sama diupload dua kali tidak menggandakan stok (transaksi identik dilewati)."]);

  const ex = wb.addWorksheet("contoh");
  ex.addRow(DATA_IN_COLUMNS.map((c) => c.name));
  const sample = DATA_IN_COLUMNS.map((c) => c.example);
  ex.addRow(sample);
  const second = [...sample]; second[DATA_IN_COLUMNS.findIndex((c) => c.name === "pat_number")] = "1400000274"; second[DATA_IN_COLUMNS.findIndex((c) => c.name === "qty")] = "100";
  ex.addRow(second);
  ex.addRow([]);
  ex.addRow(["Contoh saja, tidak ikut diupload. Dua baris di atas = satu transaksi dengan dua material."]);

  // dropdown + format di sheet template
  const col = (name: string) => DATA_IN_COLUMNS.findIndex((c) => c.name === name) + 1;
  const vendorCol = col("vendor"), shiftCol = col("shift"), dateCol = col("tanggal"), timeCol = col("jam_penerimaan"), patCol = col("pat_number");
  ws.getColumn(dateCol).numFmt = "yyyy-mm-dd";
  ws.getColumn(timeCol).numFmt = "hh:mm";
  for (let r = 2; r <= ROWS + 1; r++) {
    if (vendors.length) ws.getCell(r, vendorCol).dataValidation = { type: "list", allowBlank: true, formulae: [`master!$A$2:$A$${vendors.length + 1}`] };
    ws.getCell(r, shiftCol).dataValidation = { type: "list", allowBlank: true, formulae: [`master!$B$2:$B$${SHIFTS.length + 1}`] };
    if (materials.length) ws.getCell(r, patCol).dataValidation = { type: "list", allowBlank: true, showErrorMessage: false, formulae: [`master!$D$2:$D$${materials.length + 1}`] };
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
      "content-disposition": 'attachment; filename="OILTRACK_template_data-in.xlsx"',
      "cache-control": "no-store",
    },
  });
}
