import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { todayWita } from "@/lib/utils";

/**
 * Report registry shared by the Reports page and /api/export. Every report reads the
 * full filtered dataset (not the visible page) with the caller's own permissions.
 */
export type ColType = "text" | "qty" | "date" | "datetime" | "status" | "pct" | "int";
export interface ReportColumn { key: string; label: string; type?: ColType; width?: number; uomKey?: string }
export interface ReportFilters { from: string; to: string; material?: string | null; vendor?: string | null; department?: string | null; location?: string | null; q?: string | null; type?: string | null; status?: string | null }
export interface ReportDef {
  key: string; title: string; description: string;
  filters: ("date" | "material" | "vendor" | "department" | "location")[];
  columns: ReportColumn[];
  fetch: (sb: SupabaseClient, f: ReportFilters) => Promise<Record<string, unknown>[]>;
  /** totals grouped by UOM for these quantity columns */
  sumColumns?: string[];
}

const PAGE = 1000;
async function all<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; ; i += PAGE) {
    const { data, error } = await build(i, i + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
    if (out.length > 100_000) throw new Error("Data terlalu besar: persempit filter periode.");
  }
  return out;
}
async function rpc<T>(sb: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<T[]> {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}
const like = (q?: string | null) => (q ? `%${q.replace(/[%_]/g, "")}%` : null);
type Row = Record<string, unknown>;

const stockCols: ReportColumn[] = [
  { key: "material_code", label: "Material Code", width: 16 }, { key: "description", label: "Description", width: 36 },
  { key: "category", label: "Category", width: 16 }, { key: "uom", label: "UOM", width: 7 },
  { key: "opening_qty", label: "Opening", type: "qty" }, { key: "receiving_qty", label: "Receiving", type: "qty" },
  { key: "issuing_qty", label: "Issuing", type: "qty" }, { key: "transfer_in_qty", label: "Transfer In", type: "qty" },
  { key: "transfer_out_qty", label: "Transfer Out", type: "qty" }, { key: "adjustment_qty", label: "Adjustment", type: "qty" },
  { key: "current_qty", label: "Current Stock", type: "qty" }, { key: "outstanding_fillup", label: "Outstanding FU", type: "qty" },
  { key: "min_stock", label: "Min", type: "qty" }, { key: "max_stock", label: "Max", type: "qty" }, { key: "safety_stock", label: "Safety", type: "qty" },
  { key: "avg_daily_consumption", label: "Avg Daily", type: "qty" }, { key: "days_of_stock", label: "Days of Stock", type: "qty" },
  { key: "stock_status", label: "Status", type: "status", width: 14 }, { key: "last_updated", label: "Last Updated", type: "datetime", width: 18 },
];

function shiftReport(shift: 1 | 2): ReportDef {
  return {
    key: `shift${shift}`, title: `Shift ${shift} Report`, description: `Opening, mutasi dan closing per material untuk Shift ${shift} setiap operational date.`,
    filters: ["date", "material"],
    columns: [{ key: "operational_date", label: "Operational Date", type: "date" }, { key: "material_code", label: "Material", width: 16 }, { key: "description", label: "Description", width: 32 }, { key: "uom", label: "UOM" },
      { key: "opening_qty", label: "Opening", type: "qty" }, { key: "receiving_qty", label: "Receiving", type: "qty" }, { key: "issuing_qty", label: "Issuing", type: "qty" },
      { key: "transfer_in_qty", label: "Transfer In", type: "qty" }, { key: "transfer_out_qty", label: "Transfer Out", type: "qty" },
      { key: "adjustment_in_qty", label: "Adj In", type: "qty" }, { key: "adjustment_out_qty", label: "Adj Out", type: "qty" }, { key: "closing_qty", label: "Closing", type: "qty" }],
    fetch: async (sb, f) => {
      const days: string[] = [];
      for (let d = new Date(`${f.from}T00:00:00Z`); d <= new Date(`${f.to}T00:00:00Z`) && days.length < 62; d = new Date(d.getTime() + 86400000)) days.push(d.toISOString().slice(0, 10));
      const out: Row[] = [];
      for (const day of days) {
        const rows = await rpc<Row>(sb, "get_shift_summary", { p_date: day, p_shift: shift });
        for (const r of rows) if (!f.material || r.material_id === f.material) out.push({ operational_date: day, ...r });
      }
      return out;
    },
    sumColumns: ["receiving_qty", "issuing_qty", "transfer_in_qty", "transfer_out_qty"],
  };
}

export const REPORTS: ReportDef[] = [
  {
    key: "stock", title: "Realtime Stock Report", description: "Stok saat ini dan mutasi periode per material di WH05.",
    filters: ["date", "location"], columns: stockCols, sumColumns: ["current_qty", "receiving_qty", "issuing_qty"],
    fetch: (sb, f) => rpc<Row>(sb, "get_stock_monitoring", { p_location: f.location ?? null, p_from: f.from, p_to: f.to })
      .then((rows) => rows.filter((r) => !f.status || r.stock_status === f.status || (f.status === "LOW" && ["LOW_STOCK", "CRITICAL"].includes(String(r.stock_status))))),
  },
  {
    key: "daily", title: "Daily Stock Report", description: "Opening (Shift 1) s/d closing (Shift 2) per hari, dari snapshot harian yang sudah dikonsolidasi.",
    filters: ["date", "material"],
    columns: [{ key: "operational_date", label: "Date", type: "date" }, { key: "material_code", label: "Material", width: 16 }, { key: "description", label: "Description", width: 32 }, { key: "uom", label: "UOM" },
      { key: "opening_qty", label: "Opening", type: "qty" }, { key: "receiving_qty", label: "Receiving", type: "qty" }, { key: "issuing_qty", label: "Issuing", type: "qty" },
      { key: "transfer_in_qty", label: "Transfer In", type: "qty" }, { key: "transfer_out_qty", label: "Transfer Out", type: "qty" },
      { key: "adjustment_in_qty", label: "Adj In", type: "qty" }, { key: "adjustment_out_qty", label: "Adj Out", type: "qty" }, { key: "closing_qty", label: "Closing", type: "qty" }, { key: "version", label: "Ver", type: "int" }],
    fetch: async (sb, f) => {
      const rows = await all<Row>((a, b) => {
        let q = sb.from("daily_stock_snapshots").select("operational_date, version, opening_qty, receiving_qty, issuing_qty, transfer_in_qty, transfer_out_qty, adjustment_in_qty, adjustment_out_qty, closing_qty, materials(material_code, description, base_uom)")
          .eq("is_current", true).gte("operational_date", f.from).lte("operational_date", f.to).order("operational_date").range(a, b);
        if (f.material) q = q.eq("material_id", f.material);
        return q;
      });
      return rows.map((r) => { const m = r.materials as Row; return { ...r, material_code: m?.material_code, description: m?.description, uom: m?.base_uom }; });
    },
    sumColumns: ["receiving_qty", "issuing_qty"],
  },
  shiftReport(1), shiftReport(2),
  {
    key: "receiving", title: "Receiving Report", description: "Detail penerimaan per material (accepted / rejected) dan referensi Fill Up.",
    filters: ["date", "material", "vendor"],
    columns: [{ key: "receiving_no", label: "Receiving No", width: 22 }, { key: "received_at", label: "Date/Time", type: "datetime", width: 18 }, { key: "shift_no", label: "Shift", type: "int" },
      { key: "vendor", label: "Vendor" }, { key: "vendor_do_no", label: "DO No", width: 16 }, { key: "material_code", label: "Material", width: 16 }, { key: "description", label: "Description", width: 30 },
      { key: "received_qty", label: "Received", type: "qty" }, { key: "accepted_qty", label: "Accepted", type: "qty" }, { key: "rejected_qty", label: "Rejected", type: "qty" }, { key: "uom", label: "UOM" },
      { key: "receiver_name", label: "Receiver" }, { key: "status", label: "Status", type: "status" }],
    fetch: async (sb, f) => {
      const rows = await all<Row>((a, b) => {
        let q = sb.from("receiving_items").select("received_qty, accepted_qty, rejected_qty, uom, material_id, materials(material_code, description), receiving_headers!inner(receiving_no, received_at, operational_date, shift_no, vendor_do_no, receiver_name, status, vendor_id, vendors(name))")
          .gte("receiving_headers.operational_date", f.from).lte("receiving_headers.operational_date", f.to).range(a, b);
        if (f.material) q = q.eq("material_id", f.material);
        if (f.vendor) q = q.eq("receiving_headers.vendor_id", f.vendor);
        return q;
      });
      return rows.map((r) => { const h = r.receiving_headers as Row; const m = r.materials as Row;
        return { ...h, vendor: (h.vendors as Row)?.name, material_code: m?.material_code, description: m?.description, received_qty: r.received_qty, accepted_qty: r.accepted_qty, rejected_qty: r.rejected_qty, uom: r.uom }; })
        .sort((x, y) => String((y as Row).received_at).localeCompare(String((x as Row).received_at)));
    },
    sumColumns: ["accepted_qty", "rejected_qty"],
  },
  {
    key: "issuing", title: "Issuing Report", description: "Pengeluaran per material, departemen, unit, dan MR terkait.",
    filters: ["date", "material", "department"],
    columns: [{ key: "issuing_no", label: "Issuing No", width: 22 }, { key: "issued_at", label: "Date/Time", type: "datetime", width: 18 }, { key: "shift_no", label: "Shift", type: "int" },
      { key: "department", label: "Department" }, { key: "requester_name", label: "Requester" }, { key: "equipment_no", label: "Unit / Equipment" }, { key: "material_code", label: "Material", width: 16 },
      { key: "description", label: "Description", width: 30 }, { key: "issued_qty", label: "Issued", type: "qty" }, { key: "uom", label: "UOM" }, { key: "mr_no", label: "MR No", width: 22 }, { key: "status", label: "Status", type: "status" }],
    fetch: async (sb, f) => {
      const rows = await all<Row>((a, b) => {
        let q = sb.from("issuing_items").select("issued_qty, uom, material_id, materials(material_code, description), issuing_headers!inner(issuing_no, issued_at, operational_date, shift_no, requester_name, equipment_no, status, department_id, departments(name), material_requests(mr_no))")
          .gte("issuing_headers.operational_date", f.from).lte("issuing_headers.operational_date", f.to).range(a, b);
        if (f.material) q = q.eq("material_id", f.material);
        if (f.department) q = q.eq("issuing_headers.department_id", f.department);
        return q;
      });
      return rows.map((r) => { const h = r.issuing_headers as Row; const m = r.materials as Row; const mr = h.material_requests as Row | Row[] | null;
        return { ...h, department: (h.departments as Row)?.name, mr_no: Array.isArray(mr) ? mr[0]?.mr_no : mr?.mr_no, material_code: m?.material_code, description: m?.description, issued_qty: r.issued_qty, uom: r.uom }; })
        .sort((x, y) => String((y as Row).issued_at).localeCompare(String((x as Row).issued_at)));
    },
    sumColumns: ["issued_qty"],
  },
  {
    key: "consumption", title: "Oil Consumption Report", description: "Konsumsi akhir (issuing posted) per material per departemen.",
    filters: ["date"],
    columns: [{ key: "group_key", label: "Material", width: 16 }, { key: "group_name", label: "Description", width: 36 }, { key: "uom", label: "UOM" }, { key: "qty", label: "Consumption", type: "qty" }],
    fetch: (sb, f) => rpc<Row>(sb, "get_consumption_breakdown", { p_from: f.from, p_to: f.to, p_group: "MATERIAL" }), sumColumns: ["qty"],
  },
  {
    key: "monthly", title: "Monthly Stock Movement", description: "Receiving vs issuing per bulan per UOM (12 bulan terakhir).",
    filters: [], columns: [{ key: "month", label: "Month" }, { key: "uom", label: "UOM" }, { key: "receiving", label: "Receiving", type: "qty" }, { key: "issuing", label: "Issuing", type: "qty" }],
    fetch: (sb) => rpc<Row>(sb, "get_monthly_movement", { p_months: 12 }), sumColumns: ["receiving", "issuing"],
  },
  {
    key: "outstanding", title: "Outstanding Fill Up Report", description: "Sisa outstanding per Fill Up line, aging dan status kirim ke vendor.",
    filters: ["material", "vendor"],
    columns: [{ key: "fillup_no", label: "Fill Up No", width: 22 }, { key: "vendor_name", label: "Vendor" }, { key: "status", label: "Status", type: "status", width: 16 }, { key: "request_date", label: "Request", type: "date" },
      { key: "due_date", label: "Due", type: "date" }, { key: "material_code", label: "Material", width: 16 }, { key: "description", label: "Description", width: 30 }, { key: "requested_qty", label: "Requested", type: "qty" },
      { key: "received_qty", label: "Received", type: "qty" }, { key: "outstanding_qty", label: "Outstanding", type: "qty" }, { key: "uom", label: "UOM" }, { key: "age_days", label: "Age (days)", type: "int" },
      { key: "is_sent_to_vendor", label: "Sent to Vendor" }, { key: "is_overdue", label: "Overdue" }],
    fetch: async (sb, f) => {
      let q = sb.from("v_fillup_outstanding").select("*").order("due_date", { ascending: true, nullsFirst: false });
      if (f.material) q = q.eq("material_id", f.material);
      if (f.vendor) q = q.eq("vendor_id", f.vendor);
      const { data, error } = await q; if (error) throw new Error(error.message);
      return ((data ?? []) as Row[]).map((r) => ({ ...r, is_sent_to_vendor: r.is_sent_to_vendor ? "Ya" : "Belum", is_overdue: r.is_overdue ? "OVERDUE" : "" }));
    },
    sumColumns: ["outstanding_qty"],
  },
  {
    key: "vendor-performance", title: "Vendor Performance Report", description: "Fulfillment rate, on-time rate, lead time dan outstanding per vendor (per UOM).",
    filters: ["date"],
    columns: [{ key: "vendor_code", label: "Vendor" }, { key: "uom", label: "UOM" }, { key: "total_fillup", label: "Total FU", type: "int" }, { key: "requested_qty", label: "Requested (net)", type: "qty" },
      { key: "received_qty", label: "Received", type: "qty" }, { key: "outstanding_qty", label: "Outstanding", type: "qty" }, { key: "rejected_qty", label: "Rejected", type: "qty" },
      { key: "fulfillment_rate", label: "Fulfillment %", type: "pct" }, { key: "ontime_rate", label: "On-Time %", type: "pct" }, { key: "avg_lead_time_days", label: "Avg Lead Time (d)", type: "qty" },
      { key: "overdue_lines", label: "Overdue Lines", type: "int" }, { key: "partial_deliveries", label: "Partial Deliv.", type: "int" }, { key: "container_outstanding", label: "Container Outst.", type: "int" }],
    fetch: (sb, f) => rpc<Row>(sb, "get_vendor_performance", { p_from: f.from, p_to: f.to }),
  },
  ...(["IBC", "GREASE_TANK"] as const).map((t): ReportDef => ({
    key: t === "IBC" ? "ibc" : "grease-tank", title: t === "IBC" ? "IBC Outstanding Report" : "Grease Tank Outstanding Report",
    description: "Container yang belum kembali ke vendor, lokasi terkini, aging dan DN terakhir.", filters: [],
    columns: [{ key: "serial_no", label: "Nomor", width: 16 }, { key: "vendor_name", label: "Vendor" }, { key: "status", label: "Status", type: "status", width: 16 }, { key: "location_name", label: "Lokasi", width: 22 },
      { key: "content_status", label: "Isi" }, { key: "physical_condition", label: "Kondisi" }, { key: "last_received_at", label: "Last Receiving", type: "datetime", width: 18 },
      { key: "days_outstanding", label: "Days Outst.", type: "int" }, { key: "bucket", label: "Aging" }, { key: "expected_return_date", label: "Expected Return", type: "date" }, { key: "last_dn_no", label: "Last DN", width: 22 }],
    fetch: async (sb) => (await rpc<Row>(sb, "get_container_aging", {})).filter((r) => r.container_type === t),
  })),
  {
    key: "mr", title: "Material Request Report", description: "MR otomatis dari issuing, status approval.", filters: ["date", "department"],
    columns: [{ key: "mr_no", label: "MR No", width: 22 }, { key: "request_date", label: "Date", type: "date" }, { key: "issuing_no", label: "Issuing No", width: 22 }, { key: "department", label: "Department" },
      { key: "requester_name", label: "Requester" }, { key: "equipment_no", label: "Equipment" }, { key: "status", label: "Status", type: "status" }, { key: "approved_by", label: "Approved By" }],
    fetch: async (sb, f) => {
      const rows = await all<Row>((a, b) => {
        let q = sb.from("material_requests").select("mr_no, request_date, requester_name, equipment_no, status, approved_by, department_id, departments(name), issuing_headers(issuing_no)")
          .gte("request_date", f.from).lte("request_date", f.to).order("request_date", { ascending: false }).range(a, b);
        if (f.department) q = q.eq("department_id", f.department);
        return q;
      });
      return rows.map((r) => ({ ...r, department: (r.departments as Row)?.name, issuing_no: (r.issuing_headers as Row)?.issuing_no }));
    },
  },
  {
    key: "transfer", title: "Transfer Report", description: "Transfer WH05 ke Lube Station: dispatch, receipt, discrepancy.", filters: ["date", "material"],
    columns: [{ key: "transfer_no", label: "Transfer No", width: 22 }, { key: "transfer_date", label: "Date", type: "datetime", width: 18 }, { key: "lube_station", label: "Lube Station", width: 20 },
      { key: "status", label: "Status", type: "status" }, { key: "material_code", label: "Material", width: 16 }, { key: "description", label: "Description", width: 30 }, { key: "qty", label: "Dispatched", type: "qty" },
      { key: "received_qty", label: "Received", type: "qty" }, { key: "reconciled_qty", label: "Reconciled", type: "qty" }, { key: "uom", label: "UOM" }],
    fetch: async (sb, f) => {
      const rows = await all<Row>((a, b) => {
        let q = sb.from("transfer_items").select("qty, received_qty, reconciled_qty, uom, material_id, materials(material_code, description), transfer_headers!inner(transfer_no, transfer_date, status, lube_stations(name))")
          .gte("transfer_headers.transfer_date", `${f.from}T00:00:00+08:00`).lte("transfer_headers.transfer_date", `${f.to}T23:59:59+08:00`).range(a, b);
        if (f.material) q = q.eq("material_id", f.material);
        return q;
      });
      return rows.map((r) => { const h = r.transfer_headers as Row; const m = r.materials as Row;
        return { ...h, lube_station: (h.lube_stations as Row)?.name, material_code: m?.material_code, description: m?.description, qty: r.qty, received_qty: r.received_qty, reconciled_qty: r.reconciled_qty, uom: r.uom }; });
    },
    sumColumns: ["qty", "received_qty"],
  },
  {
    key: "adjustment", title: "Stock Adjustment Report", description: "Adjustment in/out (manual, opname, discrepancy) beserta approval.", filters: ["date", "material"],
    columns: [{ key: "adjustment_no", label: "Adjustment No", width: 22 }, { key: "adjusted_at", label: "Date", type: "datetime", width: 18 }, { key: "material_code", label: "Material", width: 16 },
      { key: "description", label: "Description", width: 30 }, { key: "direction", label: "In/Out" }, { key: "qty", label: "Qty", type: "qty" }, { key: "uom", label: "UOM" }, { key: "source", label: "Source" },
      { key: "reason", label: "Reason", width: 30 }, { key: "status", label: "Status", type: "status" }],
    fetch: async (sb, f) => {
      const rows = await all<Row>((a, b) => {
        let q = sb.from("stock_adjustments").select("adjustment_no, adjusted_at, direction, qty, source, reason, status, material_id, materials(material_code, description, base_uom)")
          .gte("adjusted_at", `${f.from}T00:00:00+08:00`).lte("adjusted_at", `${f.to}T23:59:59+08:00`).order("adjusted_at", { ascending: false }).range(a, b);
        if (f.material) q = q.eq("material_id", f.material);
        return q;
      });
      return rows.map((r) => { const m = r.materials as Row; return { ...r, material_code: m?.material_code, description: m?.description, uom: m?.base_uom }; });
    },
    sumColumns: ["qty"],
  },
  {
    key: "movements", title: "Stock Movement Report", description: "Ledger lengkap seluruh pergerakan stok (append-only).", filters: ["date", "material", "location"],
    columns: [{ key: "occurred_at", label: "Date/Time", type: "datetime", width: 18 }, { key: "operational_date", label: "Op. Date", type: "date" }, { key: "shift_no", label: "Shift", type: "int" },
      { key: "location", label: "Location", width: 20 }, { key: "material_code", label: "Material", width: 16 }, { key: "movement_type", label: "Type", width: 16 }, { key: "signed_qty", label: "Qty (+/-)", type: "qty" },
      { key: "balance_after", label: "Balance After", type: "qty" }, { key: "uom", label: "UOM" }, { key: "ref_no", label: "Reference", width: 22 }, { key: "notes", label: "Notes", width: 24 }],
    fetch: async (sb, f) => {
      const rows = await all<Row>((a, b) => {
        let q = sb.from("stock_movements").select("occurred_at, operational_date, shift_no, movement_type, signed_qty, balance_after, ref_no, ref_type, notes, material_id, location_id, materials(material_code, base_uom), locations(name)")
          .gte("operational_date", f.from).lte("operational_date", f.to).order("occurred_at", { ascending: false }).range(a, b);
        if (f.material) q = q.eq("material_id", f.material);
        if (f.location) q = q.eq("location_id", f.location);
        if (f.type) q = q.eq("ref_type", f.type);
        if (f.q) q = q.ilike("ref_no", like(f.q)!);
        return q;
      });
      return rows.map((r) => ({ ...r, material_code: (r.materials as Row)?.material_code, uom: (r.materials as Row)?.base_uom, location: (r.locations as Row)?.name }));
    },
  },
];

export function getReport(key: string) { return REPORTS.find((r) => r.key === key) ?? null; }

export function parseFilters(sp: URLSearchParams | Record<string, string | string[] | undefined>): ReportFilters {
  const g = (k: string) => (sp instanceof URLSearchParams ? sp.get(k) : (Array.isArray(sp[k]) ? (sp[k] as string[])[0] : (sp[k] as string | undefined))) ?? "";
  const D = /^\d{4}-\d{2}-\d{2}$/; const U = /^[0-9a-f-]{36}$/i;
  const id = (k: string) => (U.test(g(k)) ? g(k) : null);
  return {
    from: D.test(g("from")) ? g("from") : todayWita(-29), to: D.test(g("to")) ? g("to") : todayWita(),
    material: id("material"), vendor: id("vendor"), department: id("department"), location: id("location"),
    q: g("q").slice(0, 60) || null, type: /^[A-Z_]+$/.test(g("type")) ? g("type") : null, status: /^[A-Z_]+$/.test(g("status")) ? g("status") : null,
  };
}
