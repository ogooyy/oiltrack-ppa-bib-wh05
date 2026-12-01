-- =====================================================================
-- OILTRACK 2.0 - clone fungsi Inventory OGDC
-- Data IN / Data OUT (+ pengajuan OUT oleh GENERAL), Rencana & Realisasi
-- Fill Up, Input & Monitoring IBC, master Material / SLOC / Vendor,
-- role ADMIN / OPERATOR / OILMAN / GENERAL / VENDOR.
-- Stok tetap lewat ledger (app.apply_movement) di lokasi WH05.
-- =====================================================================

-- ---------- roles ----------
insert into public.roles (code, name, description, sort_order) values
  ('ADMIN',   'Admin',   'Semua menu, master data, approval pengajuan OUT', 0),
  ('OILMAN',  'Oilman',  'Input Data IN / OUT dan IBC', 3),
  ('GENERAL', 'General', 'Mengajukan Data OUT (menunggu persetujuan Admin)', 7),
  ('VENDOR',  'Vendor',  'Melihat data vendornya sendiri', 8)
on conflict (code) do nothing;

alter table public.profiles add column if not exists vendor_id uuid references public.vendors(id);
insert into public.uoms (code, name, dimension) values ('BIN', 'Bin', 'COUNT') on conflict (code) do nothing;

create or replace function app.only_role(p_role text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role_code = p_role)
     and not exists (select 1 from public.user_roles where user_id = auth.uid() and role_code <> p_role)
$$;

create or replace function app.my_vendor_code()
returns text language sql stable security definer set search_path = public as $$
  select v.code from public.profiles p join public.vendors v on v.id = p.vendor_id where p.id = auth.uid()
$$;

-- Vendor user hanya melihat baris vendornya; role lain melihat semua.
create or replace function app.vendor_visible(p_vendor text)
returns boolean language sql stable security definer set search_path = public as $$
  select not app.only_role('VENDOR') or upper(coalesce(p_vendor, '')) = upper(coalesce(app.my_vendor_code(), '#'))
$$;

create or replace function app.ogdc_id(p_prefix text)
returns text language sql volatile as $$
  select p_prefix || '-' || to_char(now() at time zone 'Asia/Makassar', 'YYYYMMDDHH24MISS') || '-' ||
         lpad((floor(random() * 9000) + 1000)::int::text, 4, '0')
$$;

-- ---------- materials: kolom OGDC; PAT number boleh dobel (beda kemasan) ----------
alter table public.materials drop constraint if exists materials_material_code_key;
alter table public.materials add column if not exists legacy_id text unique;
alter table public.materials add column if not exists oil_type text not null default 'CONSIGNMENT';
alter table public.materials add column if not exists status text not null default 'Active';
alter table public.materials drop constraint if exists materials_status_chk;
alter table public.materials add constraint materials_status_chk check (status in ('Active','Incomplete','Inactive'));
create index if not exists materials_code_idx on public.materials(material_code);

drop policy if exists materials_vendor_scope on public.materials;
create policy materials_vendor_scope on public.materials as restrictive for select to authenticated
  using (app.vendor_visible((select code from public.vendors v where v.id = preferred_vendor_id)));
drop policy if exists balances_vendor_scope on public.inventory_balances;
create policy balances_vendor_scope on public.inventory_balances as restrictive for select to authenticated
  using (material_id in (select id from public.materials));

-- ---------- SLOC ----------
create table if not exists public.slocs (
  id          uuid primary key default gen_random_uuid(),
  legacy_id   text unique,
  name        text not null unique,
  keterangan  text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------- Transaksi IN / OUT ----------
create table if not exists public.trx_headers (
  id               uuid primary key default gen_random_uuid(),
  trx_no           text not null unique,
  legacy_id        text unique,
  idempotency_key  uuid unique,
  trx_type         text not null check (trx_type in ('IN','OUT')),
  trx_date         date not null,
  shift            text,
  vendor_name      text,
  penerima         text,
  sumber           text,
  tujuan           text,
  do_number        text,
  fillup_no        text,
  receiving_time   text,
  transporter      text,
  driver           text,
  vehicle_no       text,
  security_name    text,
  group_leader     text,
  remarks          text,
  photo_path       text,
  request_id       uuid,
  status           text not null default 'POSTED' check (status in ('POSTED','VOID')),
  void_reason      text,
  voided_by        uuid,
  voided_at        timestamptz,
  replaced_by      uuid references public.trx_headers(id),
  created_by       uuid,
  created_by_name  text,
  created_at       timestamptz not null default now()
);
create index if not exists trx_headers_date_idx on public.trx_headers(trx_date desc);
create index if not exists trx_headers_fillup_idx on public.trx_headers(upper(fillup_no));

create table if not exists public.trx_details (
  id            uuid primary key default gen_random_uuid(),
  trx_id        uuid not null references public.trx_headers(id) on delete cascade,
  line_no       int not null,
  material_id   uuid not null references public.materials(id),
  qty           numeric(18,3) not null check (qty > 0),
  satuan        text,
  no_lambung    text,
  stock_before  numeric(18,3),
  stock_after   numeric(18,3)
);
create index if not exists trx_details_trx_idx on public.trx_details(trx_id);
create index if not exists trx_details_mat_idx on public.trx_details(material_id);

-- ---------- Pengajuan OUT (role GENERAL) ----------
create table if not exists public.out_requests (
  id                uuid primary key default gen_random_uuid(),
  request_no        text not null unique,
  legacy_id         text unique,
  idempotency_key   uuid unique,
  request_date      date not null,
  shift             text,
  vendor_name       text,
  penerima          text,
  sumber            text,
  tujuan            text,
  do_number         text,
  fillup_no         text,
  photo_path        text,
  requested_by      uuid,
  requested_by_name text,
  status            text not null default 'MENUNGGU' check (status in ('MENUNGGU','DISETUJUI','DITOLAK','DIBATALKAN')),
  admin_note        text,
  decided_by_name   text,
  decided_at        timestamptz,
  trx_id            uuid references public.trx_headers(id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create table if not exists public.out_request_items (
  id              uuid primary key default gen_random_uuid(),
  request_id      uuid not null references public.out_requests(id) on delete cascade,
  line_no         int not null,
  material_id     uuid not null references public.materials(id),
  qty_request     numeric(18,3) not null check (qty_request > 0),
  qty_approved    numeric(18,3),
  satuan          text,
  no_lambung      text,
  stock_snapshot  numeric(18,3)
);
alter table public.trx_headers drop constraint if exists trx_headers_request_fk;
alter table public.trx_headers add constraint trx_headers_request_fk foreign key (request_id) references public.out_requests(id);

-- ---------- Rencana & Realisasi Fill Up ----------
create table if not exists public.fillup_plans (
  id           uuid primary key default gen_random_uuid(),
  legacy_id    text unique,
  fillup_no    text not null,
  plan_date    date not null,
  material_id  uuid references public.materials(id),
  pat_number   text not null,
  description  text,
  qty_order    numeric(18,3) not null default 0 check (qty_order >= 0),
  satuan       text,
  vendor_name  text,
  status       text not null default 'Open',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists fillup_plans_no_idx on public.fillup_plans(upper(fillup_no));

-- ---------- Input / Monitoring IBC ----------
create table if not exists public.ibc_movements (
  id                uuid primary key default gen_random_uuid(),
  ibc_no            text not null unique,
  legacy_id         text unique,
  trx_date          date not null,
  transaction_type  text not null,
  vendor_name       text,
  no_sj             text,
  sloc_asal         text,
  tujuan            text,
  qty_ibc           numeric(18,3) not null default 0,
  items             jsonb not null default '[]'::jsonb,
  condition         text,
  status            text not null default 'KELUAR' check (status in ('KELUAR','DALAM PERJALANAN','DITERIMA VENDOR','SELESAI','DIBATALKAN')),
  pic               text,
  driver            text,
  vehicle_no        text,
  received_by       text,
  received_date     date,
  notes             text,
  photo_path        text,
  created_by        uuid,
  created_by_name   text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists ibc_movements_date_idx on public.ibc_movements(trx_date desc);

-- ---------- RLS ----------
do $$ declare t text; begin
  foreach t in array array['slocs','trx_headers','trx_details','out_requests','out_request_items','fillup_plans','ibc_movements'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke insert, update, delete on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists %1$s_read on public.%1$I', t);
  end loop;
end $$;
create policy slocs_read on public.slocs for select to authenticated using (app.is_active_user());
create policy trx_headers_read on public.trx_headers for select to authenticated
  using (app.is_active_user() and app.vendor_visible(vendor_name)
         and (not app.only_role('GENERAL') or (created_by = auth.uid() and trx_type = 'OUT')));
create policy trx_details_read on public.trx_details for select to authenticated
  using (trx_id in (select id from public.trx_headers));
create policy out_requests_read on public.out_requests for select to authenticated
  using (app.is_active_user() and (requested_by = auth.uid() or app.has_role(array['ADMIN'])));
create policy out_request_items_read on public.out_request_items for select to authenticated
  using (request_id in (select id from public.out_requests));
create policy fillup_plans_read on public.fillup_plans for select to authenticated
  using (app.is_active_user() and app.vendor_visible(vendor_name));
create policy ibc_movements_read on public.ibc_movements for select to authenticated
  using (app.is_active_user() and app.vendor_visible(vendor_name));

-- =====================================================================
-- Posting transaksi
-- =====================================================================
create or replace function app.wh05_location() returns uuid language sql stable as $$
  select location_id from public.warehouses where code = 'WH05'
$$;

-- p: {type, date, shift, vendor, penerima, sumber, tujuan, doNumber, fillupNo, receivingTime, transporter,
--     driver, vehicleNo, security, groupLeader, remarks, photoPath, lines:[{materialId, qty, satuan, noLambung}]}
create or replace function app.post_trx_core(p jsonb, p_uid uuid, p_user_name text, p_request uuid default null,
  p_validate boolean default true, p_trx_no text default null, p_occurred timestamptz default now(),
  p_idem uuid default null, p_legacy text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_type text := upper(coalesce(p->>'type',''));
  v_id uuid; v_no text; ln jsonb; v_line int := 0; v_mat public.materials; v_qty numeric; v_parts text[];
  v_part text; v_each numeric; v_det uuid; v_mv uuid; v_after numeric; v_loc uuid := app.wh05_location();
  v_dir smallint; v_lines int := 0;
begin
  if v_type not in ('IN','OUT') then raise exception 'VALIDATION: Tipe transaksi harus IN atau OUT'; end if;
  if p_validate and v_type = 'IN' then
    if coalesce(p->>'date','') = '' then raise exception 'VALIDATION: Tanggal penerimaan wajib diisi.'; end if;
    if coalesce(p->>'shift','') = '' then raise exception 'VALIDATION: Shift penerimaan wajib dipilih.'; end if;
    if coalesce(p->>'vendor','') = '' then raise exception 'VALIDATION: Supplier / Vendor wajib dipilih.'; end if;
    if coalesce(trim(p->>'penerima'),'') = '' then raise exception 'VALIDATION: Nama Penerima / Crew Oil Storage wajib diisi.'; end if;
    if coalesce(p->>'receivingTime','') !~ '^\d{1,2}:\d{2}' then raise exception 'VALIDATION: Jam penerimaan wajib diisi.'; end if;
    if coalesce(trim(p->>'transporter'),'') = '' then raise exception 'VALIDATION: Nama Transportir / Ekspedisi wajib diisi.'; end if;
    if coalesce(trim(p->>'driver'),'') = '' then raise exception 'VALIDATION: Nama Driver Supplier wajib diisi.'; end if;
    if coalesce(trim(p->>'vehicleNo'),'') = '' then raise exception 'VALIDATION: No. Polisi kendaraan wajib diisi.'; end if;
    if coalesce(trim(p->>'fillupNo'),'') = '' then raise exception 'VALIDATION: Nomor PO / No Fill Up wajib diisi.'; end if;
    if coalesce(trim(p->>'doNumber'),'') = '' then raise exception 'VALIDATION: Nomor Surat Jalan / DO wajib diisi.'; end if;
    if coalesce(trim(p->>'security'),'') = '' then raise exception 'VALIDATION: Nama Security / Diperiksa Oleh wajib diisi.'; end if;
    if coalesce(trim(p->>'groupLeader'),'') = '' then raise exception 'VALIDATION: Nama Group Leader / Diketahui Oleh wajib diisi.'; end if;
  end if;
  if p_validate and v_type = 'OUT' and coalesce(p->>'date','') = '' then raise exception 'VALIDATION: Tanggal wajib diisi.'; end if;

  v_no := coalesce(p_trx_no, app.ogdc_id(v_type));
  v_dir := case when v_type = 'IN' then 1 else -1 end;
  insert into public.trx_headers (trx_no, legacy_id, idempotency_key, trx_type, trx_date, shift, vendor_name, penerima, sumber, tujuan,
    do_number, fillup_no, receiving_time, transporter, driver, vehicle_no, security_name, group_leader, remarks, photo_path,
    request_id, created_by, created_by_name, created_at)
  values (v_no, p_legacy, p_idem, v_type, coalesce(nullif(p->>'date','')::date, (now() at time zone 'Asia/Makassar')::date),
    nullif(p->>'shift',''), nullif(upper(trim(p->>'vendor')),''), nullif(trim(p->>'penerima'),''), nullif(upper(trim(p->>'sumber')),''),
    nullif(upper(trim(p->>'tujuan')),''), nullif(trim(p->>'doNumber'),''), nullif(upper(trim(p->>'fillupNo')),''),
    nullif(substring(p->>'receivingTime' from '^\d{1,2}:\d{2}'),''), nullif(upper(trim(p->>'transporter')),''),
    nullif(upper(trim(p->>'driver')),''), nullif(upper(trim(p->>'vehicleNo')),''), nullif(upper(trim(p->>'security')),''),
    nullif(upper(trim(p->>'groupLeader')),''), nullif(trim(p->>'remarks'),''), nullif(p->>'photoPath',''),
    p_request, p_uid, p_user_name, p_occurred)
  returning id into v_id;

  for ln in select * from jsonb_array_elements(coalesce(p->'lines','[]'::jsonb)) loop
    v_qty := coalesce(nullif(ln->>'qty','')::numeric, 0);
    continue when coalesce(ln->>'materialId','') = '' or v_qty <= 0;
    select * into v_mat from public.materials where id = (ln->>'materialId')::uuid;
    if not found then raise exception 'MATERIAL_INVALID: Material tidak ditemukan: %', ln->>'materialId'; end if;
    -- seperti OGDC: beberapa No Lambung (dipisah koma/;/baris baru) membagi qty rata
    v_parts := array(select trim(x) from regexp_split_to_table(coalesce(ln->>'noLambung',''), '[,;\n]+') x where trim(x) <> '');
    if coalesce(array_length(v_parts, 1), 0) = 0 then v_parts := array['']; end if;
    v_each := round(v_qty / array_length(v_parts, 1), 3);
    foreach v_part in array v_parts loop
      v_line := v_line + 1; v_lines := v_lines + 1;
      insert into public.trx_details (trx_id, line_no, material_id, qty, satuan, no_lambung)
      values (v_id, v_line, v_mat.id, v_each, coalesce(nullif(ln->>'satuan',''), case v_mat.base_uom when 'L' then 'LITER' else v_mat.base_uom end), nullif(v_part,''))
      returning id into v_det;
      v_mv := app.apply_movement(v_loc, v_mat.id, v_each, v_dir, case when v_type = 'IN' then 'RECEIVING' else 'ISSUING' end,
        'TRX', v_id, v_no, v_det, v_type = 'OUT', null, null, p_occurred);
      select balance_after into v_after from public.stock_movements where id = v_mv;
      update public.trx_details set stock_before = v_after - v_dir * v_each, stock_after = v_after where id = v_det;
      perform app.refresh_stock_alert(v_mat.id, v_loc);
    end loop;
  end loop;
  if v_lines = 0 then raise exception 'ITEMS_REQUIRED: Tidak ada baris valid. Pastikan material dipilih dan qty lebih dari 0.'; end if;
  return jsonb_build_object('id', v_id, 'trx_no', v_no, 'saved', v_lines, 'duplicate', false);
end $$;

create or replace function public.submit_trx(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['ADMIN','OPERATOR','OILMAN']); v_key uuid := nullif(p->>'idempotencyKey','')::uuid; v_ex record;
begin
  if v_key is not null then
    perform app.idem_lock(v_key);
    select id, trx_no into v_ex from public.trx_headers where idempotency_key = v_key;
    if found then return jsonb_build_object('id', v_ex.id, 'trx_no', v_ex.trx_no, 'duplicate', true); end if;
  end if;
  return app.post_trx_core(p, v_uid, app.profile_name(v_uid), null, true, null, now(), v_key);
end $$;

create or replace function app.void_trx_core(p_id uuid, p_reason text, p_uid uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
declare h public.trx_headers; m record;
begin
  select * into h from public.trx_headers where id = p_id for update;
  if not found then raise exception 'NOT_FOUND: Transaksi tidak ditemukan.'; end if;
  if h.status = 'VOID' then raise exception 'TRX_STATUS: Transaksi sudah dihapus / dibatalkan.'; end if;
  for m in select * from public.stock_movements where ref_type = 'TRX' and ref_id = p_id and reversal_of is null order by material_id loop
    perform app.apply_movement(m.location_id, m.material_id, m.qty, (-m.direction)::smallint,
      case when m.direction = 1 then 'REVERSAL_OUT' else 'REVERSAL_IN' end, 'TRX', p_id, h.trx_no, m.ref_line_id, false,
      coalesce(p_reason, 'Hapus transaksi'), m.id);
    perform app.refresh_stock_alert(m.material_id, m.location_id);
  end loop;
  update public.trx_headers set status = 'VOID', void_reason = p_reason, voided_by = p_uid, voided_at = now() where id = p_id;
  perform app.audit('VOID_TRX', 'trx', p_id::text, to_jsonb(h), null, p_reason);
end $$;

create or replace function public.void_trx(p_id uuid, p_reason text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['ADMIN','OPERATOR','OILMAN']);
begin
  if coalesce(trim(p_reason),'') = '' then raise exception 'REASON_REQUIRED: Alasan hapus wajib diisi.'; end if;
  perform app.void_trx_core(p_id, p_reason, v_uid);
  return jsonb_build_object('id', p_id, 'status', 'VOID');
end $$;

-- Edit = batalkan transaksi lama (stok dikembalikan) lalu posting ulang dengan nomor yang sama.
create or replace function public.edit_trx(p_id uuid, p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['ADMIN','OPERATOR','OILMAN']); h public.trx_headers; r jsonb; v_n int;
begin
  select * into h from public.trx_headers where id = p_id for update;
  if not found then raise exception 'NOT_FOUND: Transaksi tidak ditemukan.'; end if;
  if h.status = 'VOID' then raise exception 'TRX_STATUS: Transaksi yang sudah dihapus tidak bisa diedit.'; end if;
  perform app.void_trx_core(p_id, 'Diedit', v_uid);
  select count(*) into v_n from public.trx_headers where trx_no like h.trx_no || '/E%';
  update public.trx_headers set trx_no = h.trx_no || '/E' || (v_n + 1) where id = p_id;
  r := app.post_trx_core(jsonb_set(p, '{type}', to_jsonb(h.trx_type)), v_uid, coalesce(h.created_by_name, app.profile_name(v_uid)),
    h.request_id, true, h.trx_no);
  update public.trx_headers set replaced_by = (r->>'id')::uuid where id = p_id;
  return r;
end $$;

-- ---------- Pengajuan OUT ----------
create or replace function public.create_out_request(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['GENERAL','ADMIN']); v_key uuid := nullif(p->>'idempotencyKey','')::uuid;
  v_id uuid; v_no text; ln jsonb; v_line int := 0; v_mat public.materials; v_bal numeric; v_qty numeric; v_ex record; v_vendor text;
begin
  if v_key is not null then
    perform app.idem_lock(v_key);
    select id, request_no into v_ex from public.out_requests where idempotency_key = v_key;
    if found then return jsonb_build_object('id', v_ex.id, 'request_no', v_ex.request_no, 'duplicate', true); end if;
  end if;
  v_no := app.ogdc_id('REQOUT');
  insert into public.out_requests (request_no, idempotency_key, request_date, shift, penerima, sumber, tujuan, do_number, fillup_no,
    photo_path, requested_by, requested_by_name)
  values (v_no, v_key, coalesce(nullif(p->>'date','')::date, (now() at time zone 'Asia/Makassar')::date), nullif(p->>'shift',''),
    nullif(trim(p->>'penerima'),''), nullif(upper(trim(p->>'sumber')),''), nullif(upper(trim(p->>'tujuan')),''),
    nullif(trim(p->>'doNumber'),''), nullif(upper(trim(p->>'fillupNo')),''), nullif(p->>'photoPath',''), v_uid, app.profile_name(v_uid))
  returning id into v_id;
  for ln in select * from jsonb_array_elements(coalesce(p->'lines','[]'::jsonb)) loop
    v_qty := coalesce(nullif(ln->>'qty','')::numeric, 0);
    continue when coalesce(ln->>'materialId','') = '' or v_qty <= 0;
    select * into v_mat from public.materials where id = (ln->>'materialId')::uuid;
    if not found then raise exception 'MATERIAL_INVALID: Material tidak ditemukan'; end if;
    select coalesce(qty, 0) into v_bal from public.inventory_balances where material_id = v_mat.id and location_id = app.wh05_location();
    if v_qty > coalesce(v_bal, 0) then
      raise exception 'INSUFFICIENT_STOCK: Stok tidak cukup untuk % - %. Current stock: %, Qty OUT: %', v_mat.material_code, v_mat.description, coalesce(v_bal,0), v_qty;
    end if;
    if v_vendor is null then select code into v_vendor from public.vendors where id = v_mat.preferred_vendor_id; end if;
    v_line := v_line + 1;
    insert into public.out_request_items (request_id, line_no, material_id, qty_request, satuan, no_lambung, stock_snapshot)
    values (v_id, v_line, v_mat.id, v_qty, coalesce(nullif(ln->>'satuan',''), case v_mat.base_uom when 'L' then 'LITER' else v_mat.base_uom end),
      nullif(trim(ln->>'noLambung'),''), coalesce(v_bal, 0));
  end loop;
  if v_line = 0 then raise exception 'ITEMS_REQUIRED: Tidak ada baris valid. Pastikan material dipilih dan Qty OUT lebih dari 0.'; end if;
  update public.out_requests set vendor_name = v_vendor where id = v_id;
  perform app.notify('OUT_REQUEST', 'INFO', 'Pengajuan OUT baru: ' || v_no, app.profile_name(v_uid), '/out-requests', 'REQOUT:' || v_id, 'ADMIN');
  return jsonb_build_object('id', v_id, 'request_no', v_no, 'duplicate', false);
end $$;

create or replace function public.decide_out_request(p_id uuid, p_approve boolean, p_reason text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['ADMIN']); r public.out_requests; v_payload jsonb; v_res jsonb;
begin
  select * into r from public.out_requests where id = p_id for update;
  if not found then raise exception 'NOT_FOUND: Pengajuan tidak ditemukan.'; end if;
  if r.status <> 'MENUNGGU' then raise exception 'REQUEST_STATUS: Pengajuan sudah diproses dengan status %.', r.status; end if;
  if p_approve then
    v_payload := jsonb_build_object('type','OUT','date', r.request_date, 'shift', r.shift, 'vendor', r.vendor_name, 'penerima', r.penerima,
      'sumber', r.sumber, 'tujuan', r.tujuan, 'doNumber', r.do_number, 'fillupNo', r.fillup_no, 'photoPath', r.photo_path,
      'lines', (select jsonb_agg(jsonb_build_object('materialId', material_id, 'qty', qty_request, 'satuan', satuan, 'noLambung', no_lambung) order by line_no)
                from public.out_request_items where request_id = p_id));
    v_res := app.post_trx_core(v_payload, r.requested_by, r.requested_by_name, p_id, true);
    update public.out_request_items set qty_approved = qty_request where request_id = p_id;
    update public.out_requests set status = 'DISETUJUI', admin_note = 'Disetujui dan diproses menjadi transaksi OUT.',
      decided_by_name = app.profile_name(v_uid), decided_at = now(), trx_id = (v_res->>'id')::uuid, updated_at = now() where id = p_id;
  else
    if coalesce(trim(p_reason),'') = '' then raise exception 'REASON_REQUIRED: Alasan penolakan wajib diisi.'; end if;
    update public.out_requests set status = 'DITOLAK', admin_note = p_reason, decided_by_name = app.profile_name(v_uid),
      decided_at = now(), updated_at = now() where id = p_id;
  end if;
  perform app.resolve_notification('REQOUT:' || p_id);
  return jsonb_build_object('id', p_id, 'status', case when p_approve then 'DISETUJUI' else 'DITOLAK' end, 'trx', v_res);
end $$;

create or replace function public.cancel_out_request(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['GENERAL','ADMIN']); r public.out_requests;
begin
  select * into r from public.out_requests where id = p_id for update;
  if not found then raise exception 'NOT_FOUND: Pengajuan tidak ditemukan.'; end if;
  if r.requested_by <> v_uid then raise exception 'FORBIDDEN: Anda tidak memiliki akses ke pengajuan ini.'; end if;
  if r.status <> 'MENUNGGU' then raise exception 'REQUEST_STATUS: Hanya pengajuan berstatus MENUNGGU yang dapat dibatalkan.'; end if;
  update public.out_requests set status = 'DIBATALKAN', admin_note = 'Dibatalkan oleh pemohon.', updated_at = now() where id = p_id;
  perform app.resolve_notification('REQOUT:' || p_id);
  return jsonb_build_object('id', p_id, 'status', 'DIBATALKAN');
end $$;

-- ---------- Master Material / SLOC / Vendor ----------
-- p: {id?, patNumber, description, oilType, vendor, packageQty, uom (IBC/DRUM/PAIL/BIN), satuan (LITER/KG/PAIL), minStock, currentStock?, status}
create or replace function public.save_material(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['ADMIN']); v_id uuid := nullif(p->>'id','')::uuid; v_vendor uuid; v_uom text;
  v_status text := coalesce(nullif(p->>'status',''), 'Active'); v_cur numeric; v_target numeric; v_diff numeric; v_ref uuid := gen_random_uuid();
begin
  if coalesce(trim(p->>'patNumber'),'') = '' then raise exception 'VALIDATION: PAT_NUMBER wajib diisi.'; end if;
  if coalesce(trim(p->>'description'),'') = '' then raise exception 'VALIDATION: MATERIAL_DESCRIPTION wajib diisi.'; end if;
  if v_status not in ('Active','Incomplete','Inactive') then v_status := 'Active'; end if;
  select id into v_vendor from public.vendors where upper(code) = upper(trim(p->>'vendor'));
  v_uom := case upper(coalesce(nullif(trim(p->>'satuan'),''), 'LITER')) when 'LITER' then 'L' when 'LTR' then 'L' when 'L' then 'L' when 'KG' then 'KG' when 'PAIL' then 'PAIL'
    when 'DRUM' then 'DRUM' when 'IBC' then 'IBC' when 'CAN' then 'CAN' else 'PCS' end;
  if v_id is null then
    insert into public.materials (material_code, description, oil_type, preferred_vendor_id, packaging_capacity, packaging_type, base_uom,
      min_stock, status, is_active, legacy_id)
    values (trim(p->>'patNumber'), trim(p->>'description'), upper(coalesce(nullif(trim(p->>'oilType'),''), 'CONSIGNMENT')), v_vendor,
      nullif(nullif(p->>'packageQty','')::numeric, 0), nullif(upper(trim(p->>'uom')),''), v_uom, coalesce(nullif(p->>'minStock','')::numeric, 0),
      v_status, v_status <> 'Inactive', nullif(p->>'legacyId',''))
    returning id into v_id;
  else
    update public.materials set material_code = trim(p->>'patNumber'), description = trim(p->>'description'),
      oil_type = upper(coalesce(nullif(trim(p->>'oilType'),''), 'CONSIGNMENT')), preferred_vendor_id = v_vendor,
      packaging_capacity = nullif(nullif(p->>'packageQty','')::numeric, 0), packaging_type = nullif(upper(trim(p->>'uom')),''), base_uom = v_uom,
      min_stock = coalesce(nullif(p->>'minStock','')::numeric, 0), status = v_status, is_active = v_status <> 'Inactive', updated_at = now()
    where id = v_id;
    if not found then raise exception 'NOT_FOUND: Material tidak ditemukan.'; end if;
  end if;
  -- Current stock diubah dari master => dicatat sebagai adjustment (ledger tetap utuh)
  if nullif(p->>'currentStock','') is not null then
    v_target := (p->>'currentStock')::numeric;
    select coalesce(qty, 0) into v_cur from public.inventory_balances where material_id = v_id and location_id = app.wh05_location();
    v_diff := v_target - coalesce(v_cur, 0);
    if v_diff <> 0 then
      perform app.apply_movement(app.wh05_location(), v_id, abs(v_diff), (case when v_diff > 0 then 1 else -1 end)::smallint,
        case when v_diff > 0 then 'ADJUSTMENT_IN' else 'ADJUSTMENT_OUT' end, 'MASTER_MATERIAL', v_ref, 'MASTER',
        null, false, 'Koreksi Current Stock dari Master Material');
      perform app.refresh_stock_alert(v_id, app.wh05_location());
    end if;
  end if;
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.save_sloc(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['ADMIN']); v_id uuid := nullif(p->>'id','')::uuid; v_name text := upper(trim(p->>'name'));
begin
  if coalesce(v_name,'') = '' then raise exception 'VALIDATION: Nama SLOC wajib diisi.'; end if;
  if v_id is null then
    insert into public.slocs (name, keterangan, is_active) values (v_name, coalesce(nullif(trim(p->>'keterangan'),''), 'Default Location'),
      coalesce((p->>'isActive')::boolean, true))
    on conflict (name) do update set keterangan = excluded.keterangan, is_active = excluded.is_active, updated_at = now()
    returning id into v_id;
  else
    update public.slocs set name = v_name, keterangan = nullif(trim(p->>'keterangan'),''), is_active = coalesce((p->>'isActive')::boolean, true),
      updated_at = now() where id = v_id;
  end if;
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.save_vendor_simple(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['ADMIN']); v_id uuid := nullif(p->>'id','')::uuid; v_code text := upper(trim(p->>'name'));
begin
  if coalesce(v_code,'') = '' then raise exception 'VALIDATION: Nama vendor wajib diisi.'; end if;
  if v_id is null then
    insert into public.vendors (code, name, primary_email, is_active)
    values (v_code, v_code, nullif(trim(p->>'email'),''), coalesce((p->>'isActive')::boolean, true))
    on conflict (code) do update set is_active = excluded.is_active, primary_email = coalesce(excluded.primary_email, public.vendors.primary_email), updated_at = now()
    returning id into v_id;
  else
    update public.vendors set code = v_code, name = v_code, primary_email = nullif(trim(p->>'email'),''),
      is_active = coalesce((p->>'isActive')::boolean, true), updated_at = now() where id = v_id;
  end if;
  return jsonb_build_object('id', v_id);
end $$;

-- ---------- Rencana ----------
create or replace function public.save_plan(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['ADMIN']); v_id uuid := nullif(p->>'id','')::uuid; m public.materials; v_vendor text;
begin
  if coalesce(trim(p->>'fillupNo'),'') = '' then raise exception 'VALIDATION: No FillUp wajib diisi.'; end if;
  if coalesce(trim(p->>'patNumber'),'') = '' then raise exception 'VALIDATION: Part Number wajib diisi.'; end if;
  select * into m from public.materials where material_code = trim(p->>'patNumber') order by status = 'Active' desc, legacy_id limit 1;
  if m.id is not null then select code into v_vendor from public.vendors where id = m.preferred_vendor_id; end if;
  if v_id is null then
    insert into public.fillup_plans (fillup_no, plan_date, material_id, pat_number, description, qty_order, satuan, vendor_name, status)
    values (upper(trim(p->>'fillupNo')), coalesce(nullif(p->>'planDate','')::date, (now() at time zone 'Asia/Makassar')::date), m.id,
      trim(p->>'patNumber'), coalesce(nullif(trim(p->>'description'),''), m.description), coalesce(nullif(p->>'qtyOrder','')::numeric, 0),
      upper(coalesce(nullif(trim(p->>'satuan'),''), case m.base_uom when 'L' then 'LITER' else m.base_uom end, 'LITER')),
      upper(coalesce(nullif(trim(p->>'vendor'),''), v_vendor)), coalesce(nullif(p->>'status',''), 'Open'))
    returning id into v_id;
  else
    update public.fillup_plans set fillup_no = upper(trim(p->>'fillupNo')), plan_date = coalesce(nullif(p->>'planDate','')::date, plan_date),
      material_id = m.id, pat_number = trim(p->>'patNumber'), description = coalesce(nullif(trim(p->>'description'),''), m.description),
      qty_order = coalesce(nullif(p->>'qtyOrder','')::numeric, 0), satuan = upper(coalesce(nullif(trim(p->>'satuan'),''), satuan)),
      vendor_name = upper(coalesce(nullif(trim(p->>'vendor'),''), v_vendor)), status = coalesce(nullif(p->>'status',''), status), updated_at = now()
    where id = v_id;
  end if;
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.delete_plan(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['ADMIN']); v_old jsonb;
begin
  select to_jsonb(f) into v_old from public.fillup_plans f where id = p_id;
  delete from public.fillup_plans where id = p_id;
  if v_old is null then raise exception 'NOT_FOUND: Data tidak ditemukan.'; end if;
  perform app.audit('DELETE_PLAN', 'fillup_plans', p_id::text, v_old, null);
  return jsonb_build_object('id', p_id);
end $$;

-- ---------- IBC ----------
-- p: {id?, date, transactionType, vendor, noSj, slocAsal, tujuan, items:[{modelUnit, code, itemName, qty, unit, note}], condition, status,
--     pic, driver, vehicleNo, receivedBy, receivedDate, notes, photoPath}
create or replace function public.save_ibc(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['ADMIN','OPERATOR','OILMAN']); v_id uuid := nullif(p->>'id','')::uuid; it jsonb; v_qty numeric := 0;
  v_items jsonb := '[]'::jsonb; v_i int := 0; v_status text := upper(coalesce(nullif(p->>'status',''), 'KELUAR')); v_recv date; v_no text;
begin
  if coalesce(p->>'date','') = '' then raise exception 'VALIDATION: Tanggal keluar wajib diisi.'; end if;
  if coalesce(trim(p->>'transactionType'),'') = '' then raise exception 'VALIDATION: Jenis pergerakan IBC wajib diisi.'; end if;
  if coalesce(trim(p->>'slocAsal'),'') = '' then raise exception 'VALIDATION: SLOC asal wajib diisi.'; end if;
  if coalesce(trim(p->>'vendor'),'') = '' and coalesce(trim(p->>'tujuan'),'') = '' then raise exception 'VALIDATION: Vendor atau tujuan wajib diisi.'; end if;
  for it in select * from jsonb_array_elements(coalesce(p->'items','[]'::jsonb)) loop
    v_i := v_i + 1;
    if coalesce(trim(it->>'code'),'') = '' then raise exception 'VALIDATION: Kode Barang / No IBC pada baris % wajib diisi.', v_i; end if;
    if coalesce(nullif(it->>'qty','')::numeric, 0) <= 0 then raise exception 'VALIDATION: Qty IBC pada baris % harus lebih dari 0.', v_i; end if;
    v_qty := v_qty + (it->>'qty')::numeric;
    v_items := v_items || jsonb_build_object(
      'modelUnit', upper(coalesce(nullif(trim(it->>'modelUnit'),''), 'TRUCK LONGBED')), 'code', upper(trim(it->>'code')),
      'itemName', upper(coalesce(nullif(trim(it->>'itemName'),''), 'IBC KOSONG BEKAS')), 'qty', (it->>'qty')::numeric,
      'unit', upper(coalesce(nullif(trim(it->>'unit'),''), 'PC')), 'note', upper(coalesce(trim(it->>'note'), '')));
  end loop;
  if v_i = 0 then raise exception 'VALIDATION: Daftar detail IBC masih kosong.'; end if;
  if coalesce(trim(p->>'pic'),'') = '' then raise exception 'VALIDATION: Dibuat Oleh / PIC wajib diisi.'; end if;
  if v_status not in ('KELUAR','DALAM PERJALANAN','DITERIMA VENDOR','SELESAI','DIBATALKAN') then v_status := 'KELUAR'; end if;
  v_recv := nullif(p->>'receivedDate','')::date;
  if v_recv is null and v_status in ('DITERIMA VENDOR','SELESAI') then v_recv := (now() at time zone 'Asia/Makassar')::date; end if;
  if v_id is null then
    v_no := app.ogdc_id('IBC');
    insert into public.ibc_movements (ibc_no, trx_date, transaction_type, vendor_name, no_sj, sloc_asal, tujuan, qty_ibc, items, condition, status,
      pic, driver, vehicle_no, received_by, received_date, notes, photo_path, created_by, created_by_name)
    values (v_no, (p->>'date')::date, upper(trim(p->>'transactionType')), nullif(upper(trim(p->>'vendor')),''), nullif(trim(p->>'noSj'),''),
      upper(trim(p->>'slocAsal')), nullif(upper(trim(p->>'tujuan')),''), v_qty, v_items, upper(coalesce(nullif(trim(p->>'condition'),''), 'BAIK')),
      v_status, upper(trim(p->>'pic')), nullif(upper(trim(p->>'driver')),''), nullif(upper(trim(p->>'vehicleNo')),''),
      nullif(upper(trim(p->>'receivedBy')),''), v_recv, nullif(trim(p->>'notes'),''), nullif(p->>'photoPath',''), v_uid, app.profile_name(v_uid))
    returning id into v_id;
  else
    update public.ibc_movements set trx_date = (p->>'date')::date, transaction_type = upper(trim(p->>'transactionType')),
      vendor_name = nullif(upper(trim(p->>'vendor')),''), no_sj = nullif(trim(p->>'noSj'),''), sloc_asal = upper(trim(p->>'slocAsal')),
      tujuan = nullif(upper(trim(p->>'tujuan')),''), qty_ibc = v_qty, items = v_items, condition = upper(coalesce(nullif(trim(p->>'condition'),''), 'BAIK')),
      status = v_status, pic = upper(trim(p->>'pic')), driver = nullif(upper(trim(p->>'driver')),''), vehicle_no = nullif(upper(trim(p->>'vehicleNo')),''),
      received_by = nullif(upper(trim(p->>'receivedBy')),''), received_date = v_recv, notes = nullif(trim(p->>'notes'),''),
      photo_path = coalesce(nullif(p->>'photoPath',''), photo_path), updated_at = now()
    where id = v_id returning ibc_no into v_no;
    if not found then raise exception 'NOT_FOUND: Data IBC tidak ditemukan.'; end if;
  end if;
  return jsonb_build_object('id', v_id, 'ibc_no', v_no);
end $$;

-- ---------- User: set vendor untuk akun VENDOR ----------
create or replace function public.set_user_vendor(p_user uuid, p_vendor uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['SUPER_ADMIN']);
begin
  update public.profiles set vendor_id = p_vendor where id = p_user;
  return jsonb_build_object('id', p_user);
end $$;

-- ---------- grants ----------
do $$ declare f text; begin
  foreach f in array array['submit_trx(jsonb)','void_trx(uuid,text)','edit_trx(uuid,jsonb)','create_out_request(jsonb)',
    'decide_out_request(uuid,boolean,text)','cancel_out_request(uuid)','save_material(jsonb)','save_sloc(jsonb)','save_vendor_simple(jsonb)',
    'save_plan(jsonb)','delete_plan(uuid)','save_ibc(jsonb)','set_user_vendor(uuid,uuid)'] loop
    execute format('revoke execute on function public.%s from anon, public', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

do $$ declare t text; begin
  foreach t in array array['trx_headers','out_requests','ibc_movements'] loop
    begin execute format('alter publication supabase_realtime add table public.%I', t); exception when others then null; end;
  end loop;
end $$;
