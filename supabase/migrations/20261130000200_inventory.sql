-- =====================================================================
-- OILTRACK 0002 - Inventory ledger, balances, shifts, snapshots
-- The stock_movements ledger is the source of truth. inventory_balances is
-- a locked, derived cache maintained ONLY by app.apply_movement().
-- =====================================================================

create table public.inventory_balances (
  location_id uuid not null references public.locations(id),
  material_id uuid not null references public.materials(id),
  qty         numeric(18,3) not null default 0 check (qty >= 0),   -- negative stock impossible
  last_movement_at timestamptz,
  updated_at  timestamptz not null default now(),
  primary key (location_id, material_id)
);
create index inventory_balances_material_idx on public.inventory_balances(material_id);

create table public.stock_movements (
  id              uuid primary key default gen_random_uuid(),
  occurred_at     timestamptz not null default now(),
  operational_date date not null,
  shift_no        smallint not null,
  location_id     uuid not null references public.locations(id),
  material_id     uuid not null references public.materials(id),
  movement_type   text not null check (movement_type in (
                    'OPENING','RECEIVING','ISSUING','TRANSFER_OUT','TRANSFER_IN',
                    'ADJUSTMENT_IN','ADJUSTMENT_OUT','REVERSAL_IN','REVERSAL_OUT')),
  qty             numeric(18,3) not null check (qty > 0),
  direction       smallint not null check (direction in (1, -1)),
  signed_qty      numeric(18,3) generated always as (qty * direction) stored,
  balance_after   numeric(18,3) not null check (balance_after >= 0),
  is_consumption  boolean not null default false,   -- only final issuing counts as consumption
  ref_type        text not null,                    -- RECEIVING, ISSUING, TRANSFER, ADJUSTMENT, OPENING
  ref_id          uuid not null,
  ref_line_id     uuid,
  ref_no          text,
  reversal_of     uuid references public.stock_movements(id),
  notes           text,
  created_by      uuid,
  created_at      timestamptz not null default now()
);
create index stock_movements_loc_mat_time_idx on public.stock_movements (location_id, material_id, occurred_at);
create index stock_movements_opdate_idx on public.stock_movements (operational_date, shift_no);
create index stock_movements_ref_idx on public.stock_movements (ref_type, ref_id);
create index stock_movements_material_time_idx on public.stock_movements (material_id, occurred_at desc);

-- Ledger is append-only
create or replace function app.block_ledger_mutation() returns trigger language plpgsql as $$
begin raise exception 'LEDGER_IMMUTABLE: Stock movement tidak boleh diubah atau dihapus. Gunakan reversal.'; end $$;
create trigger t_stock_movements_immutable before update or delete on public.stock_movements
for each row execute function app.block_ledger_mutation();

-- ---------------------------------------------------------------------
-- Operational shifts & snapshots
-- ---------------------------------------------------------------------
create table public.operational_shifts (
  id              uuid primary key default gen_random_uuid(),
  warehouse_id    uuid not null references public.warehouses(id),
  operational_date date not null,
  shift_no        smallint not null references public.shift_definitions(shift_no),
  status          text not null default 'OPEN' check (status in ('OPEN','CLOSED','REOPENED')),
  pic_id          uuid references public.profiles(id),
  pic_name        text,
  opened_at       timestamptz not null default now(),
  opened_by       uuid,
  closed_at       timestamptz,
  closed_by       uuid,
  notes           text,
  handover_notes  text,
  handover_to     text,
  version         int not null default 0,     -- increments every close
  reopen_reason   text,
  reopened_by     uuid,
  reopened_at     timestamptz,
  unique (warehouse_id, operational_date, shift_no)
);

create table public.shift_stock_snapshots (
  id              uuid primary key default gen_random_uuid(),
  shift_id        uuid not null references public.operational_shifts(id),
  version         int not null,
  is_current      boolean not null default true,
  location_id     uuid not null references public.locations(id),
  material_id     uuid not null references public.materials(id),
  opening_qty     numeric(18,3) not null,
  receiving_qty   numeric(18,3) not null default 0,
  issuing_qty     numeric(18,3) not null default 0,
  transfer_in_qty numeric(18,3) not null default 0,
  transfer_out_qty numeric(18,3) not null default 0,
  adjustment_in_qty numeric(18,3) not null default 0,
  adjustment_out_qty numeric(18,3) not null default 0,
  closing_qty     numeric(18,3) not null,
  created_at      timestamptz not null default now(),
  created_by      uuid,
  unique (shift_id, version, location_id, material_id)
);
create index shift_snap_current_idx on public.shift_stock_snapshots (shift_id) where is_current;

create table public.daily_stock_snapshots (
  id              uuid primary key default gen_random_uuid(),
  warehouse_id    uuid not null references public.warehouses(id),
  operational_date date not null,
  version         int not null default 1,
  is_current      boolean not null default true,
  location_id     uuid not null references public.locations(id),
  material_id     uuid not null references public.materials(id),
  opening_qty     numeric(18,3) not null,
  receiving_qty   numeric(18,3) not null default 0,
  issuing_qty     numeric(18,3) not null default 0,
  transfer_in_qty numeric(18,3) not null default 0,
  transfer_out_qty numeric(18,3) not null default 0,
  adjustment_in_qty numeric(18,3) not null default 0,
  adjustment_out_qty numeric(18,3) not null default 0,
  closing_qty     numeric(18,3) not null,
  created_at      timestamptz not null default now(),
  unique (warehouse_id, operational_date, version, location_id, material_id)
);

-- ---------------------------------------------------------------------
-- Core posting primitive. Locks the balance row (SELECT ... FOR UPDATE),
-- rejects negative stock and writes one ledger line. Callers must run inside
-- a single transaction (every RPC is one transaction in PostgREST).
-- ---------------------------------------------------------------------
create or replace function app.apply_movement(
  p_location uuid, p_material uuid, p_qty numeric, p_direction smallint,
  p_type text, p_ref_type text, p_ref_id uuid, p_ref_no text,
  p_ref_line uuid default null, p_is_consumption boolean default false,
  p_notes text default null, p_reversal_of uuid default null, p_occurred_at timestamptz default now()
) returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  v_bal numeric(18,3);
  v_new numeric(18,3);
  v_id uuid;
  v_shift record;
  v_code text;
begin
  if p_qty is null or p_qty <= 0 then
    raise exception 'QTY_INVALID: Quantity harus lebih besar dari 0';
  end if;

  insert into public.inventory_balances (location_id, material_id, qty)
  values (p_location, p_material, 0) on conflict do nothing;

  select qty into v_bal from public.inventory_balances
  where location_id = p_location and material_id = p_material for update;

  v_new := v_bal + p_qty * p_direction;
  if v_new < 0 then
    select material_code into v_code from public.materials where id = p_material;
    raise exception 'INSUFFICIENT_STOCK: Stok % tidak cukup. Tersedia %, diminta %', v_code, v_bal, p_qty
      using errcode = 'P0001';
  end if;

  select * into v_shift from public.resolve_shift(p_occurred_at);

  insert into public.stock_movements (occurred_at, operational_date, shift_no, location_id, material_id,
    movement_type, qty, direction, balance_after, is_consumption, ref_type, ref_id, ref_line_id, ref_no,
    reversal_of, notes, created_by)
  values (p_occurred_at, v_shift.operational_date, v_shift.shift_no, p_location, p_material,
    p_type, p_qty, p_direction, v_new, p_is_consumption, p_ref_type, p_ref_id, p_ref_line, p_ref_no,
    p_reversal_of, p_notes, auth.uid())
  returning id into v_id;

  update public.inventory_balances
     set qty = v_new, last_movement_at = p_occurred_at, updated_at = now()
   where location_id = p_location and material_id = p_material;

  return v_id;
end $$;

-- Closed-shift guard: postings into a CLOSED shift are rejected.
create or replace function app.assert_shift_open(p_warehouse uuid, p_ts timestamptz)
returns void language plpgsql stable security definer set search_path = public as $$
declare v_shift record; v_status text;
begin
  select * into v_shift from public.resolve_shift(p_ts);
  select status into v_status from public.operational_shifts
   where warehouse_id = p_warehouse and operational_date = v_shift.operational_date and shift_no = v_shift.shift_no;
  if v_status = 'CLOSED' then
    raise exception 'SHIFT_CLOSED: Shift % tanggal % sudah ditutup. Minta supervisor untuk reopen.',
      v_shift.shift_no, v_shift.operational_date;
  end if;
end $$;

-- Ledger reconciliation: balance cache must equal sum of ledger
create or replace view public.v_ledger_reconciliation with (security_invoker = true) as
select b.location_id, b.material_id, b.qty as balance_qty,
       coalesce(sum(m.signed_qty), 0)::numeric(18,3) as ledger_qty,
       (b.qty - coalesce(sum(m.signed_qty), 0))::numeric(18,3) as difference
from public.inventory_balances b
left join public.stock_movements m on m.location_id = b.location_id and m.material_id = b.material_id
group by b.location_id, b.material_id, b.qty;

-- ---------------------------------------------------------------------
-- Supporting: attachments, approvals, notifications
-- ---------------------------------------------------------------------
create table public.attachments (
  id          uuid primary key default gen_random_uuid(),
  entity_type text not null,      -- RECEIVING, DN, MR, TRANSFER, CONTAINER, OPNAME, FILLUP
  entity_id   uuid not null,
  category    text,               -- DO, PHOTO, SIGNED_DOC, EVIDENCE
  bucket      text not null default 'oiltrack-private',
  path        text not null unique,
  file_name   text not null,
  mime_type   text,
  size_bytes  bigint check (size_bytes is null or size_bytes >= 0),
  uploaded_by uuid,
  created_at  timestamptz not null default now()
);
create index attachments_entity_idx on public.attachments (entity_type, entity_id);

create table public.approval_logs (
  id          uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id   uuid not null,
  action      text not null,   -- SUBMIT, APPROVE, REJECT, REVERSE, REOPEN, CANCEL, HOLD
  from_status text,
  to_status   text,
  reason      text,
  actor_id    uuid,
  created_at  timestamptz not null default now()
);
create index approval_logs_entity_idx on public.approval_logs (entity_type, entity_id);

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  category    text not null,
  severity    text not null default 'INFO' check (severity in ('INFO','WARNING','CRITICAL')),
  title       text not null,
  message     text,
  link        text,
  dedupe_key  text,           -- same open condition => one notification
  target_role text,           -- null = everyone
  is_resolved boolean not null default false,
  created_at  timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index notifications_dedupe_open on public.notifications (dedupe_key) where not is_resolved;
create index notifications_created_idx on public.notifications (created_at desc);

create table public.notification_reads (
  notification_id uuid not null references public.notifications(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  read_at     timestamptz not null default now(),
  primary key (notification_id, user_id)
);

create or replace function app.notify(p_category text, p_severity text, p_title text, p_message text,
  p_link text, p_dedupe text, p_role text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (category, severity, title, message, link, dedupe_key, target_role)
  values (p_category, p_severity, p_title, p_message, p_link, p_dedupe, p_role)
  on conflict (dedupe_key) where not is_resolved do nothing;
end $$;

create or replace function app.resolve_notification(p_dedupe text)
returns void language sql security definer set search_path = public as $$
  update public.notifications set is_resolved = true, resolved_at = now()
  where dedupe_key = p_dedupe and not is_resolved
$$;
