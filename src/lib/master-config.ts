/** Master data definitions shared by UI (forms/tables) and server actions (whitelist + coercion). */
export type FieldType = "text" | "number" | "int" | "bool" | "select" | "email" | "emails" | "textarea";
export interface MasterField {
  name: string; label: string; type: FieldType; required?: boolean; options?: string; // options = lookup key
  table?: boolean; upper?: boolean; hint?: string; staticOptions?: { value: string; label: string }[];
}
export interface MasterDef { key: string; title: string; description: string; table: string; rpc?: string; orderBy: string; select?: string; fields: MasterField[]; importable?: boolean; codeField: string }

export const MASTERS: Record<string, MasterDef> = {
  materials: {
    key: "materials", title: "Material Master", description: "SAP material number, kategori, UOM, kemasan, batas stok dan vendor.", table: "materials", orderBy: "material_code", importable: true, codeField: "material_code",
    fields: [
      { name: "material_code", label: "Material Code (SAP)", type: "text", required: true, table: true, upper: true },
      { name: "description", label: "Description", type: "text", required: true, table: true },
      { name: "category_id", label: "Category", type: "select", options: "categories", table: true },
      { name: "brand", label: "Brand", type: "text" }, { name: "grade", label: "Grade / Spec", type: "text", table: true },
      { name: "base_uom", label: "Base UOM", type: "select", options: "uoms", required: true, table: true },
      { name: "packaging_type", label: "Packaging", type: "text", hint: "Drum, Pail, IBC, Bulk…" }, { name: "packaging_capacity", label: "Packaging capacity", type: "number" },
      { name: "preferred_vendor_id", label: "Preferred vendor", type: "select", options: "vendors", table: true }, { name: "alternative_vendor_id", label: "Alternative vendor", type: "select", options: "vendors" },
      { name: "min_stock", label: "Min stock", type: "number", table: true }, { name: "max_stock", label: "Max stock", type: "number", table: true },
      { name: "safety_stock", label: "Safety stock", type: "number", table: true }, { name: "reorder_point", label: "Reorder point", type: "number", table: true },
      { name: "lead_time_days", label: "Lead time (hari)", type: "int" }, { name: "storage_location", label: "Storage location / bin", type: "text" },
      { name: "is_active", label: "Active", type: "bool", table: true }, { name: "notes", label: "Notes", type: "textarea" },
    ],
  },
  vendors: {
    key: "vendors", title: "Vendor Master", description: "Kontak dan email resmi vendor (dipakai untuk email Fill Up). Jangan isi alamat fiktif.", table: "vendors", rpc: "upsert_vendor", orderBy: "code", importable: true, codeField: "code",
    fields: [
      { name: "code", label: "Vendor Code", type: "text", required: true, table: true, upper: true }, { name: "name", label: "Vendor Name", type: "text", required: true, table: true },
      { name: "pic_name", label: "PIC", type: "text", table: true }, { name: "primary_email", label: "Primary email", type: "email", table: true },
      { name: "additional_emails", label: "Additional emails", type: "emails", hint: "Pisahkan dengan koma" }, { name: "cc_emails", label: "CC emails", type: "emails", hint: "Pisahkan dengan koma" },
      { name: "phone", label: "Phone", type: "text", table: true }, { name: "lead_time_days", label: "Lead time (hari)", type: "int", table: true },
      { name: "address", label: "Address", type: "textarea" }, { name: "is_active", label: "Active", type: "bool", table: true }, { name: "notes", label: "Notes", type: "textarea" },
    ],
  },
  departments: {
    key: "departments", title: "Department", description: "Departemen peminta (issuing & MR).", table: "departments", orderBy: "code", importable: true, codeField: "code",
    fields: [{ name: "code", label: "Code", type: "text", required: true, table: true, upper: true }, { name: "name", label: "Name", type: "text", required: true, table: true },
      { name: "cost_center", label: "Cost center", type: "text", table: true }, { name: "is_active", label: "Active", type: "bool", table: true }],
  },
  "lube-stations": {
    key: "lube-stations", title: "Lube Station", description: "Lokasi tujuan transfer. Setiap lube station memiliki saldo stok sendiri.", table: "lube_stations", rpc: "upsert_lube_station", orderBy: "code", codeField: "code",
    fields: [{ name: "code", label: "Code", type: "text", required: true, table: true, upper: true }, { name: "name", label: "Name", type: "text", required: true, table: true },
      { name: "area", label: "Area", type: "text", table: true }, { name: "pic_name", label: "PIC", type: "text", table: true }, { name: "is_active", label: "Active", type: "bool", table: true }],
  },
  categories: {
    key: "categories", title: "Material Category", description: "Kategori material (dapat ditambah/diubah).", table: "material_categories", orderBy: "sort_order", codeField: "code",
    fields: [{ name: "code", label: "Code", type: "text", required: true, table: true, upper: true }, { name: "name", label: "Name", type: "text", required: true, table: true },
      { name: "stock_class", label: "Stock class", type: "select", required: true, table: true, staticOptions: ["OIL", "GREASE", "COOLANT", "OTHER"].map((v) => ({ value: v, label: v })) },
      { name: "sort_order", label: "Sort", type: "int", table: true }, { name: "is_active", label: "Active", type: "bool", table: true }],
  },
  locations: {
    key: "locations", title: "Warehouse & Location", description: "Lokasi stok & custody. Lube station dan vendor dibuat dari masing-masing master.", table: "locations", orderBy: "code", codeField: "code",
    fields: [{ name: "code", label: "Code", type: "text", required: true, table: true, upper: true }, { name: "name", label: "Name", type: "text", required: true, table: true },
      { name: "location_type", label: "Type", type: "select", required: true, table: true, staticOptions: ["WAREHOUSE", "OTHER"].map((v) => ({ value: v, label: v })), hint: "LUBE_STATION / VENDOR / IN_TRANSIT dikelola otomatis" },
      { name: "holds_stock", label: "Holds stock", type: "bool", table: true }, { name: "is_active", label: "Active", type: "bool", table: true }, { name: "notes", label: "Notes", type: "textarea" }],
  },
  containers: {
    key: "containers", title: "Container Master", description: "IBC & Grease Tank per nomor individual. Kombinasi vendor + tipe + nomor harus unik.", table: "containers", orderBy: "serial_no", importable: true, codeField: "serial_no",
    fields: [
      { name: "container_type", label: "Type", type: "select", required: true, table: true, staticOptions: [{ value: "IBC", label: "IBC" }, { value: "GREASE_TANK", label: "Grease Tank" }] },
      { name: "serial_no", label: "Nomor IBC / GT", type: "text", required: true, table: true, upper: true },
      { name: "owner_vendor_id", label: "Owner vendor", type: "select", options: "vendors", required: true, table: true },
      { name: "capacity", label: "Capacity", type: "number", table: true }, { name: "uom", label: "UOM", type: "select", options: "uoms", table: true },
      { name: "physical_condition", label: "Condition", type: "select", staticOptions: ["GOOD", "MINOR_DAMAGE", "DAMAGED"].map((v) => ({ value: v, label: v })), table: true },
      { name: "is_active", label: "Active", type: "bool", table: true }, { name: "notes", label: "Notes", type: "textarea" },
    ],
  },
};
