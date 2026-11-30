-- =====================================================================
-- OILTRACK 0001 - Core: settings, identity, RBAC, master data
-- All quantities use NUMERIC(18,3). All timestamps are timestamptz (UTC).
-- =====================================================================

create extension if not exists pgcrypto;

create schema if not exists app;          -- internal helpers (not exposed via API)
grant usage on schema app to authenticated, service_role;

-- ---------------------------------------------------------------------
-- System settings (key/value, admin editable)
-- ---------------------------------------------------------------------
create table public.system_settings (
  key         text primary key,
  value       jsonb not null,
  description text,
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);

create or replace function app.setting(p_key text, p_default jsonb default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select value from public.system_settings where key = p_key), p_default)
$$;

create or replace function app.tz() returns text
language sql stable as $$ select coalesce(app.setting('timezone') #>> '{}', 'Asia/Makassar') $$;

-- ---------------------------------------------------------------------
-- Identity & RBAC
-- ---------------------------------------------------------------------
create table public.roles (
  code        text primary key,
  name        text not null,
  description text,
  sort_order  int not null default 0
);

create table public.profiles (
  id              uuid primary key references auth.users(id) on delete cascade,
  email           text,
  full_name       text not null default '',
  employee_id     text,
  phone           text,
  position        text,
  is_active       boolean not null default true,
  last_seen_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- Locations are the inventory "bins": warehouses, lube stations, in-transit, vendors.
create table public.locations (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique,
  name          text not null,
  location_type text not null check (location_type in ('WAREHOUSE','LUBE_STATION','IN_TRANSIT','VENDOR','OTHER')),
  parent_id     uuid references public.locations(id),
  holds_stock   boolean not null default true,
  is_active     boolean not null default true,
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.user_roles (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  role_code   text not null references public.roles(code),
  location_id uuid references public.locations(id),   -- null = all locations
  created_at  timestamptz not null default now(),
  created_by  uuid
);
create unique index user_roles_unique on public.user_roles (user_id, role_code, coalesce(location_id, '00000000-0000-0000-0000-000000000000'::uuid));

create or replace function app.has_role(p_roles text[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.user_roles ur
    join public.profiles p on p.id = ur.user_id and p.is_active
    where ur.user_id = auth.uid()
      and (ur.role_code = any(p_roles) or ur.role_code = 'SUPER_ADMIN')
  )
$$;

create or replace function app.has_role_at(p_roles text[], p_location uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.user_roles ur
    join public.profiles p on p.id = ur.user_id and p.is_active
    where ur.user_id = auth.uid()
      and (ur.role_code = any(p_roles) or ur.role_code = 'SUPER_ADMIN')
      and (ur.location_id is null or ur.location_id = p_location)
  )
$$;

create or replace function app.is_active_user()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_active)
$$;

create or replace function app.require_role(p_roles text[])
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED: Silakan login terlebih dahulu' using errcode = '28000';
  end if;
  if not app.has_role(p_roles) then
    raise exception 'FORBIDDEN: Role Anda tidak memiliki izin untuk aksi ini (butuh %)', array_to_string(p_roles, '/') using errcode = '42501';
  end if;
  return v_uid;
end $$;

-- Public wrappers so the frontend can ask "what can I do?"
create or replace function public.my_roles()
returns table (role_code text, location_id uuid)
language sql stable security definer set search_path = public as $$
  select ur.role_code, ur.location_id from public.user_roles ur
  join public.profiles p on p.id = ur.user_id and p.is_active
  where ur.user_id = auth.uid()
$$;

-- New auth user -> profile row (invited users)
create or replace function app.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function app.handle_new_user();

-- ---------------------------------------------------------------------
-- Master data
-- ---------------------------------------------------------------------
create table public.warehouses (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  name        text not null,
  location_id uuid not null unique references public.locations(id),
  in_transit_location_id uuid references public.locations(id),
  company     text,
  jobsite     text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.departments (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  name        text not null,
  cost_center text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.lube_stations (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  name        text not null,
  location_id uuid not null unique references public.locations(id),
  area        text,
  pic_name    text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.material_categories (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  name        text not null,
  stock_class text not null default 'OIL' check (stock_class in ('OIL','GREASE','COOLANT','OTHER')),
  sort_order  int not null default 0,
  is_active   boolean not null default true
);

create table public.uoms (
  code        text primary key,           -- L, KG, DRUM, PAIL, IBC, PCS
  name        text not null,
  dimension   text not null check (dimension in ('VOLUME','MASS','COUNT'))
);

create table public.vendors (
  id              uuid primary key default gen_random_uuid(),
  code            text not null unique,
  name            text not null,
  pic_name        text,
  primary_email   text,
  additional_emails text[] not null default '{}',
  cc_emails       text[] not null default '{}',
  phone           text,
  lead_time_days  int check (lead_time_days is null or lead_time_days >= 0),
  address         text,
  location_id     uuid references public.locations(id),  -- VENDOR location for container custody
  is_active       boolean not null default true,
  notes           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint vendors_email_chk check (primary_email is null or primary_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);

create table public.materials (
  id                   uuid primary key default gen_random_uuid(),
  material_code        text not null unique,           -- SAP material number
  description          text not null,
  category_id          uuid references public.material_categories(id),
  brand                text,
  grade                text,
  base_uom             text not null references public.uoms(code),
  packaging_type       text,
  packaging_capacity   numeric(18,3) check (packaging_capacity is null or packaging_capacity > 0),
  preferred_vendor_id  uuid references public.vendors(id),
  alternative_vendor_id uuid references public.vendors(id),
  min_stock            numeric(18,3) check (min_stock is null or min_stock >= 0),
  max_stock            numeric(18,3) check (max_stock is null or max_stock >= 0),
  safety_stock         numeric(18,3) check (safety_stock is null or safety_stock >= 0),
  reorder_point        numeric(18,3) check (reorder_point is null or reorder_point >= 0),
  lead_time_days       int check (lead_time_days is null or lead_time_days >= 0),
  storage_location     text,
  is_active            boolean not null default true,
  notes                text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint materials_minmax_chk check (min_stock is null or max_stock is null or max_stock >= min_stock)
);
create index materials_category_idx on public.materials(category_id);
create index materials_search_idx on public.materials using gin (to_tsvector('simple', material_code || ' ' || description));

create table public.material_uom_conversions (
  id          uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete cascade,
  from_uom    text not null references public.uoms(code),
  factor      numeric(18,6) not null check (factor > 0),   -- 1 from_uom = factor * base_uom
  unique (material_id, from_uom)
);

create table public.vendor_materials (
  vendor_id   uuid not null references public.vendors(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete cascade,
  vendor_material_code text,
  primary key (vendor_id, material_id)
);

create table public.shift_definitions (
  shift_no    smallint primary key check (shift_no between 1 and 4),
  name        text not null,
  start_time  time not null,
  end_time    time not null,
  is_active   boolean not null default true
);

-- updated_at helper
create or replace function app.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create trigger t_profiles_touch before update on public.profiles for each row execute function app.touch_updated_at();
create trigger t_locations_touch before update on public.locations for each row execute function app.touch_updated_at();
create trigger t_vendors_touch before update on public.vendors for each row execute function app.touch_updated_at();
create trigger t_materials_touch before update on public.materials for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------------
-- Operational date / shift resolution (timezone aware, configurable)
-- A shift crossing midnight belongs to the operational date it STARTED on.
-- ---------------------------------------------------------------------
create or replace function public.resolve_shift(p_ts timestamptz default now())
returns table (operational_date date, shift_no smallint, shift_start timestamptz, shift_end timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare
  v_local timestamp := p_ts at time zone app.tz();
  v_t time := v_local::time;
  v_d date := v_local::date;
  r record;
begin
  for r in select * from public.shift_definitions where is_active order by shift_no loop
    if r.start_time < r.end_time then
      if v_t >= r.start_time and v_t < r.end_time then
        operational_date := v_d; shift_no := r.shift_no;
        shift_start := (v_d + r.start_time) at time zone app.tz();
        shift_end   := (v_d + r.end_time) at time zone app.tz();
        return next; return;
      end if;
    else -- crosses midnight
      if v_t >= r.start_time then
        operational_date := v_d; shift_no := r.shift_no;
        shift_start := (v_d + r.start_time) at time zone app.tz();
        shift_end   := ((v_d + 1) + r.end_time) at time zone app.tz();
        return next; return;
      elsif v_t < r.end_time then
        operational_date := v_d - 1; shift_no := r.shift_no;
        shift_start := ((v_d - 1) + r.start_time) at time zone app.tz();
        shift_end   := (v_d + r.end_time) at time zone app.tz();
        return next; return;
      end if;
    end if;
  end loop;
  raise exception 'SHIFT_CONFIG: Tidak ada definisi shift aktif untuk jam %', v_t;
end $$;

-- Boundaries of a given operational date + shift
create or replace function public.shift_bounds(p_date date, p_shift smallint)
returns table (shift_start timestamptz, shift_end timestamptz)
language sql stable security definer set search_path = public as $$
  select (p_date + s.start_time) at time zone app.tz(),
         (case when s.start_time < s.end_time then p_date else p_date + 1 end + s.end_time) at time zone app.tz()
  from public.shift_definitions s where s.shift_no = p_shift
$$;

-- ---------------------------------------------------------------------
-- Document numbering (concurrency safe: single-row upsert is atomic)
-- ---------------------------------------------------------------------
create table public.document_types (
  code        text primary key,      -- RCV, ISS, FU, DN, MR, TF, SO, ADJ
  name        text not null,
  pattern     text not null default '{PREFIX}-{WH}-{YYYYMM}-{SEQ:4}',
  prefix      text not null,
  reset_period text not null default 'MONTH' check (reset_period in ('MONTH','YEAR','NEVER'))
);

create table public.document_sequences (
  doc_type    text not null references public.document_types(code),
  period      text not null,
  last_no     int  not null default 0 check (last_no >= 0),
  updated_at  timestamptz not null default now(),
  primary key (doc_type, period)
);

create or replace function app.next_doc_no(p_type text, p_ts timestamptz default now())
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  t public.document_types;
  v_local timestamp := p_ts at time zone app.tz();
  v_period text;
  v_no int;
  v_wh text := coalesce(app.setting('warehouse_code') #>> '{}', 'WH05');
  v_out text;
  v_width int;
begin
  select * into t from public.document_types where code = p_type;
  if not found then raise exception 'DOC_TYPE: Tipe dokumen % tidak dikenal', p_type; end if;
  v_period := case t.reset_period when 'MONTH' then to_char(v_local, 'YYYYMM')
                                  when 'YEAR' then to_char(v_local, 'YYYY') else 'ALL' end;
  insert into public.document_sequences as s (doc_type, period, last_no)
  values (p_type, v_period, 1)
  on conflict (doc_type, period) do update set last_no = s.last_no + 1, updated_at = now()
  returning last_no into v_no;

  v_width := coalesce(nullif(substring(t.pattern from '\{SEQ:(\d+)\}'), '')::int, 4);
  v_out := t.pattern;
  v_out := replace(v_out, '{PREFIX}', t.prefix);
  v_out := replace(v_out, '{WH}', v_wh);
  v_out := replace(v_out, '{YYYYMM}', to_char(v_local, 'YYYYMM'));
  v_out := replace(v_out, '{YYYY}', to_char(v_local, 'YYYY'));
  v_out := regexp_replace(v_out, '\{SEQ:\d+\}', lpad(v_no::text, v_width, '0'));
  return v_out;
end $$;

-- ---------------------------------------------------------------------
-- Audit trail (generic trigger). Reason via: set_config('app.reason', ..., true)
-- ---------------------------------------------------------------------
create table public.audit_logs (
  id          bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  user_id     uuid,
  action      text not null,
  module      text not null,
  record_id   text,
  old_value   jsonb,
  new_value   jsonb,
  reason      text
);
create index audit_logs_module_idx on public.audit_logs (module, occurred_at desc);
create index audit_logs_record_idx on public.audit_logs (record_id);

create or replace function app.audit_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_old jsonb; v_new jsonb; v_id text;
begin
  if tg_op in ('UPDATE','DELETE') then v_old := to_jsonb(old); end if;
  if tg_op in ('INSERT','UPDATE') then v_new := to_jsonb(new); end if;
  if tg_op = 'UPDATE' and v_old = v_new then return new; end if;
  v_id := coalesce(v_new->>'id', v_old->>'id', v_new->>'key', v_old->>'key', v_new->>'code', v_old->>'code');
  insert into public.audit_logs (user_id, action, module, record_id, old_value, new_value, reason)
  values (auth.uid(), tg_op, tg_table_name, v_id, v_old, v_new, nullif(current_setting('app.reason', true), ''));
  return coalesce(new, old);
end $$;

create or replace function app.audit(p_action text, p_module text, p_record text, p_old jsonb, p_new jsonb, p_reason text default null)
returns void language sql security definer set search_path = public as $$
  insert into public.audit_logs (user_id, action, module, record_id, old_value, new_value, reason)
  values (auth.uid(), p_action, p_module, p_record, p_old, p_new, p_reason)
$$;

do $$ declare t text; begin
  foreach t in array array['system_settings','profiles','user_roles','locations','warehouses','departments',
    'lube_stations','material_categories','vendors','materials','material_uom_conversions','shift_definitions','document_types']
  loop
    execute format('create trigger t_%1$s_audit after insert or update or delete on public.%1$I for each row execute function app.audit_trigger()', t);
  end loop;
end $$;
