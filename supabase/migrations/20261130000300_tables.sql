-- =====================================================================
-- OILTRACK 0003 - Transaction, supply, container and document tables
-- Writes happen only through SECURITY DEFINER functions (see 0004/0005).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Fill Up / ReStock
-- status: workflow;  approval & email & fulfillment kept separate
-- ---------------------------------------------------------------------
create table public.fillup_headers (
  id              uuid primary key default gen_random_uuid(),
  fillup_no       text unique,                -- assigned on submit
  idempotency_key uuid unique,
  request_date    date not null default (now() at time zone app.tz())::date,
  vendor_id       uuid not null references public.vendors(id),
  warehouse_id    uuid not null references public.warehouses(id),
  eta_date        date,
  priority        text not null default 'NORMAL' check (priority in ('LOW','NORMAL','HIGH','URGENT')),
  status          text not null default 'DRAFT' check (status in (
                    'DRAFT','PENDING_APPROVAL','APPROVED','SENT_TO_VENDOR','CONFIRMED','IN_TRANSIT',
                    'PARTIAL_RECEIVED','FULLY_RECEIVED','CLOSED','REJECTED','CANCELLED','ON_HOLD')),
  status_before_hold text,
  approval_status text not null default 'NOT_SUBMITTED' check (approval_status in ('NOT_SUBMITTED','PENDING','APPROVED','REJECTED')),
  email_status    text not null default 'NOT_SENT' check (email_status in ('NOT_SENT','QUEUED','SENT','DELIVERED','FAILED')),
  fulfillment_status text not null default 'NONE' check (fulfillment_status in ('NONE','PARTIAL','FULL')),
  requester_id    uuid references public.profiles(id),
  approver_id     uuid references public.profiles(id),
  approved_at     timestamptz,
  sent_at         timestamptz,
  vendor_confirmed_at timestamptz,
  remarks         text,
  created_by      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index fillup_headers_vendor_idx on public.fillup_headers (vendor_id, status);

create table public.fillup_items (
  id              uuid primary key default gen_random_uuid(),
  fillup_id       uuid not null references public.fillup_headers(id) on delete cascade,
  line_no         int not null,
  material_id     uuid not null references public.materials(id),
  uom             text not null references public.uoms(code),
  packaging       text,
  stock_at_request numeric(18,3),
  safety_stock_at_request numeric(18,3),
  avg_daily_consumption numeric(18,3),
  existing_outstanding numeric(18,3),
  suggested_qty   numeric(18,3),
  requested_qty   numeric(18,3) not null check (requested_qty > 0),
  received_qty    numeric(18,3) not null default 0 check (received_qty >= 0),  -- accepted only
  rejected_qty    numeric(18,3) not null default 0 check (rejected_qty >= 0),
  cancelled_qty   numeric(18,3) not null default 0 check (cancelled_qty >= 0),
  required_date   date,
  fully_received_at timestamptz,
  notes           text,
  unique (fillup_id, line_no),
  unique (fillup_id, material_id),
  constraint fillup_items_qty_chk check (received_qty + cancelled_qty <= requested_qty)
);
create index fillup_items_material_idx on public.fillup_items (material_id);

create table public.fillup_status_history (
  id          uuid primary key default gen_random_uuid(),
  fillup_id   uuid not null references public.fillup_headers(id) on delete cascade,
  from_status text,
  to_status   text not null,
  note        text,
  actor_id    uuid,
  created_at  timestamptz not null default now()
);

create table public.vendor_confirmations (
  id            uuid primary key default gen_random_uuid(),
  fillup_id     uuid not null references public.fillup_headers(id) on delete cascade,
  confirmed_eta date,
  confirmed_by_vendor text,
  channel       text,        -- EMAIL, PHONE, WHATSAPP
  note          text,
  recorded_by   uuid,
  created_at    timestamptz not null default now()
);

create table public.email_outbox (
  id              uuid primary key default gen_random_uuid(),
  idempotency_key text not null unique,
  fillup_id       uuid references public.fillup_headers(id),
  to_emails       text[] not null,
  cc_emails       text[] not null default '{}',
  subject         text not null,
  body_text       text not null,
  attachments     jsonb not null default '[]'::jsonb,
  status          text not null default 'PENDING' check (status in ('PENDING','SENDING','SENT','DELIVERED','FAILED')),
  provider        text,
  provider_message_id text,
  error_message   text,
  retry_count     int not null default 0,
  sent_by         uuid,
  sent_at         timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index email_outbox_fillup_idx on public.email_outbox (fillup_id, created_at desc);

create table public.email_logs (
  id          uuid primary key default gen_random_uuid(),
  outbox_id   uuid not null references public.email_outbox(id) on delete cascade,
  event       text not null,   -- ATTEMPT, SENT, FAILED, DELIVERED, BOUNCED
  detail      jsonb,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Containers (IBC / Grease Tank)
-- ---------------------------------------------------------------------
create table public.containers (
  id              uuid primary key default gen_random_uuid(),
  container_type  text not null check (container_type in ('IBC','GREASE_TANK')),
  serial_no       text not null,
  owner_vendor_id uuid not null references public.vendors(id),
  capacity        numeric(18,3) check (capacity is null or capacity > 0),
  uom             text references public.uoms(code),
  current_location_id uuid references public.locations(id),
  content_status  text not null default 'EMPTY' check (content_status in ('FULL','PARTIAL','EMPTY')),
  content_material_id uuid references public.materials(id),
  physical_condition text not null default 'GOOD' check (physical_condition in ('GOOD','MINOR_DAMAGE','DAMAGED')),
  current_custody text,
  status          text not null default 'AT_VENDOR' check (status in (
                    'AT_VENDOR','IN_TRANSIT','AT_WH05','AT_LUBE_STATION','READY_TO_RETURN','RETURNED','DAMAGED','MISSING')),
  last_received_at timestamptz,
  expected_return_date date,
  last_movement_at timestamptz,
  last_dn_id      uuid,
  qr_token        uuid not null default gen_random_uuid() unique,
  is_active       boolean not null default true,
  notes           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (owner_vendor_id, container_type, serial_no)
);
create index containers_status_idx on public.containers (status);

create table public.container_movements (
  id              uuid primary key default gen_random_uuid(),
  container_id    uuid not null references public.containers(id),
  moved_at        timestamptz not null default now(),
  movement_kind   text not null check (movement_kind in ('VENDOR_TO_WH','WH_TO_LUBE','LUBE_TO_WH','WH_TO_VENDOR','OTHER')),
  from_location_id uuid references public.locations(id),
  to_location_id  uuid references public.locations(id),
  from_status     text,
  to_status       text not null,
  content_status  text,
  physical_condition text,
  custody         text,
  ref_type        text,      -- DN, RECEIVING, TRANSFER
  ref_id          uuid,
  ref_no          text,
  notes           text,
  created_by      uuid
);
create index container_movements_container_idx on public.container_movements (container_id, moved_at desc);

-- ---------------------------------------------------------------------
-- Receiving
-- ---------------------------------------------------------------------
create table public.receiving_headers (
  id              uuid primary key default gen_random_uuid(),
  receiving_no    text not null unique,
  idempotency_key uuid not null unique,
  received_at     timestamptz not null default now(),
  operational_date date not null,
  shift_no        smallint not null,
  vendor_id       uuid not null references public.vendors(id),
  warehouse_id    uuid not null references public.warehouses(id),
  vendor_do_no    text not null,
  po_no           text,
  vehicle_no      text,
  driver_name     text,
  receiver_id     uuid references public.profiles(id),
  receiver_name   text,
  remarks         text,
  status          text not null default 'POSTED' check (status in ('POSTED','REVERSED')),
  reversed_at     timestamptz,
  reversed_by     uuid,
  reversal_reason text,
  created_by      uuid,
  created_at      timestamptz not null default now()
);
create index receiving_headers_vendor_do_idx on public.receiving_headers (vendor_id, lower(vendor_do_no));
create index receiving_headers_date_idx on public.receiving_headers (operational_date desc);

create table public.receiving_items (
  id              uuid primary key default gen_random_uuid(),
  receiving_id    uuid not null references public.receiving_headers(id) on delete cascade,
  line_no         int not null,
  material_id     uuid not null references public.materials(id),
  received_qty    numeric(18,3) not null check (received_qty >= 0),
  accepted_qty    numeric(18,3) not null check (accepted_qty >= 0),
  rejected_qty    numeric(18,3) not null default 0 check (rejected_qty >= 0),
  uom             text not null references public.uoms(code),
  packaging_type  text,
  packaging_count numeric(18,3),
  container_id    uuid references public.containers(id),
  batch_no        text,
  non_fillup_reason text,
  notes           text,
  unique (receiving_id, line_no),
  constraint receiving_items_qty_chk check (accepted_qty + rejected_qty = received_qty and accepted_qty + rejected_qty > 0)
);

create table public.fillup_receiving_allocations (
  id                uuid primary key default gen_random_uuid(),
  receiving_item_id uuid not null references public.receiving_items(id) on delete cascade,
  fillup_item_id    uuid not null references public.fillup_items(id),
  qty               numeric(18,3) not null check (qty > 0),
  is_reversed       boolean not null default false,
  created_at        timestamptz not null default now(),
  unique (receiving_item_id, fillup_item_id)
);
create index fillup_alloc_item_idx on public.fillup_receiving_allocations (fillup_item_id);

-- ---------------------------------------------------------------------
-- Issuing
-- ---------------------------------------------------------------------
create table public.issuing_headers (
  id              uuid primary key default gen_random_uuid(),
  issuing_no      text not null unique,
  idempotency_key uuid not null unique,
  issued_at       timestamptz not null default now(),
  operational_date date not null,
  shift_no        smallint not null,
  warehouse_id    uuid not null references public.warehouses(id),
  department_id   uuid not null references public.departments(id),
  destination_location_id uuid references public.locations(id),
  destination_text text,
  requester_name  text not null,
  employee_id     text,
  equipment_no    text,
  cost_center     text,
  work_order_no   text,
  pic_id          uuid references public.profiles(id),
  pic_name        text,
  purpose         text,
  remarks         text,
  status          text not null default 'POSTED' check (status in ('POSTED','REVERSED')),
  reversed_at     timestamptz,
  reversed_by     uuid,
  reversal_reason text,
  created_by      uuid,
  created_at      timestamptz not null default now()
);
create index issuing_headers_date_idx on public.issuing_headers (operational_date desc);

create table public.issuing_items (
  id              uuid primary key default gen_random_uuid(),
  issuing_id      uuid not null references public.issuing_headers(id) on delete cascade,
  line_no         int not null,
  material_id     uuid not null references public.materials(id),
  stock_before    numeric(18,3) not null,
  requested_qty   numeric(18,3) not null check (requested_qty > 0),
  issued_qty      numeric(18,3) not null check (issued_qty > 0),
  uom             text not null references public.uoms(code),
  packaging       text,
  notes           text,
  unique (issuing_id, line_no)
);

-- ---------------------------------------------------------------------
-- Transfer WH05 -> Lube Station
-- ---------------------------------------------------------------------
create table public.transfer_headers (
  id              uuid primary key default gen_random_uuid(),
  transfer_no     text not null unique,
  idempotency_key uuid not null unique,
  transfer_date   timestamptz not null default now(),
  warehouse_id    uuid not null references public.warehouses(id),
  origin_location_id uuid not null references public.locations(id),
  transit_location_id uuid not null references public.locations(id),
  destination_lube_station_id uuid not null references public.lube_stations(id),
  destination_location_id uuid not null references public.locations(id),
  status          text not null default 'DRAFT' check (status in (
                    'DRAFT','APPROVED','DISPATCHED','IN_TRANSIT','PARTIAL_RECEIVED','RECEIVED','COMPLETED','CANCELLED')),
  has_discrepancy boolean not null default false,
  requester_name  text,
  sender_name     text,
  receiver_name   text,
  driver_name     text,
  vehicle_no      text,
  remarks         text,
  approved_by     uuid, approved_at timestamptz,
  dispatched_by   uuid, dispatched_at timestamptz,
  completed_at    timestamptz,
  dn_id           uuid,
  created_by      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table public.transfer_items (
  id              uuid primary key default gen_random_uuid(),
  transfer_id     uuid not null references public.transfer_headers(id) on delete cascade,
  line_no         int not null,
  material_id     uuid not null references public.materials(id),
  qty             numeric(18,3) not null check (qty > 0),
  received_qty    numeric(18,3) not null default 0 check (received_qty >= 0),
  reconciled_qty  numeric(18,3) not null default 0 check (reconciled_qty >= 0),  -- discrepancy settled
  uom             text not null references public.uoms(code),
  packaging       text,
  container_id    uuid references public.containers(id),
  notes           text,
  unique (transfer_id, line_no),
  constraint transfer_items_qty_chk check (received_qty + reconciled_qty <= qty)
);

create table public.transfer_receipts (
  id              uuid primary key default gen_random_uuid(),
  transfer_id     uuid not null references public.transfer_headers(id) on delete cascade,
  transfer_item_id uuid not null references public.transfer_items(id),
  received_qty    numeric(18,3) not null check (received_qty > 0),
  idempotency_key uuid not null,
  received_at     timestamptz not null default now(),
  received_by     uuid,
  receiver_name   text,
  notes           text,
  unique (idempotency_key, transfer_item_id)
);

create table public.transfer_discrepancies (
  id              uuid primary key default gen_random_uuid(),
  transfer_item_id uuid not null references public.transfer_items(id),
  qty             numeric(18,3) not null check (qty > 0),
  resolution      text not null check (resolution in ('RETURN_TO_ORIGIN','WRITE_OFF')),
  reason          text not null,
  approved_by     uuid,
  created_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Stock Opname & Adjustment
-- ---------------------------------------------------------------------
create table public.stock_opnames (
  id              uuid primary key default gen_random_uuid(),
  opname_no       text not null unique,
  idempotency_key uuid not null unique,
  counted_at      timestamptz not null default now(),
  location_id     uuid not null references public.locations(id),
  status          text not null default 'SUBMITTED' check (status in ('SUBMITTED','APPROVED','REJECTED')),
  pic_id          uuid references public.profiles(id),
  pic_name        text,
  approver_id     uuid,
  approved_at     timestamptz,
  notes           text,
  created_by      uuid,
  created_at      timestamptz not null default now()
);

create table public.stock_opname_items (
  id              uuid primary key default gen_random_uuid(),
  opname_id       uuid not null references public.stock_opnames(id) on delete cascade,
  material_id     uuid not null references public.materials(id),
  system_qty      numeric(18,3) not null,
  physical_qty    numeric(18,3) not null check (physical_qty >= 0),
  variance_qty    numeric(18,3) generated always as (physical_qty - system_qty) stored,
  reason          text,
  unique (opname_id, material_id)
);

create table public.stock_adjustments (
  id              uuid primary key default gen_random_uuid(),
  adjustment_no   text not null unique,
  idempotency_key uuid not null unique,
  adjusted_at     timestamptz not null default now(),
  location_id     uuid not null references public.locations(id),
  material_id     uuid not null references public.materials(id),
  direction       text not null check (direction in ('IN','OUT')),
  qty             numeric(18,3) not null check (qty > 0),
  reason          text not null,
  source          text not null default 'MANUAL' check (source in ('MANUAL','OPNAME','TRANSFER_DISCREPANCY','OPENING')),
  opname_id       uuid references public.stock_opnames(id),
  status          text not null default 'PENDING_APPROVAL' check (status in ('PENDING_APPROVAL','POSTED','REJECTED')),
  requested_by    uuid,
  approved_by     uuid,
  approved_at     timestamptz,
  created_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Delivery Note
-- ---------------------------------------------------------------------
create table public.delivery_notes (
  id              uuid primary key default gen_random_uuid(),
  dn_no           text not null unique,
  idempotency_key uuid not null unique,
  dn_date         timestamptz not null default now(),
  movement_type   text not null check (movement_type in ('IN','OUT','TRANSFER')),
  vendor_id       uuid references public.vendors(id),
  origin_location_id uuid references public.locations(id),
  destination_location_id uuid references public.locations(id),
  vehicle_no      text,
  driver_name     text,
  sender_name     text,
  receiver_name   text,
  ref_type        text,
  ref_id          uuid,
  ref_no          text,
  status          text not null default 'DRAFT' check (status in ('DRAFT','ISSUED','IN_TRANSIT','RECEIVED','COMPLETED','CANCELLED')),
  notes           text,
  confirmed_by    uuid,
  confirmed_at    timestamptz,
  created_by      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table public.delivery_note_items (
  id              uuid primary key default gen_random_uuid(),
  dn_id           uuid not null references public.delivery_notes(id) on delete cascade,
  line_no         int not null,
  container_id    uuid not null references public.containers(id),
  content_status  text not null check (content_status in ('FULL','PARTIAL','EMPTY')),
  physical_condition text not null default 'GOOD' check (physical_condition in ('GOOD','MINOR_DAMAGE','DAMAGED')),
  quantity        numeric(18,3),
  remarks         text,
  unique (dn_id, line_no),
  unique (dn_id, container_id)
);

-- ---------------------------------------------------------------------
-- Documents
-- ---------------------------------------------------------------------
create table public.material_requests (
  id              uuid primary key default gen_random_uuid(),
  mr_no           text not null unique,
  issuing_id      uuid not null unique references public.issuing_headers(id),   -- one MR per issuing
  request_date    date not null,
  department_id   uuid references public.departments(id),
  requester_name  text,
  warehouse_id    uuid references public.warehouses(id),
  cost_center     text,
  equipment_no    text,
  purpose         text,
  prepared_by     text,
  checked_by      text,
  approved_by     text,
  status          text not null default 'GENERATED' check (status in ('DRAFT','GENERATED','PENDING_APPROVAL','APPROVED','VOIDED')),
  void_reason     text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table public.material_request_items (
  id              uuid primary key default gen_random_uuid(),
  mr_id           uuid not null references public.material_requests(id) on delete cascade,
  line_no         int not null,
  material_id     uuid not null references public.materials(id),
  qty             numeric(18,3) not null check (qty > 0),
  uom             text not null references public.uoms(code),
  unique (mr_id, line_no)
);

create table public.transfer_documents (
  id              uuid primary key default gen_random_uuid(),
  transfer_id     uuid not null unique references public.transfer_headers(id),
  doc_no          text not null unique,
  status          text not null default 'GENERATED' check (status in ('GENERATED','SIGNED','VOIDED')),
  created_at      timestamptz not null default now()
);

create table public.document_templates (
  id              uuid primary key default gen_random_uuid(),
  doc_type        text not null check (doc_type in ('MR','DN','FU','TF')),
  name            text not null,
  version         int not null default 1,
  is_official     boolean not null default false,
  is_active       boolean not null default true,
  config          jsonb not null default '{}'::jsonb,   -- header text, labels, signature boxes, footer
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index document_templates_active on public.document_templates (doc_type) where is_active;

-- audit triggers for transactional tables
do $$ declare t text; begin
  foreach t in array array['fillup_headers','fillup_items','receiving_headers','issuing_headers','transfer_headers',
    'transfer_items','stock_opnames','stock_adjustments','delivery_notes','material_requests','containers','document_templates','email_outbox']
  loop
    execute format('create trigger t_%1$s_audit after insert or update or delete on public.%1$I for each row execute function app.audit_trigger()', t);
  end loop;
end $$;

create trigger t_fillup_touch before update on public.fillup_headers for each row execute function app.touch_updated_at();
create trigger t_transfer_touch before update on public.transfer_headers for each row execute function app.touch_updated_at();
create trigger t_containers_touch before update on public.containers for each row execute function app.touch_updated_at();
create trigger t_dn_touch before update on public.delivery_notes for each row execute function app.touch_updated_at();
create trigger t_mr_touch before update on public.material_requests for each row execute function app.touch_updated_at();
create trigger t_outbox_touch before update on public.email_outbox for each row execute function app.touch_updated_at();
