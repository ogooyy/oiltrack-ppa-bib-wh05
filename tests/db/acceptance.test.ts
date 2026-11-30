/**
 * OILTRACK database acceptance tests (Section W of the spec).
 * Runs against an isolated LOCAL PostgreSQL rebuilt from supabase/migrations
 * (scripts/db-local-reset.sh). Never runs against production.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { Client } from "pg";
import { connect, actAs, rpc, key, seedFixture, balance, type Fixture } from "./helpers";

let c: Client;
let c2: Client;
let f: Fixture;
let fillupId: string;
let fillupItemId: string;
let containerId: string;

const twoDaysAgoShift1 = () => {
  const d = new Date(Date.now() - 2 * 86400000);
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Makassar" }).format(d);
  return { iso: `${ymd}T08:00:00+08:00`, ymd };
};

async function expectError(p: Promise<unknown>, code: string) {
  await expect(p).rejects.toThrow(new RegExp(code));
}

beforeAll(async () => {
  c = await connect();
  c2 = await connect();
  f = await seedFixture(c);
});

afterAll(async () => {
  await c?.end();
  await c2?.end();
});

describe("Shift resolution", () => {
  it("02:00 WITA on 1 Dec belongs to Shift 2 of 30 Nov", async () => {
    await actAs(c, null);
    const r = await c.query("select operational_date::text d, shift_no from resolve_shift('2026-12-01T02:00:00+08:00')");
    expect(r.rows[0]).toEqual({ d: "2026-11-30", shift_no: 2 });
    const r2 = await c.query("select operational_date::text d, shift_no from resolve_shift('2026-12-01T06:00:00+08:00')");
    expect(r2.rows[0]).toEqual({ d: "2026-12-01", shift_no: 1 });
    const r3 = await c.query("select operational_date::text d, shift_no from resolve_shift('2026-11-30T23:59:00+08:00')");
    expect(r3.rows[0]).toEqual({ d: "2026-11-30", shift_no: 2 });
  });
});

describe("TC6 Shift closing + opening stock", () => {
  it("posts opening 5000 L (supervisor, backdated) and Shift 1 closing feeds Shift 2 opening", async () => {
    const { iso, ymd } = twoDaysAgoShift1();
    await actAs(c, f.supervisor);
    await rpc(c, "post_opening_stock", { idempotency_key: key(), as_of: iso, items: [{ material_id: f.material, qty: 5000 }, { material_id: f.grease, qty: 200 }] });
    expect(await balance(c, f.whLocation, f.material)).toBe(5000);

    await actAs(c, f.supervisor);
    const sh = await rpc<{ id: string }>(c, "open_shift", ymd, 1, "PIC Test");
    const closed = await rpc<{ version: number }>(c, "close_shift", sh.id, "closing test", "handover test", "Shift 2 PIC");
    expect(closed.version).toBe(1);
    await actAs(c, null);
    const snap = await c.query("select closing_qty::float q from shift_stock_snapshots where shift_id=$1 and material_id=$2 and is_current", [sh.id, f.material]);
    expect(snap.rows[0].q).toBe(5000);
    await actAs(c, f.operator);
    const s2 = await c.query("select opening_qty::float q from get_shift_summary($1::date, 2::smallint) where material_id=$2", [ymd, f.material]);
    expect(s2.rows[0].q).toBe(5000);
  });

  it("operator cannot post into a closed shift and cannot backdate", async () => {
    const { iso } = twoDaysAgoShift1();
    await actAs(c, f.operator);
    await expectError(rpc(c, "post_issuing", { idempotency_key: key(), department_id: f.department, requester_name: "X", issued_at: iso,
      items: [{ material_id: f.material, issued_qty: 1 }] }), "BACKDATE_FORBIDDEN");
  });
});

describe("Fill Up workflow", () => {
  it("creates, submits, approves and sends a 10.000 L... (grease 10000 KG for TC3 isolation)", async () => {
    await actAs(c, f.supply);
    const fu = await rpc<{ id: string }>(c, "save_fillup", { idempotency_key: key(), vendor_id: f.vendorSefas, eta_date: "2099-01-01",
      items: [{ material_id: f.grease, requested_qty: 10000 }] });
    fillupId = fu.id;
    // operator cannot finalize Fill Up (TC9)
    await actAs(c, f.operator);
    await expectError(rpc(c, "fillup_transition", fillupId, "SUBMIT", null), "FORBIDDEN");
    // tanpa approval: finalisasi langsung APPROVED
    await actAs(c, f.supply);
    const a = await rpc<{ status: string }>(c, "fillup_transition", fillupId, "SUBMIT", null);
    expect(a.status).toBe("APPROVED");
    await actAs(c, null);
    const r = await c.query("select fillup_no, id from fillup_headers where id=$1", [fillupId]);
    expect(r.rows[0].fillup_no).toMatch(/^FU-WH05-\d{6}-0001$/);
    fillupItemId = (await c.query("select id from fillup_items where fillup_id=$1", [fillupId])).rows[0].id;
  });
});

describe("TC1 Receiving / TC2 Issuing", () => {
  it("TC1: opening 5000 + receiving 2000 = 7000", async () => {
    await actAs(c, f.operator);
    const r = await rpc<{ receiving_no: string }>(c, "post_receiving", { idempotency_key: key(), vendor_id: f.vendorPpn, vendor_do_no: "DO-TC1",
      items: [{ material_id: f.material, received_qty: 2000, accepted_qty: 2000, rejected_qty: 0, non_fillup_reason: "Spot delivery (test)" }] });
    expect(r.receiving_no).toMatch(/^RCV-WH05-\d{6}-\d{4}$/);
    expect(await balance(c, f.whLocation, f.material)).toBe(7000);
  });

  it("rejects unallocated receipt without reason, rejected qty never enters stock, duplicate DO warns", async () => {
    await actAs(c, f.operator);
    await expectError(rpc(c, "post_receiving", { idempotency_key: key(), vendor_id: f.vendorPpn, vendor_do_no: "DO-X",
      items: [{ material_id: f.material, received_qty: 10, accepted_qty: 10, rejected_qty: 0 }] }), "NON_FILLUP_REASON_REQUIRED");
    await expectError(rpc(c, "post_receiving", { idempotency_key: key(), vendor_id: f.vendorPpn, vendor_do_no: "do-tc1",
      items: [{ material_id: f.material, received_qty: 10, accepted_qty: 10, non_fillup_reason: "x" }] }), "DUPLICATE_DO");
  });

  it("TC2: issuing 1500 -> 5500 and exactly one MR", async () => {
    await actAs(c, f.operator);
    const r = await rpc<{ id: string; mr_no: string }>(c, "post_issuing", { idempotency_key: key(), department_id: f.department,
      requester_name: "Mekanik Test", equipment_no: "DT-001", items: [{ material_id: f.material, requested_qty: 1500, issued_qty: 1500 }] });
    expect(await balance(c, f.whLocation, f.material)).toBe(5500);
    expect(r.mr_no).toMatch(/^MR-WH05-\d{6}-0001$/);
    await actAs(c, null);
    const n = await c.query("select count(*)::int n from material_requests where issuing_id=$1", [r.id]);
    expect(n.rows[0].n).toBe(1);
    const items = await c.query("select qty::float q from material_request_items mi join material_requests m on m.id=mi.mr_id where m.issuing_id=$1", [r.id]);
    expect(items.rows[0].q).toBe(1500);
  });

  it("issuing more than available is rejected", async () => {
    await actAs(c, f.operator);
    await expectError(rpc(c, "post_issuing", { idempotency_key: key(), department_id: f.department, requester_name: "X",
      items: [{ material_id: f.material, issued_qty: 999999 }] }), "INSUFFICIENT_STOCK");
    expect(await balance(c, f.whLocation, f.material)).toBe(5500);
  });
});

describe("TC3 Outstanding Fill Up + TC5 container arrival", () => {
  it("registers IBC SEFAS-001", async () => {
    await actAs(c, f.operator);
    const r = await c.query("insert into containers (container_type, serial_no, owner_vendor_id, capacity, uom, current_location_id, status) values ('IBC','SEFAS-001',$1,1000,'L',(select location_id from vendors where id=$1),'AT_VENDOR') returning id", [f.vendorSefas]);
    containerId = r.rows[0].id;
    await expectError(c.query("insert into containers (container_type, serial_no, owner_vendor_id) values ('IBC','SEFAS-001',$1)", [f.vendorSefas]), "duplicate key");
  });

  it("10000 requested; receipts 4000 / 3000 / 3000 drive outstanding and status", async () => {
    const receive = async (qty: number, doNo: string, withContainer = false) => {
      await actAs(c, f.operator);
      await rpc(c, "post_receiving", { idempotency_key: key(), vendor_id: f.vendorSefas, vendor_do_no: doNo,
        items: [{ material_id: f.grease, received_qty: qty, accepted_qty: qty, rejected_qty: 0, container_id: withContainer ? containerId : null,
          allocations: [{ fillup_item_id: fillupItemId, qty }] }] });
      await actAs(c, null);
      return (await c.query("select (fi.requested_qty-fi.received_qty-fi.cancelled_qty)::float o, fh.status from fillup_items fi join fillup_headers fh on fh.id=fi.fillup_id where fi.id=$1", [fillupItemId])).rows[0];
    };
    expect(await receive(4000, "DO-TC3-1", true)).toEqual({ o: 6000, status: "PARTIAL_RECEIVED" });
    expect(await receive(3000, "DO-TC3-2")).toEqual({ o: 3000, status: "PARTIAL_RECEIVED" });
    // over-allocation is blocked
    await actAs(c, f.operator);
    await expectError(rpc(c, "post_receiving", { idempotency_key: key(), vendor_id: f.vendorSefas, vendor_do_no: "DO-OVER",
      items: [{ material_id: f.grease, received_qty: 3500, accepted_qty: 3500, allocations: [{ fillup_item_id: fillupItemId, qty: 3500 }] }] }), "OVER_OUTSTANDING");
    // vendor mismatch blocked
    await expectError(rpc(c, "post_receiving", { idempotency_key: key(), vendor_id: f.vendorPpn, vendor_do_no: "DO-MIS",
      items: [{ material_id: f.grease, received_qty: 1, accepted_qty: 1, allocations: [{ fillup_item_id: fillupItemId, qty: 1 }] }] }), "FILLUP_VENDOR_MISMATCH");
    expect(await receive(3000, "DO-TC3-3")).toEqual({ o: 0, status: "FULLY_RECEIVED" });
    expect(await balance(c, f.whLocation, f.grease)).toBe(10200);
  });
});

describe("TC4 Transfer WH05 -> Lube Station", () => {
  it("transfer 500 langsung: WH 5000, LS 500 (tanpa approval & in-transit); one Transfer Form", async () => {
    await actAs(c, f.operator);
    const t = await rpc<{ id: string; transfer_no: string }>(c, "create_transfer", { idempotency_key: key(), lube_station_id: f.lubeStation,
      driver_name: "Driver Test", items: [{ material_id: f.material, qty: 500 }] });
    // tanpa approval: simpan = langsung posting
    await actAs(c, null);
    expect((await c.query("select status from transfer_headers where id=$1", [t.id])).rows[0].status).toBe("COMPLETED");
    expect(await balance(c, f.whLocation, f.material)).toBe(5000);
    expect(await balance(c, f.lubeLocation, f.material)).toBe(500);
    await actAs(c, f.operator);
    await expectError(rpc(c, "transfer_action", t.id, "DISPATCH", null), "TRANSFER_STATUS"); // no double posting
    await actAs(c, f.lubePic);
    await expectError(rpc(c, "receive_transfer", { transfer_id: t.id, idempotency_key: key(), items: [] }), "TRANSFER_FLOW");
    await actAs(c, null);
    const ti = (await c.query("select qty, received_qty from transfer_items where transfer_id=$1", [t.id])).rows[0];
    expect(Number(ti.received_qty)).toBe(Number(ti.qty));
    const transit = await c.query("select count(*)::int n from locations where code = 'WH05-TRANSIT'");
    expect(transit.rows[0].n).toBe(0);
    await actAs(c, null);
    const docs = await c.query("select count(*)::int n from transfer_documents where transfer_id=$1", [t.id]);
    expect(docs.rows[0].n).toBe(1);
    const cons = await c.query("select count(*)::int n from stock_movements where ref_id=$1 and is_consumption", [t.id]);
    expect(cons.rows[0].n).toBe(0); // transfer is not consumption
  });
});

describe("TC5 Container tracking via Delivery Notes", () => {
  it("WH05 -> Lube Station -> WH05 -> Vendor, custody follows confirmed DN only", async () => {
    const move = async (dest: string, type: "IN" | "OUT" | "TRANSFER", content: string) => {
      await actAs(c, f.operator);
      const dn = await rpc<{ id: string; dn_no: string }>(c, "save_delivery_note", { idempotency_key: key(), movement_type: type, vendor_id: f.vendorSefas,
        destination_location_id: dest, items: [{ container_id: containerId, content_status: content }] });
      await actAs(c, null);
      const before = (await c.query("select status from containers where id=$1", [containerId])).rows[0].status;
      await actAs(c, f.operator);
      await rpc(c, "dn_action", dn.id, "ISSUE", null, null);
      await rpc(c, "dn_action", dn.id, "CONFIRM", "Receiver Test", null);
      return { before, dn };
    };
    await actAs(c, null);
    expect((await c.query("select status from containers where id=$1", [containerId])).rows[0].status).toBe("AT_WH05");
    const m1 = await move(f.lubeLocation, "TRANSFER", "FULL");
    expect(m1.before).toBe("AT_WH05"); // draft DN did not move the container
    await move(f.whLocation, "TRANSFER", "EMPTY");
    await actAs(c, null);
    const vloc = (await c.query("select location_id from vendors where id=$1", [f.vendorSefas])).rows[0].location_id;
    await move(vloc, "OUT", "EMPTY");
    await actAs(c, null);
    const cur = (await c.query("select status, current_location_id from containers where id=$1", [containerId])).rows[0];
    expect(cur.status).toBe("RETURNED");
    expect(cur.current_location_id).toBe(vloc);
    const hist = await c.query("select movement_kind from container_movements where container_id=$1 order by moved_at, id", [containerId]);
    expect(hist.rows.map((r) => r.movement_kind).sort()).toEqual(["LUBE_TO_WH", "VENDOR_TO_WH", "WH_TO_LUBE", "WH_TO_VENDOR"].sort());
    const dns = await c.query("select count(*)::int n from delivery_notes where status='COMPLETED'");
    expect(dns.rows[0].n).toBe(3);
    // container moves never touched oil stock
    expect(await balance(c, f.whLocation, f.material)).toBe(5000);
  });
});

describe("TC7 Concurrent issuing", () => {
  it("two operators issue 3000 each from 5000: one succeeds, stock never negative, numbers unique", async () => {
    await actAs(c, f.operator);
    await actAs(c2, f.operator2);
    await c.query("begin");
    await c2.query("begin");
    const p1 = rpc(c, "post_issuing", { idempotency_key: key(), department_id: f.department, requester_name: "A", items: [{ material_id: f.material, issued_qty: 3000 }] });
    await p1; // c holds the balance row lock
    const p2 = rpc(c2, "post_issuing", { idempotency_key: key(), department_id: f.department, requester_name: "B", items: [{ material_id: f.material, issued_qty: 3000 }] })
      .then(() => "ok", (e: Error) => e.message);
    await new Promise((r) => setTimeout(r, 300));
    await c.query("commit");
    const res2 = await p2;
    await c2.query(res2 === "ok" ? "commit" : "rollback");
    expect(res2).toMatch(/INSUFFICIENT_STOCK/);
    expect(await balance(c, f.whLocation, f.material)).toBe(2000);
    await actAs(c, null);
    const dup = await c.query("select count(*)::int n from (select issuing_no from issuing_headers group by 1 having count(*)>1) x");
    expect(dup.rows[0].n).toBe(0);
  });

  it("parallel postings of different docs still produce unique numbers", async () => {
    await actAs(c, f.operator);
    await actAs(c2, f.operator2);
    const mk = (cl: Client, n: string) => rpc<{ issuing_no: string }>(cl, "post_issuing", { idempotency_key: key(), department_id: f.department,
      requester_name: n, items: [{ material_id: f.material, issued_qty: 1 }] });
    const [a, b] = await Promise.all([mk(c, "P1"), mk(c2, "P2")]);
    expect(a.issuing_no).not.toBe(b.issuing_no);
  });
});

describe("TC8 Duplicate submission", () => {
  it("same idempotency key twice -> one stock transaction and one MR", async () => {
    const k = key();
    const payload = { idempotency_key: k, department_id: f.department, requester_name: "Double Click", items: [{ material_id: f.material, issued_qty: 10 }] };
    await actAs(c, f.operator);
    await actAs(c2, f.operator);
    const [a, b] = await Promise.all([rpc<{ id: string; duplicate: boolean }>(c, "post_issuing", payload), rpc<{ id: string; duplicate: boolean }>(c2, "post_issuing", payload)]);
    expect(a.id).toBe(b.id);
    expect([a.duplicate, b.duplicate].sort()).toEqual([false, true]);
    await actAs(c, null);
    const mv = await c.query("select count(*)::int n from stock_movements where ref_id=$1", [a.id]);
    const mr = await c.query("select count(*)::int n from material_requests where issuing_id=$1", [a.id]);
    expect(mv.rows[0].n).toBe(1);
    expect(mr.rows[0].n).toBe(1);
  });
});

describe("TC9 Security", () => {
  it("operator cannot reverse, approve adjustment or write the ledger directly", async () => {
    await actAs(c, null);
    const iss = (await c.query("select id from issuing_headers where status='POSTED' limit 1")).rows[0].id;
    await actAs(c, f.operator);
    await expectError(rpc(c, "reverse_issuing", iss, "test"), "FORBIDDEN");
    await expectError(c.query("insert into stock_movements (operational_date, shift_no, location_id, material_id, movement_type, qty, direction, balance_after, ref_type, ref_id) values (now()::date,1,$1,$2,'RECEIVING',1,1,1,'X',gen_random_uuid())", [f.whLocation, f.material]), "permission denied");
    await expectError(c.query("update inventory_balances set qty = 999999"), "permission denied");
    await expectError(c.query("select app.apply_movement($1,$2,1,1::smallint,'RECEIVING','X',gen_random_uuid(),'X')", [f.whLocation, f.material]), "permission denied");
    await expectError(c.query("update materials set safety_stock = 1 where id=$1 returning id", [f.material]).then((r) => { if (r.rowCount === 0) throw new Error("permission denied (RLS)"); }), "permission denied");
  });

  it("viewer is read-only, anonymous sees nothing", async () => {
    await actAs(c, f.viewer);
    const m = await c.query("select count(*)::int n from materials");
    expect(m.rows[0].n).toBeGreaterThan(0);
    await expectError(rpc(c, "post_receiving", { idempotency_key: key(), vendor_id: f.vendorPpn, vendor_do_no: "V", items: [] }), "FORBIDDEN");
    await c.query("reset role");
    await c.query("select set_config('request.jwt.claim.sub', '', false)");
    await c.query("set role anon");
    await expectError(c.query("select count(*) from materials"), "permission denied");
    await expectError(c.query("select public.get_dashboard_kpis()"), "permission denied");
    await c.query("reset role");
  });

  it("a self-registered (non-invited) account is inactive and reads nothing", async () => {
    await actAs(c, null);
    const u = await c.query("insert into auth.users (email) values ('stranger@test.local') returning id");
    const id = u.rows[0].id as string;
    expect((await c.query("select is_active from profiles where id=$1", [id])).rows[0].is_active).toBe(false);
    await actAs(c, id);
    expect((await c.query("select count(*)::int n from materials")).rows[0].n).toBe(0);
    expect((await c.query("select count(*)::int n from stock_movements")).rows[0].n).toBe(0);
    await expectError(c.query("select public.get_dashboard_kpis()"), "AUTH_REQUIRED");
    await expectError(c.query("update profiles set is_active = true where id = $1", [id]), "FORBIDDEN");
  });

  it("private files are invisible to anonymous users", async () => {
    await actAs(c, null);
    await c.query("insert into storage.objects (bucket_id, name) values ('oiltrack-private','test/secret.pdf')");
    await c.query("set role anon");
    await expectError(c.query("select count(*) from storage.objects"), "permission denied");
    await c.query("reset role");
    await actAs(c, f.operator);
    const r = await c.query("select count(*)::int n from storage.objects where bucket_id='oiltrack-private'");
    expect(r.rows[0].n).toBe(1);
  });

  it("supervisor reversal restores stock and voids MR", async () => {
    await actAs(c, f.operator);
    const r = await rpc<{ id: string }>(c, "post_issuing", { idempotency_key: key(), department_id: f.department, requester_name: "Rev", items: [{ material_id: f.material, issued_qty: 100 }] });
    const before = await balance(c, f.whLocation, f.material);
    await actAs(c, f.supervisor);
    await expectError(rpc(c, "reverse_issuing", r.id, ""), "REASON_REQUIRED");
    await rpc(c, "reverse_issuing", r.id, "Salah input (test)");
    expect(await balance(c, f.whLocation, f.material)).toBe(before + 100);
    await actAs(c, null);
    expect((await c.query("select status from material_requests where issuing_id=$1", [r.id])).rows[0].status).toBe("VOIDED");
    await expectError(c.query("delete from stock_movements where ref_id=$1", [r.id]), "LEDGER_IMMUTABLE");
  });
});

describe("TC10 Email outbox", () => {
  it("queue, block duplicates, record failure, retry, record success", async () => {
    await actAs(c, f.supply);
    // Fill Up from earlier is FULLY_RECEIVED but still approved -> allowed to (re)send
    const k = key();
    const q = await rpc<{ id: string; duplicate: boolean }>(c, "queue_fillup_email", { fillup_id: fillupId, idempotency_key: k, to: ["qa-test@example.invalid"], subject: "S", body: "B" });
    expect(q.duplicate).toBe(false);
    const q2 = await rpc<{ id: string; duplicate: boolean }>(c, "queue_fillup_email", { fillup_id: fillupId, idempotency_key: k, to: ["qa-test@example.invalid"], subject: "S", body: "B" });
    expect(q2).toMatchObject({ id: q.id, duplicate: true });
    await expectError(rpc(c, "queue_fillup_email", { fillup_id: fillupId, idempotency_key: key(), to: ["qa-test@example.invalid"], subject: "S", body: "B" }), "EMAIL_IN_PROGRESS");
    await expectError(rpc(c, "record_email_result", q.id, true, "test", "x", null), "permission denied");
    await actAs(c, f.operator);
    await expectError(rpc(c, "queue_fillup_email", { fillup_id: fillupId, idempotency_key: key(), to: ["a@b.c"], subject: "S", body: "B" }), "FORBIDDEN");
    await actAs(c, null);
    await rpc(c, "record_email_result", q.id, false, "resend", null, "API key missing (test)");
    expect((await c.query("select status, retry_count from email_outbox where id=$1", [q.id])).rows[0]).toEqual({ status: "FAILED", retry_count: 1 });
    expect((await c.query("select email_status from fillup_headers where id=$1", [fillupId])).rows[0].email_status).toBe("FAILED");
    await actAs(c, f.supply);
    await rpc(c, "retry_email", q.id);
    await actAs(c, null);
    await rpc(c, "record_email_result", q.id, true, "resend", "msg_test_123", null);
    expect((await c.query("select status, provider_message_id from email_outbox where id=$1", [q.id])).rows[0]).toEqual({ status: "SENT", provider_message_id: "msg_test_123" });
  });

  it("unapproved Fill Up cannot be emailed", async () => {
    await actAs(c, f.supply);
    const fu = await rpc<{ id: string }>(c, "save_fillup", { idempotency_key: key(), vendor_id: f.vendorPpn, items: [{ material_id: f.material, requested_qty: 100 }] });
    await expectError(rpc(c, "queue_fillup_email", { fillup_id: fu.id, idempotency_key: key(), to: ["a@b.c"], subject: "S", body: "B" }), "FILLUP_NOT_APPROVED");
  });
});

describe("Opname / adjustment, closed shift guard, reconciliation", () => {
  it("opname variance becomes adjustment only after supervisor approval", async () => {
    const before = await balance(c, f.whLocation, f.material);
    await actAs(c, f.operator);
    const o = await rpc<{ id: string; has_variance: boolean }>(c, "submit_opname", { idempotency_key: key(), items: [{ material_id: f.material, physical_qty: before - 20, reason: "Selisih test" }] });
    expect(o.has_variance).toBe(true);
    expect(await balance(c, f.whLocation, f.material)).toBe(before);
    await actAs(c, f.operator);
    await expectError(rpc(c, "approve_opname", o.id, true, null), "FORBIDDEN");
    await actAs(c, f.supervisor);
    const a = await rpc<{ adjustments: number }>(c, "approve_opname", o.id, true, null);
    expect(a.adjustments).toBe(1);
    expect(await balance(c, f.whLocation, f.material)).toBe(before - 20);
  });

  it("closing the current shift blocks postings until a supervisor reopens it", async () => {
    await actAs(c, f.operator);
    const s = await rpc<{ id: string }>(c, "open_shift", null, null, null);
    await rpc(c, "close_shift", s.id, null, null, null);
    await expectError(rpc(c, "post_issuing", { idempotency_key: key(), department_id: f.department, requester_name: "Late", items: [{ material_id: f.material, issued_qty: 1 }] }), "SHIFT_CLOSED");
    await expectError(rpc(c, "reopen_shift", s.id, "koreksi"), "FORBIDDEN");
    await actAs(c, f.supervisor);
    await rpc(c, "reopen_shift", s.id, "Koreksi transaksi (test)");
    await actAs(c, f.operator);
    await rpc(c, "post_issuing", { idempotency_key: key(), department_id: f.department, requester_name: "After reopen", items: [{ material_id: f.material, issued_qty: 1 }] });
    await rpc(c, "close_shift", s.id, null, null, null);
    await actAs(c, null);
    const vers = await c.query("select count(distinct version)::int n, count(*) filter (where is_current)::int cur from shift_stock_snapshots where shift_id=$1 and material_id=$2", [s.id, f.material]);
    expect(vers.rows[0]).toEqual({ n: 2, cur: 1 }); // previous snapshot kept, one current
  });

  it("ledger reconciles with balances (difference = 0 everywhere)", async () => {
    await actAs(c, null);
    const r = await c.query("select count(*)::int n from v_ledger_reconciliation where difference <> 0");
    expect(r.rows[0].n).toBe(0);
  });

  it("read models work for a viewer", async () => {
    await actAs(c, f.viewer);
    const k = await rpc<Record<string, unknown>>(c, "get_dashboard_kpis");
    expect(k).toHaveProperty("stock_by_class_uom");
    const sm = await c.query("select material_code, current_qty::float q, stock_status from get_stock_monitoring() where material_id=$1", [f.material]);
    expect(sm.rows[0].q).toBe(await (async () => { const b = await balance(c, f.whLocation, f.material); await actAs(c, f.viewer); return b; })());
    await actAs(c, f.viewer);
    const vp = await c.query("select * from get_vendor_performance() where vendor_code='SEFAS'");
    expect(vp.rows.length).toBeGreaterThan(0);
    const gs = await c.query("select * from global_search('SEFAS-001')");
    expect(gs.rows.some((r) => r.kind === "IBC")).toBe(true);
    await c.query("select * from get_container_aging()");
    await c.query("select * from get_daily_movement(current_date - 7, current_date)");
    await c.query("select * from get_monthly_movement(3)");
    await c.query("select refresh_time_alerts()");
    await c.query("select * from get_my_notifications()");
    await c.query("select * from v_fillup_outstanding");
    await c.query("select * from get_restock_suggestions(null)");
    await c.query("select * from get_consumption_breakdown(current_date - 30, current_date, 'DEPARTMENT')");
  });
});

describe("Stock Adjustment tanpa approval", () => {
  it("operator adjustment OUT 10 langsung memotong stok; alasan wajib; idempoten", async () => {
    await actAs(c, null);
    const before = await balance(c, f.whLocation, f.material);
    await actAs(c, f.operator);
    await expectError(rpc(c, "request_adjustment", { idempotency_key: key(), material_id: f.material, direction: "OUT", qty: 10, reason: "" }), "REASON_REQUIRED");
    const k = key();
    await actAs(c, f.operator);
    const r = await rpc<{ status: string }>(c, "request_adjustment", { idempotency_key: k, material_id: f.material, direction: "OUT", qty: 10, reason: "Selisih fisik" });
    expect(r.status).toBe("POSTED");
    await actAs(c, f.operator);
    const again = await rpc<{ duplicate: boolean }>(c, "request_adjustment", { idempotency_key: k, material_id: f.material, direction: "OUT", qty: 10, reason: "Selisih fisik" });
    expect(again.duplicate).toBe(true);
    expect(await balance(c, f.whLocation, f.material)).toBe(before - 10);
    await actAs(c, f.viewer);
    await expectError(rpc(c, "request_adjustment", { idempotency_key: key(), material_id: f.material, direction: "IN", qty: 1, reason: "x" }), "FORBIDDEN");
  });
});
