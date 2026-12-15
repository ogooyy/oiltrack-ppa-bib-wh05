import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { actAs, balance, connect, key, rpc } from "./helpers";

// Clone Inventory OGDC: Data IN/OUT, pengajuan OUT, edit/hapus, vendor scope.
let c: Client;
const u: Record<string, string> = {};
let mat = ""; let wh = ""; let matPpn = "";

async function expectError(p: Promise<unknown>, code: string) {
  await expect(p).rejects.toThrow(new RegExp(code));
}

const IN_BASE = {
  type: "IN", date: "2026-12-01", shift: "Shift 1", vendor: "SEFAS", penerima: "Crew A", receivingTime: "08:30", transporter: "Ekspedisi X",
  driver: "Budi", vehicleNo: "DA 1234 XY", fillupNo: "FILLUP/TEST/I/2026", doNumber: "DO-001", security: "Sec A", groupLeader: "GL A",
};

beforeAll(async () => {
  c = await connect();
  await actAs(c, null);
  const mk = async (email: string, role: string, vendor?: string) => {
    const r = await c.query("insert into auth.users (email, raw_user_meta_data, raw_app_meta_data) values ($1, jsonb_build_object('full_name',$1::text), jsonb_build_object('oiltrack_invited', true)) returning id", [email]);
    await c.query("insert into public.user_roles (user_id, role_code) values ($1,$2)", [r.rows[0].id, role]);
    if (vendor) await c.query("update public.profiles set vendor_id = (select id from vendors where code=$2) where id=$1", [r.rows[0].id, vendor]);
    return r.rows[0].id as string;
  };
  u.admin = await mk("ogdc-admin@test.local", "ADMIN");
  u.oilman = await mk("ogdc-oilman@test.local", "OILMAN");
  u.general = await mk("ogdc-general@test.local", "GENERAL");
  u.vendorPpn = await mk("ogdc-ppn@test.local", "VENDOR", "PPN");
  wh = (await c.query("select location_id id from warehouses where code='WH05'")).rows[0].id;
  await actAs(c, u.admin);
  mat = (await rpc<{ id: string }>(c, "save_material", { patNumber: "T-OGDC-1", description: "TEST OLI IBC", vendor: "SEFAS", packageQty: 1000, uom: "IBC", satuan: "LITER", minStock: 1000 })).id;
  await actAs(c, u.admin);
  matPpn = (await rpc<{ id: string }>(c, "save_material", { patNumber: "T-OGDC-2", description: "TEST OLI PPN", vendor: "PPN", satuan: "LITER" })).id;
});
afterAll(async () => { await c.end(); });

describe("OGDC Data IN / OUT", () => {
  it("IN wajib field Berita Acara; posting menambah stok; No Lambung membagi qty", async () => {
    await actAs(c, u.oilman);
    await expectError(rpc(c, "submit_trx", { ...IN_BASE, security: "", lines: [{ materialId: mat, qty: 1000 }] }), "Security");
    await actAs(c, u.oilman);
    const r = await rpc<{ saved: number }>(c, "submit_trx", { ...IN_BASE, idempotencyKey: key(), lines: [{ materialId: mat, qty: 2000, noLambung: "KKJ1, KKJ2" }] });
    expect(r.saved).toBe(2);
    expect(await balance(c, wh, mat)).toBe(2000);
    await actAs(c, null);
    const d = await c.query("select qty::float, stock_before::float, stock_after::float from trx_details where material_id=$1 order by line_no", [mat]);
    expect(d.rows).toEqual([{ qty: 1000, stock_before: 0, stock_after: 1000 }, { qty: 1000, stock_before: 1000, stock_after: 2000 }]);
  });

  it("OUT ditolak bila stok kurang; OUT valid mengurangi stok; idempoten", async () => {
    await actAs(c, u.oilman);
    await expectError(rpc(c, "submit_trx", { type: "OUT", date: "2026-12-01", lines: [{ materialId: mat, qty: 99999 }] }), "INSUFFICIENT_STOCK");
    const k = key();
    await actAs(c, u.oilman);
    await rpc(c, "submit_trx", { type: "OUT", date: "2026-12-01", tujuan: "LS01", idempotencyKey: k, lines: [{ materialId: mat, qty: 500, noLambung: "DT-01" }] });
    await actAs(c, u.oilman);
    const again = await rpc<{ duplicate: boolean }>(c, "submit_trx", { type: "OUT", date: "2026-12-01", idempotencyKey: k, lines: [{ materialId: mat, qty: 500 }] });
    expect(again.duplicate).toBe(true);
    expect(await balance(c, wh, mat)).toBe(1500);
  });

  it("edit mengembalikan stok lama lalu posting ulang; hapus membalik stok", async () => {
    await actAs(c, null);
    const t = (await c.query("select id, trx_no from trx_headers where trx_type='OUT' and status='POSTED' order by created_at desc limit 1")).rows[0];
    await actAs(c, u.oilman);
    await expectError(rpc(c, "edit_trx", t.id, { date: "2026-12-01", tujuan: "LS02", lines: [{ materialId: mat, qty: 300 }] }), "alasan edit");
    await actAs(c, u.oilman);
    const e = await rpc<{ trx_no: string; id: string }>(c, "edit_trx", t.id, { date: "2026-12-01", tujuan: "LS02", editReason: "Qty salah ketik", lines: [{ materialId: mat, qty: 300 }] });
    expect(e.trx_no).toBe(t.trx_no);
    expect(await balance(c, wh, mat)).toBe(1700);
    await actAs(c, null);
    const old = (await c.query("select trx_no, status, void_reason, replaced_by from trx_headers where id = $1", [t.id])).rows[0];
    expect(old).toMatchObject({ trx_no: `${t.trx_no}/E1`, status: "VOID", void_reason: "Diedit: Qty salah ketik", replaced_by: e.id });
    await actAs(c, u.oilman);
    await expectError(rpc(c, "void_trx", e.id, ""), "REASON_REQUIRED");
    await actAs(c, u.oilman);
    await rpc(c, "void_trx", e.id, "Salah input");
    expect(await balance(c, wh, mat)).toBe(2000);
  });
});

describe("OGDC Pengajuan OUT (GENERAL -> ADMIN)", () => {
  it("GENERAL tidak bisa posting langsung; pengajuan disetujui admin memotong stok", async () => {
    await actAs(c, u.general);
    await expectError(rpc(c, "submit_trx", { type: "OUT", date: "2026-12-01", lines: [{ materialId: mat, qty: 1 }] }), "FORBIDDEN");
    await actAs(c, u.general);
    const r = await rpc<{ id: string }>(c, "create_out_request", { date: "2026-12-01", shift: "Shift 1", penerima: "Andik", tujuan: "WS", idempotencyKey: key(), lines: [{ materialId: mat, qty: 100 }] });
    expect(await balance(c, wh, mat)).toBe(2000); // belum memotong stok
    await actAs(c, u.oilman);
    await expectError(rpc(c, "decide_out_request", r.id, true, null), "FORBIDDEN");
    await actAs(c, u.admin);
    const d = await rpc<{ status: string }>(c, "decide_out_request", r.id, true, null);
    expect(d.status).toBe("DISETUJUI");
    expect(await balance(c, wh, mat)).toBe(1900);
    await actAs(c, u.admin);
    await expectError(rpc(c, "decide_out_request", r.id, false, "x"), "REQUEST_STATUS");
    // GENERAL hanya melihat OUT miliknya
    await actAs(c, u.general);
    const mine = await c.query("select count(*)::int n from trx_headers");
    expect(mine.rows[0].n).toBe(1);
  });

  it("penolakan wajib alasan; pemohon bisa membatalkan pengajuan MENUNGGU", async () => {
    await actAs(c, u.general);
    const r = await rpc<{ id: string }>(c, "create_out_request", { date: "2026-12-01", idempotencyKey: key(), lines: [{ materialId: mat, qty: 1 }] });
    await actAs(c, u.admin);
    await expectError(rpc(c, "decide_out_request", r.id, false, ""), "REASON_REQUIRED");
    await actAs(c, u.general);
    const x = await rpc<{ status: string }>(c, "cancel_out_request", r.id);
    expect(x.status).toBe("DIBATALKAN");
  });
});

describe("OGDC master & vendor scope", () => {
  it("koreksi Current Stock dari master dicatat sebagai adjustment", async () => {
    await actAs(c, u.admin);
    await rpc(c, "save_material", { id: matPpn, patNumber: "T-OGDC-2", description: "TEST OLI PPN", vendor: "PPN", satuan: "LITER", currentStock: 250 });
    expect(await balance(c, wh, matPpn)).toBe(250);
    await actAs(c, null);
    const m = await c.query("select movement_type from stock_movements where material_id=$1", [matPpn]);
    expect(m.rows[0].movement_type).toBe("ADJUSTMENT_IN");
  });

  it("akun VENDOR hanya melihat material & transaksi vendornya", async () => {
    await actAs(c, u.vendorPpn);
    const r = await c.query("select material_code from materials where material_code like 'T-OGDC-%' order by 1");
    expect(r.rows.map((x) => x.material_code)).toEqual(["T-OGDC-2"]);
    const t = await c.query("select count(*)::int n from trx_headers where vendor_name = 'SEFAS'");
    expect(t.rows[0].n).toBe(0);
    await actAs(c, u.vendorPpn);
    await expectError(rpc(c, "submit_trx", { ...IN_BASE, lines: [{ materialId: matPpn, qty: 1 }] }), "FORBIDDEN");
  });

  it("IBC: validasi baris & qty dihitung dari detail", async () => {
    await actAs(c, u.oilman);
    await expectError(rpc(c, "save_ibc", { date: "2026-12-01", transactionType: "PENGEMBALIAN KE VENDOR", slocAsal: "WH05", vendor: "PPN", pic: "X", items: [{ code: "", qty: 1 }] }), "Kode Barang");
    await actAs(c, u.oilman);
    const r = await rpc<{ id: string }>(c, "save_ibc", { date: "2026-12-01", transactionType: "PENGEMBALIAN KE VENDOR", slocAsal: "WH05", vendor: "PPN", pic: "X",
      status: "SELESAI", items: [{ code: "KKJ1", qty: 1 }, { code: "KKJ2", qty: 2 }] });
    await actAs(c, null);
    const row = (await c.query("select qty_ibc::float q, received_date from ibc_movements where id=$1", [r.id])).rows[0];
    expect(row.q).toBe(3);
    expect(row.received_date).not.toBeNull();
  });
});

describe("Transfer ke LT & rekap stok", () => {
  it("transfer LT tersimpan sebagai OUT TRANSFER_LT dengan sounding/flowmeter", async () => {
    await actAs(c, null);
    const before = await balance(c, wh, mat);
    await actAs(c, u.oilman);
    const r = await rpc<{ id: string }>(c, "submit_trx", { type: "OUT", docKind: "TRANSFER_LT", date: "2026-12-02", shift: "Shift 2", tujuan: "LT2601", penerima: "Oilman A",
      receivingTime: "19:30", idempotencyKey: key(), lines: [{ materialId: mat, qty: 150, soundingAwal: 10, soundingAkhir: 40, flowmeterAwal: 1000, flowmeterAkhir: 1150 }] });
    expect(await balance(c, wh, mat)).toBe(before - 150);
    await actAs(c, null);
    const h = (await c.query("select doc_kind, receiving_time from trx_headers where id=$1", [r.id])).rows[0];
    expect(h).toEqual({ doc_kind: "TRANSFER_LT", receiving_time: "19:30" });
    const d = (await c.query("select sounding_awal::float sa, flowmeter_akhir::float fk from trx_details where trx_id=$1", [r.id])).rows[0];
    expect(d).toEqual({ sa: 10, fk: 1150 });
  });

  it("stock_recap: saldo awal + mutasi per tanggal & shift = stok sekarang", async () => {
    await actAs(c, u.oilman);
    const rows = (await c.query("select material_id, eff_date, eff_shift, qty_in::float, qty_out::float, net::float from stock_recap('2026-12-02','2026-12-02') where material_id=$1", [mat])).rows;
    const opening = rows.find((r) => r.eff_date === null)?.net ?? 0;
    const day = rows.filter((r) => r.eff_date !== null);
    expect(day).toHaveLength(1);
    expect(day[0].eff_shift).toBe(2);
    expect(day[0].qty_out).toBe(150);
    expect(opening + day.reduce((a, r) => a + r.net, 0)).toBe(await balance(c, wh, mat));
  });
});

describe("Stock opname (OGDC roles)", () => {
  it("OILMAN input hasil hitung, ADMIN posting selisih -> stok = fisik", async () => {
    const before = await balance(c, wh, mat);
    await actAs(c, u.oilman);
    const o = await rpc<{ id: string; opname_no: string; has_variance: boolean }>(c, "submit_opname", {
      idempotency_key: key(), pic_name: "Crew", items: [{ material_id: mat, physical_qty: before - 50, reason: "Bocor" }] });
    expect(o.has_variance).toBe(true);
    expect(await balance(c, wh, mat)).toBe(before);
    await actAs(c, u.general);
    await expectError(rpc(c, "approve_opname", o.id, true, null), "FORBIDDEN");
    await actAs(c, u.admin);
    const r = await rpc<{ adjustments: number }>(c, "approve_opname", o.id, true, null);
    expect(r.adjustments).toBe(1);
    expect(await balance(c, wh, mat)).toBe(before - 50);
    await actAs(c, u.admin);
    await expectError(rpc(c, "approve_opname", o.id, true, null), "OPNAME_STATUS");
  });
});
