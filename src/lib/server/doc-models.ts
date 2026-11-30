import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DocModel, TemplateConfig } from "./pdf/documents";
import { fmtDate, fmtDateTime, fmtQty } from "@/lib/utils";

type R = Record<string, unknown>;
const t = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export async function loadTemplate(sb: SupabaseClient, type: "MR" | "DN" | "FU" | "TF"): Promise<TemplateConfig> {
  const { data } = await sb.from("document_templates").select("config").eq("doc_type", type).eq("is_active", true).maybeSingle();
  return (data?.config ?? {}) as TemplateConfig;
}

/** Map business records to a neutral document model (one function per document type). */
export async function buildDocModel(sb: SupabaseClient, type: "MR" | "DN" | "FU" | "TF", id: string): Promise<DocModel | null> {
  if (type === "MR") {
    const { data: h } = await sb.from("material_requests").select("*, departments(name), issuing_headers(issuing_no, issued_at, destination_text, work_order_no), material_request_items(line_no, qty, uom, materials(material_code, description))").eq("id", id).maybeSingle();
    if (!h) return null;
    const iss = h.issuing_headers as R;
    return {
      docNo: h.mr_no, status: h.status,
      headerFields: [["Request Date", fmtDate(h.request_date)], ["Issuing No", t(iss?.issuing_no)], ["Department", t((h.departments as R)?.name)], ["Requester", t(h.requester_name)],
        ["Cost Center", t(h.cost_center)], ["Equipment", t(h.equipment_no)], ["Work Order", t(iss?.work_order_no)], ["Purpose", t(h.purpose)], ["Warehouse", "WH05"], ["Destination", t(iss?.destination_text)]],
      columns: [{ label: "No", width: 5 }, { label: "Material Code", width: 18 }, { label: "Description", width: 50 }, { label: "Qty", width: 14, align: "right" }, { label: "UOM", width: 8 }],
      rows: ((h.material_request_items as R[]) ?? []).sort((a, b) => Number(a.line_no) - Number(b.line_no)).map((i) => [t(i.line_no), t((i.materials as R)?.material_code), t((i.materials as R)?.description), fmtQty(i.qty as number), t(i.uom)]),
      notes: [h.prepared_by && `Prepared: ${h.prepared_by}`, h.checked_by && `Checked: ${h.checked_by}`, h.approved_by && `Approved: ${h.approved_by}`, h.void_reason && `VOID: ${h.void_reason}`].filter(Boolean).join(" · "),
    };
  }
  if (type === "DN") {
    const { data: h } = await sb.from("delivery_notes").select("*, vendors(name), origin:locations!delivery_notes_origin_location_id_fkey(name), dest:locations!delivery_notes_destination_location_id_fkey(name), delivery_note_items(line_no, content_status, physical_condition, quantity, remarks, containers(container_type, serial_no, capacity, uom))").eq("id", id).maybeSingle();
    if (!h) return null;
    return {
      docNo: h.dn_no, status: h.status,
      headerFields: [["Date", fmtDateTime(h.dn_date)], ["Movement", t(h.movement_type)], ["Vendor", t((h.vendors as R)?.name)], ["Reference", t(h.ref_no)], ["Origin", t((h.origin as R)?.name)], ["Destination", t((h.dest as R)?.name)],
        ["Vehicle", t(h.vehicle_no)], ["Driver", t(h.driver_name)], ["Sender", t(h.sender_name)], ["Receiver", t(h.receiver_name)]],
      columns: [{ label: "No", width: 5 }, { label: "Type", width: 12 }, { label: "Nomor IBC / GT", width: 22 }, { label: "Capacity", width: 14, align: "right" }, { label: "Content", width: 12 }, { label: "Condition", width: 14 }, { label: "Remarks", width: 21 }],
      rows: ((h.delivery_note_items as R[]) ?? []).map((i) => { const c = i.containers as R; return [t(i.line_no), c?.container_type === "IBC" ? "IBC" : "Grease Tank", t(c?.serial_no), c?.capacity ? fmtQty(c.capacity as number, c.uom as string) : "", t(i.content_status), t(i.physical_condition), t(i.remarks)]; }),
      notes: t(h.notes),
    };
  }
  if (type === "FU") {
    const { data: h } = await sb.from("fillup_headers").select("*, vendors(name, pic_name), fillup_items(line_no, requested_qty, uom, packaging, required_date, notes, materials(material_code, description))").eq("id", id).maybeSingle();
    if (!h) return null;
    return {
      docNo: h.fillup_no ?? "DRAFT", status: h.status,
      headerFields: [["Request Date", fmtDate(h.request_date)], ["Vendor", t((h.vendors as R)?.name)], ["Vendor PIC", t((h.vendors as R)?.pic_name)], ["Required ETA", fmtDate(h.eta_date)], ["Priority", t(h.priority)], ["Destination", "Warehouse WH05 · Jobsite BIB"]],
      columns: [{ label: "No", width: 5 }, { label: "Material Code", width: 17 }, { label: "Description", width: 40 }, { label: "Qty", width: 12, align: "right" }, { label: "UOM", width: 7 }, { label: "Packaging", width: 10 }, { label: "Required", width: 11 }],
      rows: ((h.fillup_items as R[]) ?? []).sort((a, b) => Number(a.line_no) - Number(b.line_no)).map((i) => [t(i.line_no), t((i.materials as R)?.material_code), t((i.materials as R)?.description), fmtQty(i.requested_qty as number), t(i.uom), t(i.packaging), fmtDate(i.required_date as string)]),
      notes: t(h.remarks),
    };
  }
  const { data: h } = await sb.from("transfer_headers").select("*, lube_stations(name), transfer_items(line_no, qty, received_qty, uom, packaging, notes, materials(material_code, description), containers(serial_no))").eq("id", id).maybeSingle();
  if (!h) return null;
  return {
    docNo: h.transfer_no, status: h.status,
    headerFields: [["Date", fmtDateTime(h.transfer_date)], ["Origin", "Warehouse WH05"], ["Destination", t((h.lube_stations as R)?.name)], ["Requester", t(h.requester_name)], ["Sender", t(h.sender_name)], ["Receiver", t(h.receiver_name)], ["Driver", t(h.driver_name)], ["Vehicle", t(h.vehicle_no)]],
    columns: [{ label: "No", width: 5 }, { label: "Material Code", width: 17 }, { label: "Description", width: 36 }, { label: "Qty", width: 11, align: "right" }, { label: "Received", width: 11, align: "right" }, { label: "UOM", width: 7 }, { label: "IBC/GT", width: 13 }],
    rows: ((h.transfer_items as R[]) ?? []).sort((a, b) => Number(a.line_no) - Number(b.line_no)).map((i) => [t(i.line_no), t((i.materials as R)?.material_code), t((i.materials as R)?.description), fmtQty(i.qty as number), fmtQty(i.received_qty as number), t(i.uom), t((i.containers as R)?.serial_no)]),
    notes: t(h.remarks),
  };
}
