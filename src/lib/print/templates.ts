// Template dokumen PPA, di-port dari Inventory OGDC (code.gs V27.12): Material Request, Berita Acara Penerimaan
// (PPA-BIB-F-FLO-27), Delivery Note IBC, dan Monitoring IBC. Layout & CSS dipertahankan; data dari OILTRACK.
import { PPA_LOGO, PPA_LOGO_DN } from "./logos";

const esc = (v: unknown) => String(v ?? "").trim().replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const clean = (v: unknown) => String(v ?? "").trim();
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const qtyText = (v: unknown) => { const n = num(v); return Math.round(n) === n ? String(n) : String(Math.round(n * 100) / 100).replace(".", ","); };
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS_ID = ["MINGGU", "SENIN", "SELASA", "RABU", "KAMIS", "JUMAT", "SABTU"];
const witaTime = (iso?: string | null) => (iso ? new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Makassar", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "");
const witaStamp = (iso?: string | null) => {
  const d = iso ? new Date(iso) : new Date();
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Makassar", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}${p.month}${p.day}-${p.hour}${p.minute}${p.second}`;
};

/** Toolbar layar (tidak ikut tercetak) + auto dialog cetak. */
export function printShell(title: string, inner: string, pageCss: string) {
  return `<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${pageCss}
.ot-bar{position:fixed;top:0;left:0;right:0;z-index:9;display:flex;gap:8px;align-items:center;justify-content:flex-end;padding:8px 12px;background:#191917;color:#fff;font:13px Arial,sans-serif}
.ot-bar span{margin-right:auto}.ot-bar button{border:0;border-radius:6px;padding:7px 14px;font-weight:700;cursor:pointer;background:#E8590C;color:#191917}.ot-bar button.sec{background:#3B3934;color:#fff}
@media screen{body{padding-top:48px!important;background:#e5e7eb!important}.sheet{margin:0 auto 12px;box-shadow:0 2px 10px rgba(0,0,0,.15);background:#fff}}
@media print{.ot-bar{display:none}}
</style></head><body><div class="ot-bar"><span>${esc(title)}</span><button class="sec" onclick="window.close()">Tutup</button><button onclick="window.print()">Cetak / Simpan PDF</button></div>${inner}
<script>window.addEventListener('load',function(){setTimeout(function(){window.print()},400)})</script></body></html>`;
}

// ------------------------------------------------------------------ MATERIAL REQUEST (Data OUT)
export interface MrData {
  trxNo: string; date: string; shift?: string | null; penerima?: string | null; tujuan?: string | null; sumber?: string | null; doNumber?: string | null;
  vendor?: string | null; username?: string | null; createdAt?: string | null;
  lines: { pat: string; description: string; qty: number; satuan?: string | null; noLambung?: string | null; vendor?: string | null }[];
}
export function buildMrHtml(p: MrData) {
  const dateId = (() => { const s = p.date.slice(0, 10).split("-"); return s.length === 3 ? `${s[2]}-${s[1]}-${s[0]}` : p.date; })();
  const displayVendor = clean(p.vendor) || clean(p.lines.find((l) => clean(l.vendor))?.vendor);
  const noMr = clean(p.doNumber) || `MR-${witaStamp(p.createdAt)}`;
  const unitTransfer = clean(p.tujuan) || clean(p.sumber) || "-";
  const transferTo = clean(p.penerima) || "-";
  let rows = "";
  const rowCount = Math.max(10, p.lines.length);
  for (let i = 0; i < rowCount; i++) {
    const l = p.lines[i];
    rows += `<tr><td class="c center">${i + 1}</td><td class="material">${esc(l?.pat)}</td><td class="description">${esc(l?.description)}</td>` +
      `<td class="qty center">${l ? esc(qtyText(l.qty)) : "&nbsp;"}</td><td class="unit center">${esc(l?.satuan)}</td><td class="lambung">${esc(l?.noLambung)}</td>` +
      `<td class="remarks">${l ? esc(clean(l.vendor) || displayVendor) : ""}</td></tr>`;
  }
  const css = "@page{size:A4 landscape;margin:0}" +
    "html,body{margin:0;padding:0;background:#fff;color:#000}" +
    "*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}" +
    "body{font-family:Arial,Helvetica,sans-serif;font-size:7.6pt}" +
    ".sheet{width:297mm;min-height:210mm;border:0.45mm solid #111;padding:8mm;page-break-after:always;overflow:hidden}" +
    ".head{width:100%;height:23.5mm;border-collapse:collapse;border:0.45mm solid #111;table-layout:fixed}" +
    ".head td{border:0.30mm solid #111;padding:0;text-align:center;vertical-align:middle}" +
    ".head-logo{width:12%;height:18.2mm;border-right:0!important}.head-company{border-left:0!important}.head-logo img{width:14.5mm;height:auto;display:block;margin:0 auto}" +
    ".head-company{height:18.2mm;padding:0.8mm 2mm!important;line-height:1.04}" +
    ".company-name{font-size:12.2pt;font-weight:700;line-height:1}.company-business{font-size:8.7pt;font-weight:700;line-height:1.04}" +
    ".company-address{font-size:5.2pt;font-weight:700;line-height:1.08;margin-top:0.7mm}.company-contact{font-size:4.8pt;font-weight:700;line-height:1.08}" +
    ".doc-title{height:5.1mm;font-size:8.7pt;font-weight:700;letter-spacing:0.05mm}" +
    ".meta-wrap{width:100%;border-collapse:collapse;margin:2.4mm 0 2.1mm;table-layout:fixed}" +
    ".meta-wrap>tbody>tr>td{width:50%;vertical-align:top;padding:0}" +
    ".meta-wrap>tbody>tr>td:first-child{padding-right:4.2mm}.meta-wrap>tbody>tr>td:last-child{padding-left:4.2mm}" +
    ".meta{width:100%;border-collapse:collapse;table-layout:fixed}.meta td{height:5.0mm;padding:0.25mm 0.7mm;vertical-align:middle;font-size:7.5pt}" +
    ".meta .label{width:20%;white-space:nowrap}.meta .colon{width:2.5%;text-align:center}.meta .value{width:77.5%;font-weight:700;border-bottom:0.25mm solid #222;padding-left:1.5mm}" +
    ".items{width:100%;border-collapse:collapse;border:0.45mm solid #111;table-layout:fixed;font-size:7.1pt}" +
    ".items th,.items td{border:0.30mm solid #111;padding:0.7mm 1.2mm;vertical-align:middle}.items th{font-weight:700;text-align:center}" +
    ".items thead tr:first-child th{height:8.2mm}.items thead tr:last-child th{height:6.8mm}.items tbody tr{height:7.35mm}" +
    ".items .c{width:4.4%}.items .material{width:14.8%}.items .description{width:29.5%}.items .qty{width:12.75%}.items .unit{width:12.75%}.items .lambung{width:11%}.items .remarks{width:14.8%}" +
    ".center{text-align:center}.material,.description,.lambung,.remarks{overflow-wrap:anywhere}" +
    ".sign{width:100%;border-collapse:collapse;margin-top:5.8mm;table-layout:fixed}.sign td{width:50%;height:36mm;text-align:center;vertical-align:top;padding:0 20mm;font-size:7.5pt}" +
    ".sign-title{font-weight:700;margin-bottom:20.8mm}.sign-line{border-top:0.25mm solid #111;width:31mm;margin:0 auto 1mm}" +
    ".sign-name{font-weight:700;line-height:1.15;min-height:3.2mm}.sign-role{font-size:7pt;line-height:1.15;min-height:3.2mm}";
  const inner = '<div class="sheet">' +
    '<table class="head"><tr><td class="head-logo"><img src="' + PPA_LOGO + '"></td><td class="head-company">' +
    '<div class="company-name">PT PUTRA PERKASA ABADI</div><div class="company-business">COAL MINING CONTRACTOR &amp; HEAVY EQUIPMENT RENTAL</div>' +
    '<div class="company-address">Site Office: Ds. Karang Indah Blok F. Kec. Angsana, Kab. Tanah Bumbu, Kal.Sel</div>' +
    '<div class="company-contact">Telp. +62-5114774939; +62-5117471944 Fax : +62-5114781056 http : www.ppacoal.com</div></td></tr>' +
    '<tr><td colspan="2" class="doc-title">MATERIAL REQUEST</td></tr></table>' +
    '<table class="meta-wrap"><tr><td><table class="meta">' +
    `<tr><td class="label">Date</td><td class="colon">:</td><td class="value">${esc(dateId)}</td></tr>` +
    `<tr><td class="label">Shift</td><td class="colon">:</td><td class="value">${esc(p.shift || "-")}</td></tr>` +
    `<tr><td class="label">Transfer To</td><td class="colon">:</td><td class="value">${esc(transferTo)}</td></tr>` +
    '</table></td><td><table class="meta">' +
    `<tr><td class="label">Unit transfer</td><td class="colon">:</td><td class="value">${esc(unitTransfer)}</td></tr>` +
    `<tr><td class="label">Time</td><td class="colon">:</td><td class="value">${esc(witaTime(p.createdAt))}</td></tr>` +
    `<tr><td class="label">No MR</td><td class="colon">:</td><td class="value">${esc(noMr)}</td></tr>` +
    '</table></td></tr></table>' +
    '<table class="items"><thead><tr><th rowspan="2" class="c">No</th><th rowspan="2" class="material">Material</th><th rowspan="2" class="description">Description</th>' +
    '<th colspan="2">Qty</th><th rowspan="2" class="lambung">No Lambung</th><th rowspan="2" class="remarks">Remarks</th></tr>' +
    '<tr><th class="qty">Out</th><th class="unit">Satuan</th></tr></thead><tbody>' + rows + '</tbody></table>' +
    '<table class="sign"><tr>' +
    `<td><div class="sign-title">Diminta Oleh</div><div class="sign-line"></div><div class="sign-name">${esc(clean(p.penerima) || clean(p.username) || "-")}</div><div class="sign-role"></div></td>` +
    '<td><div class="sign-title">Dikeluarkan Oleh</div><div class="sign-line"></div><div class="sign-name">Team Logistik</div><div class="sign-role">Team Logistik</div></td>' +
    '</tr></table></div>';
  return printShell(`Material Request ${p.trxNo}`, inner, css);
}

// ------------------------------------------------------------------ BERITA ACARA PENERIMAAN (Data IN)
export interface BaData {
  trxNo: string; date: string; receivingTime?: string | null; createdAt?: string | null; vendor?: string | null; transporter?: string | null; driver?: string | null;
  vehicleNo?: string | null; fillupNo?: string | null; doNumber?: string | null; penerima?: string | null; security?: string | null; groupLeader?: string | null;
  remarks?: string | null; shift?: string | null; sumber?: string | null; tujuan?: string | null;
  lines: { pat: string; description: string; qty: number; satuan?: string | null; noLambung?: string | null }[];
}
export function buildBaHtml(p: BaData) {
  const items = p.lines.filter((l) => num(l.qty) > 0).map((l) => ({ code: clean(l.pat).toUpperCase(), itemName: clean(l.description).toUpperCase() || "MATERIAL", qty: num(l.qty),
    unit: clean(l.satuan).toUpperCase() || "UNIT", note: clean(l.noLambung) ? `NO LAMBUNG: ${clean(l.noLambung).toUpperCase()}` : "" }));
  const total = items.reduce((a, i) => a + i.qty, 0);
  const units = [...new Set(items.map((i) => i.unit))];
  const receivedText = items.length === 1 ? `${qtyText(total)} ${units[0] || "UNIT"}` : items.length > 1 && units.length === 1 ? `${qtyText(total)} ${units[0]} / ${items.length} JENIS BARANG`
    : items.length > 1 ? `${items.length} JENIS BARANG` : "BARANG / MATERIAL";
  const notes = [clean(p.remarks), clean(p.shift) ? `SHIFT: ${clean(p.shift).toUpperCase()}` : "", clean(p.sumber) ? `SUMBER: ${clean(p.sumber).toUpperCase()}` : "",
    clean(p.tujuan) ? `TUJUAN: ${clean(p.tujuan).toUpperCase()}` : ""].filter(Boolean).join(" | ");
  const [y, m, d] = p.date.slice(0, 10).split("-").map(Number);
  const day = DAYS_ID[new Date(y, m - 1, d).getDay()] ?? "";
  const dateText = `${String(d).padStart(2, "0")} / ${String(m).padStart(2, "0")} / ${y}`;
  const time = clean(p.receivingTime) || witaTime(p.createdAt);
  let itemRows = "";
  for (let x = 0; x < Math.max(5, items.length); x++) {
    const it = items[x];
    let t = ""; let qu = "";
    if (it) { t = it.itemName; if (it.code) t += ` - ${it.code}`; if (it.note) t += ` - ${it.note}`; qu = `${qtyText(it.qty)} ${it.unit}`; }
    itemRows += `<tr><td class="no">${x + 1}</td><td>${esc(t)}</td><td class="qty">${esc(qu)}</td></tr>`;
  }
  const driver = clean(p.driver) || "-";
  const css = "@page{size:A4 landscape;margin:7mm}" +
    "*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}html,body{margin:0;padding:0;color:#111;font-family:Arial,Helvetica,sans-serif}" +
    "body{font-size:10px}.sheet{width:100%;max-width:283mm;border:1.7px solid #111;min-height:190mm;overflow:hidden}" +
    ".header{height:30mm;border-bottom:1.4px solid #111;position:relative;display:grid;grid-template-columns:86mm 1fr 43mm;align-items:stretch}" +
    ".company{display:grid;grid-template-columns:19mm 1fr;gap:2mm;padding:2.3mm 2.5mm}" +
    ".logo{width:17mm;height:16mm;object-fit:contain;align-self:start}" +
    ".company-text{font-size:7.2px;font-weight:700;line-height:1.22}.company-text b{font-size:8.5px}" +
    ".title{display:flex;align-items:center;justify-content:center;font-size:17px;font-weight:800;letter-spacing:.2px}" +
    ".form-code{text-align:right;padding:2.6mm 3mm 0 0;font-size:8px;font-weight:700}" +
    ".statement{padding:2.2mm 2.5mm 1.3mm;border-bottom:1.2px solid #111;font-size:9.4px;line-height:1.55}" +
    ".fill{display:inline-block;min-width:35mm;border-bottom:1px dotted #111;padding:0 2mm;font-weight:700;font-size:10.2px}.fill.short{min-width:21mm}.fill.medium{min-width:43mm}" +
    ".detail{display:grid;grid-template-columns:1fr 1fr;gap:8mm;padding:1.2mm 3mm 2mm;border-bottom:1.3px solid #111;min-height:39mm}" +
    ".detail h3{margin:1.2mm 0 .7mm;font-size:10px}.line{display:grid;grid-template-columns:31mm 4mm 1fr;line-height:1.5;font-size:9.4px}" +
    ".line .value{font-size:11px;font-weight:700;border-bottom:1px dotted #555;min-height:4mm;padding-left:1mm}.indent{padding-left:5mm}.docs{padding-left:4mm}" +
    ".items{width:100%;border-collapse:collapse;table-layout:fixed}.items th,.items td{border-right:1px solid #111;border-bottom:1px solid #111;padding:1.3mm 2mm}" +
    ".items th:last-child,.items td:last-child{border-right:0}.items th{height:7mm;text-align:center;font-size:10px;font-weight:700}" +
    ".items td{height:7.2mm;font-size:10.5px}.items .no{width:9%;text-align:center}.items .qty{width:36%;text-align:center;font-weight:700}" +
    ".signatures{display:grid;grid-template-columns:repeat(4,1fr);height:42mm;border-bottom:1px solid #111}" +
    ".sig{text-align:center;padding:2.2mm 1.5mm 1mm;font-size:9px;font-weight:700;position:relative}" +
    ".sig-space{height:23mm}.sig-line{margin:0 auto 1mm;width:45mm;border-bottom:1px solid #111}.sig-name{min-height:4mm;font-size:9px}.sig-role{font-weight:400;font-size:8.6px}" +
    ".remarks{height:22mm;padding:2mm 2.5mm;font-size:9px;display:grid;grid-template-columns:21mm 1fr;gap:1mm}" +
    ".remarks-label{font-weight:700}.remarks-lines{line-height:6mm;border-bottom:1px dotted #777;overflow:hidden}";
  const inner = '<div class="sheet"><div class="header">' +
    '<div class="company"><img class="logo" src="' + PPA_LOGO + '"><div class="company-text"><b>PT. PUTRA PERKASA ABADI</b><br>DESA KARANG INDAH RT 9, RW 2<br>KECAMATAN ANGSANA,<br>KAB. TANAH BUMBU,<br>KALIMANTAN SELATAN 72275</div></div>' +
    '<div class="title">BERITA ACARA PENERIMAAN</div><div class="form-code">PPA-BIB-F-FLO-27</div></div>' +
    `<div class="statement">Dengan ini menyatakan bahwa pada hari ini <span class="fill short">${esc(day)}</span> Tanggal <span class="fill medium">${esc(dateText)}</span> / Jam <span class="fill short">${esc(time)}</span><br>` +
    `Telah menerima <span class="fill medium">${esc(receivedText)}</span> Dengan keterangan sebagai berikut :</div>` +
    `<div class="detail"><div><h3>1. SUPPLIER / VENDOR</h3><div class="line indent"><span></span><span>:</span><span class="value">${esc(clean(p.vendor).toUpperCase() || "-")}</span></div>` +
    '<h3>2. TRANSPORTIR</h3>' +
    `<div class="line indent"><span>- &nbsp;Nama Transportir</span><span>:</span><span class="value">${esc(clean(p.transporter || p.vendor).toUpperCase() || "-")}</span></div>` +
    `<div class="line indent"><span>- &nbsp;Driver</span><span>:</span><span class="value">${esc(driver)}</span></div>` +
    `<div class="line indent"><span>- &nbsp;No. Polisi</span><span>:</span><span class="value">${esc(clean(p.vehicleNo) || "-")}</span></div></div>` +
    '<div class="docs"><h3>3. DOKUMEN</h3>' +
    `<div class="line"><span>- &nbsp;Nomor PO</span><span>:</span><span class="value">${esc(clean(p.fillupNo) || "-")}</span></div>` +
    `<div class="line"><span>- &nbsp;Nomor Surat Jalan</span><span>:</span><span class="value">${esc(clean(p.doNumber) || "-")}</span></div></div></div>` +
    '<table class="items"><thead><tr><th class="no">No</th><th>JENIS BARANG</th><th class="qty">JUMLAH DITERIMA</th></tr></thead><tbody>' + itemRows + '</tbody></table>' +
    '<div class="signatures">' +
    `<div class="sig"><div>Diserahkan Oleh,</div><div class="sig-space"></div><div class="sig-line"></div><div class="sig-name">${esc(driver === "-" ? "" : driver)}</div><div class="sig-role">Driver Supplier</div></div>` +
    `<div class="sig"><div>Diterima Oleh,</div><div class="sig-space"></div><div class="sig-line"></div><div class="sig-name">${esc(clean(p.penerima).toUpperCase())}</div><div class="sig-role">Crew Oil Storage</div></div>` +
    `<div class="sig"><div>Diperiksa Oleh,</div><div class="sig-space"></div><div class="sig-line"></div><div class="sig-name">${esc(p.security)}</div><div class="sig-role">Security</div></div>` +
    `<div class="sig"><div>Diketahui Oleh,</div><div class="sig-space"></div><div class="sig-line"></div><div class="sig-name">${esc(p.groupLeader)}</div><div class="sig-role">Group Leader</div></div>` +
    `</div><div class="remarks"><div class="remarks-label">Remarks</div><div><div class="remarks-lines">${esc(notes).replace(/\n/g, "<br>")}</div><div class="remarks-lines"></div></div></div></div>`;
  return printShell(`Berita Acara Penerimaan ${p.trxNo}`, inner, css);
}

// ------------------------------------------------------------------ DELIVERY NOTE IBC
export interface DnItem { modelUnit?: string; code?: string; itemName?: string; qty?: number | string; unit?: string; note?: string }
export interface DnData {
  ibcNo: string; noSj?: string | null; date: string; tujuan?: string | null; vendor?: string | null; driver?: string | null; vehicleNo?: string | null; pic?: string | null;
  receivedDate?: string | null; receivedBy?: string | null; notes?: string | null; items: DnItem[];
}
export function buildDnHtml(r: DnData) {
  const dnDate = (v?: string | null) => { if (!v) return ""; const p = v.slice(0, 10).split("-"); return p.length === 3 ? `${p[2]}-${MONTHS_EN[Number(p[1]) - 1]}-${p[0].slice(-2)}` : v; };
  const items = r.items.map((i) => ({ modelUnit: clean(i.modelUnit).toUpperCase() || "TRUCK LONGBED", code: clean(i.code).toUpperCase(), itemName: clean(i.itemName).toUpperCase() || "IBC KOSONG BEKAS",
    qty: Math.max(0, num(i.qty)), unit: clean(i.unit).toUpperCase() || "PC", note: clean(i.note).toUpperCase() }));
  const notes = clean(r.notes) || "KONDISI DOOR TO DOOR SERVICE\nPENGANGKUT MENERIMA BARANG KIRIMAN";
  const noteLines = notes.split(/\r?\n/).filter((s) => clean(s));
  const notesHtml = noteLines.map((n, i) => `<div class="note-line">${i === 0 ? "CATATAN : - " : '<span class="note-indent">- </span>'}${esc(n)}</div>`).join("");
  const perPage = 16; const pages = Math.max(1, Math.ceil(items.length / perPage));
  let html = "";
  for (let pg = 0; pg < pages; pg++) {
    const start = pg * perPage; const pi = items.slice(start, start + perPage); let pageQty = 0; let rows = "";
    for (let x = 0; x < perPage; x++) {
      const it = pi[x]; if (it) pageQty += it.qty;
      rows += `<tr><td class="no">${it ? start + x + 1 : "&nbsp;"}</td><td class="model">${esc(it?.modelUnit)}</td><td class="code">${esc(it ? it.code || "0" : "")}</td>` +
        `<td class="item">${esc(it?.itemName)}</td><td class="qty">${it ? esc(qtyText(it.qty)) : "&nbsp;"}</td><td class="bun">${esc(it?.unit)}</td><td class="note">${esc(it?.note)}</td></tr>`;
    }
    html += '<div class="sheet"><table class="top"><tr><td class="company-cell"><div class="company-wrap"><img class="logo" src="' + PPA_LOGO_DN + '"><div class="company-text">' +
      '<div class="company-name">PT. PUTRA PERKASA ABADI</div><div class="company-tagline">FULL SERVICE COAL MINING CONTRACTOR</div>' +
      '<div class="company-address">Site Office : Ds. Karang Indah Blok F, Kec.<br>Angsana, Kab. Tanah Bumbu, Kalimantan Selatan<br>Telp. :62-5114774939 ; 62-5117471944 Fax : 61-5114781056<br>http : www.ppacoal.com</div>' +
      `</div></div><div class="doc-title">DELIVERY NOTE</div></td><td class="recipient-cell"><div class="kepada">KEPADA</div><div class="recipient">${esc(clean(r.tujuan || r.vendor) || "-")}</div></td></tr></table>` +
      '<table class="meta"><tr>' +
      `<td class="dn"><div class="meta-label">NO. DN</div><div class="meta-value">${esc(clean(r.noSj || r.ibcNo) || "-")}</div></td>` +
      `<td class="date"><div class="meta-label">TANGGAL</div><div class="meta-value red">${esc(dnDate(r.date))}</div></td>` +
      `<td class="exp"><div class="meta-label">EXPEDISI</div><div class="meta-value center">${esc(clean(r.driver) || "-")}</div></td>` +
      `<td class="vehicle" rowspan="2"><div class="meta-label">NAMA,PLAT NO &amp; HP</div><div class="meta-value vehicle-value">${esc(clean(r.vehicleNo) || "-").replace(/\s*\/\s*/g, "<br>")}</div></td>` +
      `<td class="created" rowspan="2"><div class="meta-label">DIBUAT OLEH</div><div class="meta-value created-value">${esc(clean(r.pic) || "-")}</div></td></tr><tr>` +
      '<td class="etd center"><div class="meta-label center-label">ETD</div><div class="meta-value">&nbsp;</div></td>' +
      `<td class="actual center"><div class="meta-label center-label">ACTUAL RECEIVED</div><div class="meta-value">${esc(dnDate(r.receivedDate))}</div></td>` +
      '<td class="penalty"><div class="penalty-wrap"><span class="penalty-title">PINALTY</span><span class="penalty-options"><span class="penalty-option"><span class="check"></span><span>YA</span></span><span class="penalty-option"><span class="check"></span><span>TIDAK</span></span></span></div></td>' +
      '</tr></table><table class="items"><thead><tr><th class="no">NO</th><th class="model">MODEL UNIT</th><th class="code">KODE BARANG</th><th class="item">NAMA BARANG</th><th class="qty">QTY</th><th class="bun">BUN</th><th class="note">CATATAN</th></tr></thead>' +
      `<tbody>${rows}<tr class="fill-row"><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr></tbody>` +
      `<tfoot><tr><td colspan="4" class="total-label">TOTAL</td><td class="total-qty">${esc(qtyText(pageQty))}</td><td></td><td></td></tr></tfoot></table>` +
      `<div class="notes">${notesHtml}</div><table class="signatures"><tr>` +
      '<td><div class="sig-title">Tanda Tangan Expedisi</div><div class="sig-space"></div><div class="sig-line"></div></td>' +
      `<td><div class="sig-title">Diterima Oleh<br>Cap &amp; Nama Jelas</div><div class="sig-space small-space"></div><div class="sig-name">${esc(r.receivedBy)}</div><div class="sig-line"></div></td>` +
      '<td><div class="sig-title">Diketahui</div><div class="sig-space"></div><div class="sig-name"></div><div class="sig-role">( Security )</div><div class="sig-line"></div></td>' +
      `<td><div class="sig-title">Disetujui</div><div class="sig-space"></div><div class="sig-name">${esc(r.pic)}</div><div class="sig-role">( Group Leader SCM-FUEL )</div><div class="sig-line"></div></td>` +
      '</tr></table></div>';
  }
  const css = "@page{size:A4 portrait;margin:0}" +
    "*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}html,body{margin:0;padding:0;background:#fff;color:#000;font-family:Arial,Helvetica,sans-serif}" +
    "body{font-size:8pt}.sheet{width:210mm;height:297mm;border:0.6mm solid #0000d4;overflow:hidden;page-break-after:always;background:#fff}.sheet:last-child{page-break-after:auto}" +
    ".top{width:100%;height:31mm;border-collapse:collapse;table-layout:fixed}.top td{border-right:0.35mm solid #111;border-bottom:0.35mm solid #111;vertical-align:top}.top td:last-child{border-right:0}" +
    ".company-cell{width:50%;padding:1.6mm 3mm 1mm}.company-wrap{display:flex;align-items:flex-start;gap:2.2mm}.logo{width:14mm;height:10.5mm;object-fit:contain;margin-top:0.2mm}" +
    ".company-text{line-height:1.12}.company-name{font-size:10.8pt;font-weight:800;letter-spacing:.08mm}.company-tagline{font-size:5.4pt;font-weight:800;color:#e32631;margin:.2mm 0 .7mm}" +
    ".company-address{font-size:5.6pt;line-height:1.18}.doc-title{text-align:center;font-size:9.5pt;font-weight:900;letter-spacing:.1mm;margin-top:1.2mm}" +
    ".recipient-cell{width:50%;padding:3mm 4mm 0}.kepada{font-size:7.2pt;font-weight:800}.recipient{text-align:center;font-size:10.8pt;font-weight:900;margin-top:6mm}" +
    ".meta{width:100%;height:22mm;border-collapse:collapse;table-layout:fixed}.meta td{border-right:0.35mm solid #111;border-bottom:0.35mm solid #111;vertical-align:top;padding:.8mm 1.2mm}.meta td:last-child{border-right:0}" +
    ".meta .dn{width:18.5%}.meta .date{width:9%}.meta .exp{width:22.5%}.meta .vehicle{width:33%}.meta .created{width:17%}" +
    ".meta-label{font-size:7.3pt;font-weight:900;line-height:1.05}.meta-value{font-size:9.8pt;font-weight:900;line-height:1.2;margin-top:1.1mm}.meta-value.red{color:#f0192f}.center{text-align:center}" +
    ".vehicle-value{font-size:9.2pt;line-height:1.55;margin-top:1.1mm}.created-value{font-size:9.2pt;line-height:1.3;margin-top:1.1mm}.center-label{text-align:center}" +
    ".penalty-wrap{display:flex;align-items:center;justify-content:flex-start;gap:4mm;height:100%;padding:.3mm 0}.penalty-title{font-size:8.5pt;font-weight:900}" +
    ".penalty-options{display:flex;flex-direction:column;gap:1.2mm}.penalty-option{display:flex;align-items:center;gap:2mm;font-size:7.4pt}.check{width:6mm;height:4mm;border:.35mm solid #111;display:inline-block}" +
    ".items{width:100%;border-collapse:collapse;table-layout:fixed}.items th{height:7.4mm;background:#5b9bd5;border-right:.35mm solid #111;border-bottom:.35mm solid #111;font-size:7.3pt;font-weight:900;text-align:center;padding:.6mm .8mm}" +
    ".items th:last-child{border-right:0}.items td{height:5.0mm;border-right:.35mm solid #111;font-size:7pt;font-weight:700;padding:.45mm .8mm;vertical-align:top;line-height:1.1}.items td:last-child{border-right:0}" +
    ".items .no{width:3.8%;text-align:center}.items .model{width:17%}.items .code{width:15.2%;text-align:center}.items .item{width:28.8%}.items .qty{width:3.5%;text-align:center}.items .bun{width:5%;text-align:center}.items .note{width:26.7%}" +
    ".items .fill-row td{height:62mm}.items tfoot td{height:5.7mm;background:#5b9bd5;border-top:.35mm solid #111;border-right:.35mm solid #111;font-size:7.2pt;font-weight:900;padding:.7mm}" +
    ".items tfoot td:last-child{border-right:0}.total-label{text-align:center}.total-qty{text-align:center}" +
    ".notes{height:28mm;padding:3mm 1.4mm 0;font-size:7.4pt;font-weight:800;line-height:1.65}.note-indent{display:inline-block;width:14mm}" +
    ".signatures{width:100%;height:53mm;border-collapse:collapse;table-layout:fixed}.signatures td{width:25%;text-align:center;vertical-align:top;padding:2mm 1.5mm 0;font-size:7.2pt}" +
    ".sig-title{font-weight:700;min-height:9mm;line-height:1.25}.sig-space{height:25mm}.sig-space.small-space{height:19mm}" +
    ".sig-name{min-height:4.5mm;font-size:7.3pt;font-weight:800}.sig-role{min-height:4mm;font-size:7pt}.sig-line{width:31mm;border-bottom:.28mm solid #111;margin:0 auto}";
  return printShell(`Delivery Note ${clean(r.noSj || r.ibcNo)}`, html, css);
}

// ------------------------------------------------------------------ MONITORING IBC
export function buildIbcMonitoringHtml(rows: { trx_date: string; ibc_no: string; transaction_type: string; vendor_name: string | null; tujuan: string | null; qty_ibc: number; codes: string; condition: string | null; status: string; pic: string | null; no_sj: string | null }[],
  summary: { total: number; qty: number; pending: number; done: number; returned: number }, filterText: string) {
  const body = rows.length ? rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.trx_date)}</td><td>${esc(r.ibc_no)}</td><td>${esc(r.transaction_type)}</td><td>${esc(r.vendor_name || "-")}</td>` +
    `<td>${esc(r.tujuan || "-")}</td><td class="num">${esc(r.qty_ibc)}</td><td>${esc(r.codes || "-")}</td><td>${esc(r.condition || "-")}</td><td>${esc(r.status)}</td><td>${esc(r.pic || "-")}</td><td>${esc(r.no_sj || "-")}</td></tr>`).join("")
    : '<tr><td colspan="12" style="text-align:center">Tidak ada data sesuai filter.</td></tr>';
  const css = "@page{size:A4 landscape;margin:8mm}" +
    "body{font-family:Arial,sans-serif;color:#111827;font-size:8px;margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}.sheet{padding:6mm}" +
    ".report-head{display:flex;align-items:center;gap:9px;margin-bottom:5px}.report-logo{width:14mm;height:auto;object-fit:contain}h1{font-size:16px;margin:0 0 3px}.meta{font-size:8px;color:#475569;margin-bottom:8px}" +
    ".sum{width:100%;border-collapse:separate;border-spacing:5px;margin-bottom:8px}.sum td{border:1px solid #cbd5e1;border-top:3px solid #f59e0b;border-radius:5px;padding:7px}.sum b{font-size:14px;display:block;margin-top:2px}" +
    ".tbl{width:100%;border-collapse:collapse}.tbl th,.tbl td{border:1px solid #94a3b8;padding:4px;vertical-align:top}.tbl th{background:#e2e8f0;text-align:left}.num{text-align:right}.foot{font-size:7px;color:#64748b;margin-top:7px}";
  const now = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Makassar", dateStyle: "medium", timeStyle: "short" }).format(new Date());
  const inner = '<div class="sheet"><div class="report-head"><img class="report-logo" src="' + PPA_LOGO + `"><div><h1>MONITORING IBC KELUAR - OILTRACK WH05</h1><div class="meta">${esc(filterText || "Semua data")}</div></div></div>` +
    `<table class="sum"><tr><td>Total Record<b>${summary.total}</b></td><td>Total IBC Keluar<b>${summary.qty}</b></td><td>Belum Selesai<b>${summary.pending}</b></td><td>Selesai / Diterima<b>${summary.done}</b></td><td>Pengembalian Vendor<b>${summary.returned}</b></td></tr></table>` +
    '<table class="tbl"><thead><tr><th>No</th><th>Tanggal</th><th>ID</th><th>Pergerakan</th><th>Vendor</th><th>Tujuan</th><th>Qty</th><th>No IBC</th><th>Kondisi</th><th>Status</th><th>PIC</th><th>No SJ</th></tr></thead><tbody>' +
    body + `</tbody></table><div class="foot">Dicetak pada ${esc(now)} WITA</div></div>`;
  return printShell("Monitoring IBC", inner, css);
}

// ------------------------------------------------------------------ FORM TRANSFER OLI & COOLANT KE LT (PPA-BIB-F-SCM-29)
export interface TfData {
  trxNo: string; date: string; unit?: string | null; oilman?: string | null; jam?: string | null; createdAt?: string | null;
  lines: { pat: string; description: string; qty: number; satuan?: string | null; soundingAwal?: number | null; soundingAkhir?: number | null; flowmeterAwal?: number | null; flowmeterAkhir?: number | null }[];
}
export function buildTfHtml(p: TfData) {
  const n = (v: number | null | undefined) => (v == null ? "" : esc(qtyText(v)));
  const [y, m, d] = p.date.slice(0, 10).split("-");
  const perPage = 7; const pages = Math.max(1, Math.ceil(p.lines.length / perPage));
  let html = "";
  for (let pg = 0; pg < pages; pg++) {
    let rows = "";
    for (let i = 0; i < perPage; i++) {
      const idx = pg * perPage + i; const l = p.lines[idx];
      rows += `<tr><td class="c">${idx + 1}</td><td>${esc(l?.pat)}</td><td>${esc(l?.description)}</td><td class="r">${n(l?.soundingAwal)}</td><td class="r">${n(l?.soundingAkhir)}</td>` +
        `<td class="r">${n(l?.flowmeterAwal)}</td><td class="r">${n(l?.flowmeterAkhir)}</td><td class="r b">${l ? `${esc(qtyText(l.qty))} ${esc(l.satuan ?? "")}` : ""}</td></tr>`;
    }
    html += '<div class="sheet"><div class="title">FORM TRANSFER OLI &amp; COOLANT &nbsp;KE LT</div>' +
      '<div class="head"><div class="co"><img src="' + PPA_LOGO + '"><div>PT. PUTRA PERKASA ABADI<br>DESA KARANG INDAH RT 9, RW 2<br>KECAMATAN ANGSANA, KAB TANAH BUMBU,<br>KALIMANTAN SELATAN<br>722275</div></div>' +
      `<table class="meta"><tr><td>NO UNIT</td><td>:</td><td class="v">${esc(p.unit)}</td></tr><tr><td>NAMA OIL MAN</td><td>:</td><td class="v">${esc(p.oilman)}</td></tr>` +
      `<tr><td>TANGGAL</td><td>:</td><td class="v">${esc(`${d}-${m}-${y}`)}</td></tr><tr><td>JAM</td><td>:</td><td class="v">${esc(clean(p.jam) || witaTime(p.createdAt))}</td></tr></table></div>` +
      '<table class="items"><thead><tr><th class="c" style="width:4%">NO</th><th style="width:12%">PART NUMBER</th><th style="width:28%">MATERIAL DESCRIPTION</th><th style="width:8%">SOUNDING<br>AWAL</th>' +
      '<th style="width:8%">SOUNDING<br>AKHIR</th><th style="width:14%">FLOWMETER AWAL</th><th style="width:14%">FLOWMETER AKHIR</th><th style="width:12%">QTY TRANSFER</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="sign"><div><div>Dikeluarkan Oleh</div><div class="sp"></div><div class="ln"></div><div>Crew Oil Storage</div></div>' +
      `<div><div>Diketahui Oleh</div><div class="sp"></div><div class="ln"></div><div>GL Logistik</div></div>` +
      `<div><div>Diterima Oleh</div><div class="sp"></div><div class="nm">${esc(p.oilman)}</div><div class="ln"></div><div>Oil man / Driver LT</div></div></div>` +
      `<div class="foot"><span>${esc(p.trxNo)}</span><span>PPA-BIB-F-SCM-29</span></div></div>`;
  }
  const css = "@page{size:A4 landscape;margin:8mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}" +
    "html,body{margin:0;padding:0;color:#000;font-family:'Times New Roman',Times,serif}.sheet{width:281mm;min-height:190mm;padding:2mm 3mm;page-break-after:always;background:#fff}.sheet:last-child{page-break-after:auto}" +
    ".title{text-align:center;font-size:15pt;font-weight:700;margin:1mm 0 3mm}.head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:.6mm solid #000;padding-bottom:3mm}" +
    ".co{display:flex;gap:6mm;font-size:8.5pt;line-height:1.2}.co img{width:20mm;height:auto}.meta{border-collapse:collapse;font-size:8.5pt;font-weight:700;margin-right:10mm}" +
    ".meta td{padding:1.4mm 1mm;vertical-align:bottom}.meta td:first-child{width:36mm}.meta .v{width:62mm;border-bottom:.3mm solid #000;font-weight:400}" +
    ".items{width:100%;border-collapse:collapse;margin-top:3mm;font-size:8.5pt}.items th,.items td{border:.3mm solid #000;padding:1mm 1.5mm}.items th{font-size:7.5pt;font-weight:700;height:9mm}" +
    ".items td{height:10.5mm}.c{text-align:center}.r{text-align:right}.b{font-weight:700}" +
    ".sign{display:grid;grid-template-columns:repeat(3,1fr);text-align:center;font-family:Calibri,Arial,sans-serif;font-size:9.5pt;border-top:.6mm solid #000;margin-top:4mm;padding-top:6mm}" +
    ".sp{height:16mm}.nm{font-weight:700;min-height:4mm}.ln{width:45mm;border-top:.3mm solid #000;margin:0 auto 1mm}.foot{display:flex;justify-content:space-between;font-size:7.5pt;margin-top:4mm}";
  return printShell(`Form Transfer ke LT ${p.trxNo}`, html, css);
}

// ------------------------------------------------------------------ STOCK OPNAME
export interface OpnameSheetRow { pat: string; description: string; vendor: string; kemasan: string; satuan: string; system?: number | null }

const OPNAME_CSS = "@page{size:A4 landscape;margin:8mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}" +
  "html,body{margin:0;padding:0;color:#000;font-family:Calibri,Arial,sans-serif}.sheet{width:281mm;height:192mm;overflow:hidden;padding:2mm 3mm;page-break-after:always;background:#fff;display:flex;flex-direction:column}.sheet:last-child{page-break-after:auto}" +
  ".title{text-align:center;font-size:15pt;font-weight:700;margin:1mm 0 .5mm;letter-spacing:.3pt}.sub{text-align:center;font-size:9pt;margin-bottom:3mm}" +
  ".head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:.6mm solid #000;padding-bottom:2.5mm}" +
  ".co{display:flex;gap:5mm;font-size:8pt;line-height:1.2}.co img{width:18mm;height:auto}.meta{border-collapse:collapse;font-size:8.5pt;font-weight:700}" +
  ".meta td{padding:1.1mm 1mm;vertical-align:bottom}.meta td:first-child{width:30mm}.meta .v{width:62mm;border-bottom:.3mm solid #000;font-weight:400}" +
  ".items{width:100%;border-collapse:collapse;margin-top:3mm;font-size:8.3pt}.items th,.items td{border:.3mm solid #000;padding:.8mm 1.3mm}.items th{font-size:7.3pt;font-weight:700;background:#e9e7e1}" +
  ".items td{height:7.2mm}.c{text-align:center}.r{text-align:right}.b{font-weight:700}.mono{font-family:Consolas,'Courier New',monospace;font-size:8pt}.neg{color:#b00}.pos{color:#060}" +
  ".grow{flex:1}.sign{display:grid;grid-template-columns:repeat(3,1fr);text-align:center;font-size:9pt;margin-top:4mm;padding-top:3mm}" +
  ".sp{height:12mm}.nm{font-weight:700;min-height:4mm}.ln{width:48mm;border-top:.3mm solid #000;margin:0 auto 1mm}.foot{display:flex;justify-content:space-between;font-size:7.3pt;margin-top:3mm;color:#333}" +
  ".note{font-size:7.8pt;margin-top:2mm}.sum{display:flex;gap:8mm;font-size:8.5pt;margin-top:2mm;font-weight:700}";

function opnameHead(title: string, meta: [string, string][]) {
  const rows = meta.map(([k, v]) => `<tr><td>${esc(k)}</td><td>:</td><td class="v">${esc(v)}</td></tr>`).join("");
  return `<div class="title">${esc(title)}</div>` +
    '<div class="head"><div class="co"><img src="' + PPA_LOGO + '"><div><b>PT. PUTRA PERKASA ABADI</b><br>Jobsite Borneo Indobara (BIB)<br>Dept. SCM · Warehouse WH05<br>Oil &amp; Grease Storage</div></div>' +
    `<table class="meta">${rows}</table></div>`;
}

function opnameSign(names?: { counter?: string | null }) {
  return '<div class="sign"><div><div>Dihitung Oleh</div><div class="sp"></div><div class="nm">' + esc(names?.counter) + '</div><div class="ln"></div><div>Crew Oil Storage</div></div>' +
    '<div><div>Diperiksa Oleh</div><div class="sp"></div><div class="nm"></div><div class="ln"></div><div>GL Logistik</div></div>' +
    '<div><div>Diketahui Oleh</div><div class="sp"></div><div class="nm"></div><div class="ln"></div><div>SPV / SH SCM</div></div></div>';
}

/** Blank count sheet: crew writes the physical count by hand during stock taking. */
export function buildOpnameSheetHtml(p: { rows: OpnameSheetRow[]; showSystem: boolean; scope: string; date?: string | null; shift?: string | null; printedAt?: string | null }) {
  const perPage = 13; const pages = Math.max(1, Math.ceil(p.rows.length / perPage));
  const stamp = witaStamp(p.printedAt);
  const dateText = p.date ? p.date.split("-").reverse().join("-") : "";
  let html = "";
  for (let pg = 0; pg < pages; pg++) {
    let body = "";
    for (let i = 0; i < perPage; i++) {
      const idx = pg * perPage + i; const r = p.rows[idx];
      body += `<tr><td class="c">${r ? idx + 1 : ""}</td><td class="mono">${esc(r?.pat)}</td><td>${esc(r?.description)}</td><td class="c">${esc(r?.vendor)}</td><td class="c">${esc(r?.kemasan)}</td><td class="c">${esc(r?.satuan)}</td>` +
        (p.showSystem ? `<td class="r b">${r && r.system != null ? esc(qtyText(r.system)) : ""}</td>` : "") + "<td></td><td></td><td></td><td></td></tr>";
    }
    html += '<div class="sheet">' + opnameHead("LEMBAR STOCK OPNAME / STOCK TAKING", [["LOKASI", "WH05 · Oil Storage"], ["TANGGAL", dateText], ["SHIFT", p.shift ?? ""], ["LINGKUP", p.scope]]) +
      '<table class="items"><thead><tr><th class="c" style="width:3.5%">NO</th><th style="width:11%">PART NUMBER</th><th>MATERIAL DESCRIPTION</th><th style="width:6%">VENDOR</th><th style="width:8%">KEMASAN</th><th style="width:5.5%">SATUAN</th>' +
      (p.showSystem ? '<th style="width:8%">STOK SISTEM</th>' : "") +
      '<th style="width:7.5%">FISIK<br>(COLI/KMS)</th><th style="width:8%">FISIK<br>(QTY)</th><th style="width:7%">SELISIH</th><th style="width:13%">KETERANGAN</th></tr></thead><tbody>' + body + "</tbody></table>" +
      `<div class="note">Isi FISIK sesuai hasil hitung di lokasi. ${p.showSystem ? `Stok sistem per ${esc(stamp.replace(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2}).*/, "$3-$2-$1 $4:$5"))} WITA.` : "Stok sistem tidak ditampilkan (blind count)."} Selisih = fisik − sistem; tulis alasan di keterangan.</div>` +
      '<div class="grow"></div>' + opnameSign() +
      `<div class="foot"><span>OILTRACK · Stock Opname WH05 · dicetak ${esc(stamp)}</span><span>Hal ${pg + 1}/${pages}</span></div></div>`;
  }
  return printShell("Lembar Stock Opname WH05", html, OPNAME_CSS);
}

/** Result report (Berita Acara) of a submitted count, with variance per material. */
export function buildOpnameResultHtml(p: { opnameNo: string; countedAt: string; status: string; pic?: string | null; notes?: string | null;
  rows: (OpnameSheetRow & { physical: number; variance: number; reason?: string | null })[] }) {
  const perPage = 14; const pages = Math.max(1, Math.ceil(p.rows.length / perPage));
  const d = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Makassar", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(p.countedAt)).replace(/\//g, "-");
  const nVar = p.rows.filter((r) => r.variance !== 0).length;
  const statusText = p.status === "APPROVED" ? "SUDAH DIPOSTING KE STOK" : p.status === "REJECTED" ? "DITOLAK" : "MENUNGGU POSTING";
  let html = "";
  for (let pg = 0; pg < pages; pg++) {
    let body = "";
    for (let i = 0; i < perPage; i++) {
      const idx = pg * perPage + i; const r = p.rows[idx];
      const v = r ? r.variance : null;
      body += `<tr><td class="c">${r ? idx + 1 : ""}</td><td class="mono">${esc(r?.pat)}</td><td>${esc(r?.description)}</td><td class="c">${esc(r?.vendor)}</td><td class="c">${esc(r?.satuan)}</td>` +
        `<td class="r">${r ? esc(qtyText(r.system)) : ""}</td><td class="r b">${r ? esc(qtyText(r.physical)) : ""}</td>` +
        `<td class="r b ${v == null || v === 0 ? "" : v < 0 ? "neg" : "pos"}">${v == null ? "" : v === 0 ? "0" : (v > 0 ? "+" : "−") + esc(qtyText(Math.abs(v)))}</td><td>${esc(r?.reason)}</td></tr>`;
    }
    html += '<div class="sheet">' + opnameHead("BERITA ACARA STOCK OPNAME", [["NO OPNAME", p.opnameNo], ["LOKASI", "WH05 · Oil Storage"], ["TANGGAL", `${d} ${witaTime(p.countedAt)} WITA`], ["STATUS", statusText]]) +
      '<table class="items"><thead><tr><th class="c" style="width:3.5%">NO</th><th style="width:11%">PART NUMBER</th><th>MATERIAL DESCRIPTION</th><th style="width:6%">VENDOR</th><th style="width:6%">SATUAN</th>' +
      '<th style="width:9%">STOK SISTEM</th><th style="width:9%">FISIK</th><th style="width:8%">SELISIH</th><th style="width:16%">KETERANGAN</th></tr></thead><tbody>' + body + "</tbody></table>" +
      (pg === pages - 1 ? `<div class="sum"><span>Item dihitung: ${p.rows.length}</span><span>Item selisih: ${nVar}</span></div>` + (p.notes ? `<div class="note">Catatan: ${esc(p.notes)}</div>` : "") : "") +
      '<div class="grow"></div>' + opnameSign({ counter: p.pic }) +
      `<div class="foot"><span>OILTRACK · ${esc(p.opnameNo)}</span><span>Hal ${pg + 1}/${pages}</span></div></div>`;
  }
  return printShell(`Berita Acara Stock Opname ${p.opnameNo}`, html, OPNAME_CSS);
}
