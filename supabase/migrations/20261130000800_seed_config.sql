-- =====================================================================
-- OILTRACK 0008 - Configuration seed (reference data only, no dummy transactions)
-- Vendor emails are intentionally empty: fill them in Vendor Master.
-- =====================================================================

insert into public.system_settings (key, value, description) values
  ('timezone', '"Asia/Makassar"', 'Zona waktu operasional (WITA)'),
  ('company_name', '"PT Putra Perkasa Abadi"', 'Nama perusahaan'),
  ('jobsite', '"Borneo Indobara (BIB)"', 'Jobsite'),
  ('department', '"Supply Chain Management (SCM)"', 'Departemen pengelola'),
  ('warehouse_code', '"WH05"', 'Kode gudang utama'),
  ('consumption_window_days', '30', 'Periode rolling rata-rata konsumsi harian (hari)'),
  ('aging_buckets', '[7, 14, 30]', 'Batas aging container (hari)'),
  ('container_return_days', '30', 'Default target pengembalian container setelah diterima (hari)'),
  ('fillup_due_soon_days', '2', 'Notifikasi Fill Up mendekati jatuh tempo (hari)'),
  ('email_auto_send_after_approval', 'false', 'Kirim email Fill Up otomatis setelah approval'),
  ('email_from', '""', 'Alamat pengirim email (harus domain terverifikasi di provider)'),
  ('email_subject_template', '"[FILL UP REQUEST] – WH05 PPA BIB – {FillUpNumber} – {VendorName}"', 'Template subject email Fill Up'),
  ('email_body_template', to_jsonb(E'Dear Team {VendorName},\n\nSehubungan dengan kebutuhan replenishment material oli dan grease di PT Putra Perkasa Abadi Jobsite BIB, bersama ini kami sampaikan Fill Up Request sesuai detail terlampir.\n\nMohon dapat dilakukan konfirmasi ketersediaan material dan estimasi jadwal pengiriman sesuai kebutuhan yang telah ditetapkan.\n\nTerima kasih atas perhatian dan kerja samanya.\n\nBest Regards,\nSCM Team\nPT Putra Perkasa Abadi – Jobsite BIB'::text), 'Template body email Fill Up'),
  ('transfer_creates_mr', 'false', 'Transfer ke Lube Station otomatis membuat MR terpisah')
on conflict (key) do nothing;

insert into public.roles (code, name, description, sort_order) values
  ('SUPER_ADMIN', 'Super Admin', 'Konfigurasi penuh, user, master data, audit', 1),
  ('SUPERVISOR', 'Supervisor / Group Leader', 'Approval Fill Up, adjustment, reversal, transfer, shift', 2),
  ('OPERATOR', 'Warehouse Operator', 'Receiving, issuing, transfer, DN, stock opname', 3),
  ('SUPPLY_PIC', 'Supply / Purchasing PIC', 'Fill Up, outstanding, email vendor, konfirmasi vendor', 4),
  ('LUBE_PIC', 'Lube Station PIC', 'Konfirmasi penerimaan transfer & container di lokasi', 5),
  ('VIEWER', 'Management / Viewer', 'Read only dashboard, monitoring, report', 6)
on conflict (code) do nothing;

insert into public.uoms (code, name, dimension) values
  ('L', 'Liter', 'VOLUME'), ('KG', 'Kilogram', 'MASS'), ('DRUM', 'Drum', 'COUNT'), ('PAIL', 'Pail', 'COUNT'),
  ('IBC', 'IBC', 'COUNT'), ('CAN', 'Can', 'COUNT'), ('PCS', 'Pieces', 'COUNT')
on conflict (code) do nothing;

insert into public.material_categories (code, name, stock_class, sort_order) values
  ('ENGINE_OIL', 'Engine Oil', 'OIL', 1), ('HYDRAULIC_OIL', 'Hydraulic Oil', 'OIL', 2),
  ('TRANSMISSION_OIL', 'Transmission Oil', 'OIL', 3), ('GEAR_OIL', 'Gear Oil', 'OIL', 4),
  ('FINAL_DRIVE_OIL', 'Final Drive Oil', 'OIL', 5), ('GREASE', 'Grease', 'GREASE', 6),
  ('COOLANT', 'Coolant', 'COOLANT', 7), ('OTHER', 'Other Lubricants', 'OTHER', 8)
on conflict (code) do nothing;

insert into public.shift_definitions (shift_no, name, start_time, end_time) values
  (1, 'Shift 1', '06:00', '18:00'), (2, 'Shift 2', '18:00', '06:00')
on conflict (shift_no) do nothing;

insert into public.document_types (code, name, prefix) values
  ('RCV', 'Receiving', 'RCV'), ('ISS', 'Issuing', 'ISS'), ('FU', 'Fill Up', 'FU'), ('DN', 'Delivery Note', 'DN'),
  ('MR', 'Material Request', 'MR'), ('TF', 'Stock Transfer', 'TF'), ('SO', 'Stock Opname', 'SO'), ('ADJ', 'Adjustment', 'ADJ')
on conflict (code) do nothing;

-- Locations & warehouse WH05
insert into public.locations (code, name, location_type) values
  ('WH05', 'Warehouse WH05 - BIB', 'WAREHOUSE'),
  ('WH05-TRANSIT', 'WH05 In Transit', 'IN_TRANSIT')
on conflict (code) do nothing;

insert into public.warehouses (code, name, location_id, in_transit_location_id, company, jobsite)
select 'WH05', 'Warehouse WH05', (select id from public.locations where code = 'WH05'),
       (select id from public.locations where code = 'WH05-TRANSIT'), 'PT Putra Perkasa Abadi', 'Borneo Indobara (BIB)'
on conflict (code) do nothing;

-- Vendors (names from requirement). Emails left empty on purpose.
with v(code, name) as (values ('SEFAS','SEFAS'), ('PPN','PPN'), ('UT','UT'), ('SWI','SWI'), ('EON','EON'))
, loc as (
  insert into public.locations (code, name, location_type, holds_stock)
  select 'VENDOR-' || code, 'Vendor ' || name, 'VENDOR', false from v
  on conflict (code) do update set name = excluded.name
  returning id, code
)
insert into public.vendors (code, name, location_id)
select v.code, v.name, loc.id from v join loc on loc.code = 'VENDOR-' || v.code
on conflict (code) do nothing;

-- Provisional document templates (clearly labelled DRAFT TEMPLATE)
insert into public.document_templates (doc_type, name, is_official, config) values
  ('MR', 'Material Request - Draft Template', false, '{"title":"MATERIAL REQUEST","watermark":"DRAFT TEMPLATE","signatures":["Prepared By","Checked By","Approved By"],"footer":"Dokumen internal OILTRACK — bukan dokumen SAP."}'),
  ('DN', 'Delivery Note - Draft Template', false, '{"title":"DELIVERY NOTE","watermark":"DRAFT TEMPLATE","signatures":["Sender","Driver","Receiver"],"footer":"Container movement IBC / Grease Tank."}'),
  ('FU', 'Fill Up Request - Draft Template', false, '{"title":"FILL UP REQUEST","watermark":"DRAFT TEMPLATE","signatures":["Requested By","Approved By"],"footer":"Mohon konfirmasi ketersediaan dan jadwal pengiriman."}'),
  ('TF', 'Transfer Form - Draft Template', false, '{"title":"STOCK TRANSFER FORM","watermark":"DRAFT TEMPLATE","signatures":["Sender","Driver","Receiver"],"footer":"Transfer internal WH05 ke Lube Station — bukan konsumsi."}')
on conflict do nothing;
