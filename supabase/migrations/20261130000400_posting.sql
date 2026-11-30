-- =====================================================================
-- OILTRACK 0004 - Posting functions: opening stock, receiving, issuing,
-- MR, reversals, shifts. Every function is one atomic transaction.
-- Idempotency: advisory lock on the client key + lookup before insert.
-- =====================================================================

create or replace function app.wh() returns public.warehouses
language sql stable security definer set search_path = public as $$
  select * from public.warehouses
  where code = coalesce(app.setting('warehouse_code') #>> '{}', 'WH05') and is_active limit 1
$$;

create or replace function app.idem_lock(p_key uuid) returns void
language plpgsql volatile as $$
begin
  if p_key is null then raise exception 'IDEMPOTENCY_KEY_REQUIRED: idempotency_key wajib diisi'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_key::text, 0));
end $$;

create or replace function app.profile_name(p_uid uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(full_name, ''), email) from public.profiles where id = p_uid
$$;

-- Backdating is a supervisor privilege; operators always post "now".
create or replace function app.effective_ts(p_ts text) returns timestamptz
language plpgsql stable security definer set search_path = public as $$
declare v timestamptz;
begin
  if p_ts is null or p_ts = '' then return now(); end if;
  v := p_ts::timestamptz;
  if v > now() + interval '5 minutes' then raise exception 'TS_FUTURE: Waktu transaksi tidak boleh di masa depan'; end if;
  if v < now() - interval '15 minutes' and not app.has_role(array['SUPERVISOR']) then
    raise exception 'BACKDATE_FORBIDDEN: Hanya supervisor yang dapat mencatat transaksi mundur';
  end if;
  return v;
end $$;

-- ---------------------------------------------------------------------
-- Stock alert notifications for one material at a location
-- ---------------------------------------------------------------------
create or replace function app.refresh_stock_alert(p_material uuid, p_location uuid)
returns void language plpgsql security definer set search_path = public as $$
declare m public.materials; v_qty numeric; v_key text;
begin
  select * into m from public.materials where id = p_material;
  select coalesce(qty, 0) into v_qty from public.inventory_balances where material_id = p_material and location_id = p_location;
  v_qty := coalesce(v_qty, 0);
  v_key := 'STOCK:' || p_material || ':' || p_location;
  if v_qty = 0 then
    perform app.resolve_notification(v_key || ':CRITICAL'); perform app.resolve_notification(v_key || ':ROP');
    perform app.notify('STOCK', 'CRITICAL', 'Out of stock: ' || m.material_code, m.description || ' habis (0 ' || m.base_uom || ')',
      '/stock?material=' || m.id, v_key || ':OOS');
  elsif m.safety_stock is not null and v_qty <= m.safety_stock then
    perform app.resolve_notification(v_key || ':OOS'); perform app.resolve_notification(v_key || ':ROP');
    perform app.notify('STOCK', 'CRITICAL', 'Safety stock: ' || m.material_code,
      m.description || ' ' || v_qty || ' ' || m.base_uom || ' (safety ' || m.safety_stock || ')', '/stock?material=' || m.id, v_key || ':CRITICAL');
  elsif m.reorder_point is not null and v_qty <= m.reorder_point then
    perform app.resolve_notification(v_key || ':OOS'); perform app.resolve_notification(v_key || ':CRITICAL');
    perform app.notify('STOCK', 'WARNING', 'Reorder point: ' || m.material_code,
      m.description || ' ' || v_qty || ' ' || m.base_uom || ' (ROP ' || m.reorder_point || ')', '/stock?material=' || m.id, v_key || ':ROP');
  else
    perform app.resolve_notification(v_key || ':OOS'); perform app.resolve_notification(v_key || ':CRITICAL');
    perform app.resolve_notification(v_key || ':ROP');
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Opening stock (one-time per material/location; afterwards use adjustment)
-- p: {idempotency_key, location_id?, as_of?, items:[{material_id, qty}]}
-- ---------------------------------------------------------------------
create or replace function public.post_opening_stock(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid uuid := app.require_role(array['SUPERVISOR']);
  v_key uuid := (p->>'idempotency_key')::uuid;
  v_loc uuid := coalesce((p->>'location_id')::uuid, (app.wh()).location_id);
  v_ts timestamptz := app.effective_ts(p->>'as_of');
  it jsonb; v_count int := 0; v_ref uuid := v_key;
begin
  perform app.idem_lock(v_key);
  if exists (select 1 from public.stock_movements where ref_type = 'OPENING' and ref_id = v_ref) then
    return jsonb_build_object('duplicate', true, 'ref_id', v_ref);
  end if;
  for it in select * from jsonb_array_elements(p->'items') order by (value->>'material_id') loop
    if exists (select 1 from public.stock_movements where location_id = v_loc and material_id = (it->>'material_id')::uuid) then
      raise exception 'OPENING_EXISTS: Material % sudah memiliki histori stok. Gunakan Stock Adjustment.',
        (select material_code from public.materials where id = (it->>'material_id')::uuid);
    end if;
    if (it->>'qty')::numeric > 0 then
      perform app.apply_movement(v_loc, (it->>'material_id')::uuid, (it->>'qty')::numeric, 1::smallint,
        'OPENING', 'OPENING', v_ref, 'OPENING', null, false, 'Opening stock', null, v_ts);
      perform app.refresh_stock_alert((it->>'material_id')::uuid, v_loc);
      v_count := v_count + 1;
    end if;
  end loop;
  perform app.audit('OPENING_STOCK', 'inventory', v_ref::text, null, p, null);
  return jsonb_build_object('duplicate', false, 'ref_id', v_ref, 'lines', v_count);
end $$;

-- ---------------------------------------------------------------------
-- Fill Up recompute (fulfillment + workflow status after receipts)
-- ---------------------------------------------------------------------
create or replace function app.fillup_recompute(p_fillup uuid)
returns void language plpgsql security definer set search_path = public as $$
declare h public.fillup_headers; v_req numeric; v_rec numeric; v_out numeric; v_new text; v_ful text;
begin
  select * into h from public.fillup_headers where id = p_fillup for update;
  update public.fillup_items set fully_received_at = case
      when received_qty + cancelled_qty >= requested_qty then coalesce(fully_received_at, now()) else null end
  where fillup_id = p_fillup;
  select sum(requested_qty - cancelled_qty), sum(received_qty), sum(requested_qty - cancelled_qty - received_qty)
    into v_req, v_rec, v_out from public.fillup_items where fillup_id = p_fillup;
  v_ful := case when v_rec = 0 then 'NONE' when v_out <= 0 then 'FULL' else 'PARTIAL' end;
  v_new := h.status;
  if h.status in ('APPROVED','SENT_TO_VENDOR','CONFIRMED','IN_TRANSIT','PARTIAL_RECEIVED','FULLY_RECEIVED') then
    v_new := case v_ful when 'FULL' then 'FULLY_RECEIVED' when 'PARTIAL' then 'PARTIAL_RECEIVED'
             else case when h.status in ('PARTIAL_RECEIVED','FULLY_RECEIVED') then
               coalesce((select from_status from public.fillup_status_history where fillup_id = p_fillup
                         and to_status = 'PARTIAL_RECEIVED' order by created_at limit 1), 'SENT_TO_VENDOR')
             else h.status end end;
  end if;
  update public.fillup_headers set fulfillment_status = v_ful, status = v_new where id = p_fillup;
  if v_new <> h.status then
    insert into public.fillup_status_history (fillup_id, from_status, to_status, note, actor_id)
    values (p_fillup, h.status, v_new, 'Auto: receiving', auth.uid());
  end if;
  if v_ful = 'FULL' then perform app.resolve_notification('FU_OVERDUE:' || p_fillup); end if;
end $$;

-- ---------------------------------------------------------------------
-- Receiving
-- ---------------------------------------------------------------------
create or replace function public.check_duplicate_do(p_vendor uuid, p_do text)
returns table (receiving_no text, received_at timestamptz)
language sql stable security definer set search_path = public as $$
  select receiving_no, received_at from public.receiving_headers
  where vendor_id = p_vendor and lower(trim(vendor_do_no)) = lower(trim(p_do)) and status = 'POSTED'
$$;

create or replace function public.post_receiving(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid uuid := app.require_role(array['OPERATOR','SUPERVISOR']);
  v_key uuid := (p->>'idempotency_key')::uuid;
  v_wh public.warehouses := app.wh();
  v_vendor public.vendors;
  v_ts timestamptz;
  v_shift record;
  v_id uuid; v_no text; v_item_id uuid; v_line int := 0;
  it jsonb; al jsonb; fi record;
  v_alloc_sum numeric; v_accepted numeric; v_rejected numeric; v_received numeric;
  v_mat public.materials; v_cont public.containers; v_vendor_loc uuid;
  v_existing record;
begin
  perform app.idem_lock(v_key);
  select id, receiving_no into v_existing from public.receiving_headers where idempotency_key = v_key;
  if found then return jsonb_build_object('id', v_existing.id, 'receiving_no', v_existing.receiving_no, 'duplicate', true); end if;

  select * into v_vendor from public.vendors where id = (p->>'vendor_id')::uuid and is_active;
  if not found then raise exception 'VENDOR_INVALID: Vendor tidak ditemukan atau nonaktif'; end if;
  if coalesce(trim(p->>'vendor_do_no'), '') = '' then raise exception 'DO_REQUIRED: Nomor Delivery Order vendor wajib diisi'; end if;
  if jsonb_array_length(coalesce(p->'items', '[]'::jsonb)) = 0 then raise exception 'ITEMS_REQUIRED: Minimal satu material'; end if;

  if exists (select 1 from public.check_duplicate_do(v_vendor.id, p->>'vendor_do_no'))
     and not coalesce((p->>'confirm_duplicate_do')::boolean, false) then
    raise exception 'DUPLICATE_DO: Nomor DO % dari vendor % sudah pernah diposting. Konfirmasi untuk melanjutkan.',
      p->>'vendor_do_no', v_vendor.name;
  end if;

  v_ts := app.effective_ts(p->>'received_at');
  perform app.assert_shift_open(v_wh.id, v_ts);
  select * into v_shift from public.resolve_shift(v_ts);
  v_no := app.next_doc_no('RCV', v_ts);

  insert into public.receiving_headers (receiving_no, idempotency_key, received_at, operational_date, shift_no,
    vendor_id, warehouse_id, vendor_do_no, po_no, vehicle_no, driver_name, receiver_id, receiver_name, remarks, created_by)
  values (v_no, v_key, v_ts, v_shift.operational_date, v_shift.shift_no, v_vendor.id, v_wh.id,
    trim(p->>'vendor_do_no'), nullif(p->>'po_no',''), nullif(p->>'vehicle_no',''), nullif(p->>'driver_name',''),
    v_uid, coalesce(nullif(p->>'receiver_name',''), app.profile_name(v_uid)), nullif(p->>'remarks',''), v_uid)
  returning id into v_id;

  for it in select * from jsonb_array_elements(p->'items') order by (value->>'material_id') loop
    v_line := v_line + 1;
    select * into v_mat from public.materials where id = (it->>'material_id')::uuid and is_active;
    if not found then raise exception 'MATERIAL_INVALID: Material baris % tidak valid', v_line; end if;
    v_accepted := coalesce((it->>'accepted_qty')::numeric, 0);
    v_rejected := coalesce((it->>'rejected_qty')::numeric, 0);
    v_received := coalesce((it->>'received_qty')::numeric, v_accepted + v_rejected);
    if v_accepted < 0 or v_rejected < 0 or v_accepted + v_rejected <> v_received or v_received <= 0 then
      raise exception 'QTY_INVALID: % - Received harus = Accepted + Rejected dan > 0', v_mat.material_code;
    end if;

    insert into public.receiving_items (receiving_id, line_no, material_id, received_qty, accepted_qty, rejected_qty, uom,
      packaging_type, packaging_count, container_id, batch_no, non_fillup_reason, notes)
    values (v_id, v_line, v_mat.id, v_received, v_accepted, v_rejected, v_mat.base_uom,
      coalesce(nullif(it->>'packaging_type',''), v_mat.packaging_type), nullif(it->>'packaging_count','')::numeric,
      nullif(it->>'container_id','')::uuid, nullif(it->>'batch_no',''), nullif(it->>'non_fillup_reason',''), nullif(it->>'notes',''))
    returning id into v_item_id;

    -- Fill Up allocation (accepted qty only)
    v_alloc_sum := 0;
    for al in select * from jsonb_array_elements(coalesce(it->'allocations', '[]'::jsonb)) loop
      if coalesce((al->>'qty')::numeric, 0) <= 0 then continue; end if;
      select fi2.*, fh.vendor_id, fh.status as h_status, fh.fillup_no into fi
        from public.fillup_items fi2 join public.fillup_headers fh on fh.id = fi2.fillup_id
       where fi2.id = (al->>'fillup_item_id')::uuid for update of fi2;
      if not found then raise exception 'FILLUP_INVALID: Referensi Fill Up tidak ditemukan'; end if;
      if fi.vendor_id <> v_vendor.id then raise exception 'FILLUP_VENDOR_MISMATCH: Fill Up % bukan milik vendor %', fi.fillup_no, v_vendor.name; end if;
      if fi.material_id <> v_mat.id then raise exception 'FILLUP_MATERIAL_MISMATCH: Material % tidak ada di Fill Up %', v_mat.material_code, fi.fillup_no; end if;
      if fi.h_status not in ('APPROVED','SENT_TO_VENDOR','CONFIRMED','IN_TRANSIT','PARTIAL_RECEIVED') then
        raise exception 'FILLUP_STATUS: Fill Up % berstatus %, tidak bisa menerima barang', fi.fillup_no, fi.h_status;
      end if;
      if (al->>'qty')::numeric > fi.requested_qty - fi.received_qty - fi.cancelled_qty then
        raise exception 'OVER_OUTSTANDING: Alokasi % melebihi outstanding Fill Up % (% %). Catat kelebihan sebagai penerimaan non-Fill Up dengan alasan.',
          (al->>'qty')::numeric, fi.fillup_no, fi.requested_qty - fi.received_qty - fi.cancelled_qty, v_mat.base_uom;
      end if;
      update public.fillup_items set received_qty = received_qty + (al->>'qty')::numeric where id = fi.id;
      insert into public.fillup_receiving_allocations (receiving_item_id, fillup_item_id, qty)
      values (v_item_id, fi.id, (al->>'qty')::numeric);
      v_alloc_sum := v_alloc_sum + (al->>'qty')::numeric;
      perform app.fillup_recompute(fi.fillup_id);
    end loop;

    if v_alloc_sum > v_accepted then
      raise exception 'ALLOC_EXCEEDS_ACCEPTED: Total alokasi Fill Up % melebihi accepted qty %', v_mat.material_code, v_accepted;
    end if;
    if v_accepted > v_alloc_sum and coalesce(trim(it->>'non_fillup_reason'), '') = '' then
      raise exception 'NON_FILLUP_REASON_REQUIRED: % - % % tidak dialokasikan ke Fill Up. Isi alasan penerimaan non-Fill Up.',
        v_mat.material_code, v_accepted - v_alloc_sum, v_mat.base_uom;
    end if;

    if v_accepted > 0 then
      perform app.apply_movement(v_wh.location_id, v_mat.id, v_accepted, 1::smallint, 'RECEIVING', 'RECEIVING',
        v_id, v_no, v_item_id, false, null, null, v_ts);
      perform app.refresh_stock_alert(v_mat.id, v_wh.location_id);
    end if;

    -- Container arriving with this receipt
    if nullif(it->>'container_id','') is not null then
      select * into v_cont from public.containers where id = (it->>'container_id')::uuid for update;
      if not found then raise exception 'CONTAINER_INVALID: Container tidak ditemukan'; end if;
      if v_cont.owner_vendor_id <> v_vendor.id then
        raise exception 'CONTAINER_VENDOR_MISMATCH: Container % milik vendor lain', v_cont.serial_no;
      end if;
      insert into public.container_movements (container_id, moved_at, movement_kind, from_location_id, to_location_id,
        from_status, to_status, content_status, physical_condition, custody, ref_type, ref_id, ref_no, created_by)
      values (v_cont.id, v_ts, 'VENDOR_TO_WH', v_cont.current_location_id, v_wh.location_id, v_cont.status, 'AT_WH05',
        'FULL', v_cont.physical_condition, 'WH05', 'RECEIVING', v_id, v_no, v_uid);
      update public.containers set current_location_id = v_wh.location_id, status = 'AT_WH05', content_status = 'FULL',
        content_material_id = v_mat.id, current_custody = 'WH05', last_received_at = v_ts, last_movement_at = v_ts,
        expected_return_date = (v_ts at time zone app.tz())::date + coalesce((app.setting('container_return_days') #>> '{}')::int, 30)
      where id = v_cont.id;
    end if;
  end loop;

  perform app.audit('POST', 'receiving', v_id::text, null, p, null);
  return jsonb_build_object('id', v_id, 'receiving_no', v_no, 'duplicate', false);
end $$;

-- ---------------------------------------------------------------------
-- Issuing (+ automatic Material Request)
-- ---------------------------------------------------------------------
create or replace function public.post_issuing(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid uuid := app.require_role(array['OPERATOR','SUPERVISOR']);
  v_key uuid := (p->>'idempotency_key')::uuid;
  v_wh public.warehouses := app.wh();
  v_ts timestamptz; v_shift record;
  v_id uuid; v_no text; v_mr_id uuid; v_mr_no text; v_line int := 0;
  it jsonb; v_mat public.materials; v_bal numeric; v_item uuid;
  v_dept public.departments; v_existing record;
begin
  perform app.idem_lock(v_key);
  select h.id, h.issuing_no, m.mr_no into v_existing
    from public.issuing_headers h left join public.material_requests m on m.issuing_id = h.id
   where h.idempotency_key = v_key;
  if found then
    return jsonb_build_object('id', v_existing.id, 'issuing_no', v_existing.issuing_no, 'mr_no', v_existing.mr_no, 'duplicate', true);
  end if;

  select * into v_dept from public.departments where id = (p->>'department_id')::uuid and is_active;
  if not found then raise exception 'DEPARTMENT_REQUIRED: Departemen wajib dipilih'; end if;
  if coalesce(trim(p->>'requester_name'), '') = '' then raise exception 'REQUESTER_REQUIRED: Nama requester wajib diisi'; end if;
  if jsonb_array_length(coalesce(p->'items', '[]'::jsonb)) = 0 then raise exception 'ITEMS_REQUIRED: Minimal satu material'; end if;
  if (select count(*) <> count(distinct value->>'material_id') from jsonb_array_elements(p->'items')) then
    raise exception 'DUPLICATE_LINE: Material yang sama muncul lebih dari sekali. Gabungkan quantity-nya.';
  end if;

  v_ts := app.effective_ts(p->>'issued_at');
  perform app.assert_shift_open(v_wh.id, v_ts);
  select * into v_shift from public.resolve_shift(v_ts);
  v_no := app.next_doc_no('ISS', v_ts);

  insert into public.issuing_headers (issuing_no, idempotency_key, issued_at, operational_date, shift_no, warehouse_id,
    department_id, destination_location_id, destination_text, requester_name, employee_id, equipment_no, cost_center,
    work_order_no, pic_id, pic_name, purpose, remarks, created_by)
  values (v_no, v_key, v_ts, v_shift.operational_date, v_shift.shift_no, v_wh.id, v_dept.id,
    nullif(p->>'destination_location_id','')::uuid, nullif(p->>'destination_text',''), trim(p->>'requester_name'),
    nullif(p->>'employee_id',''), nullif(p->>'equipment_no',''), coalesce(nullif(p->>'cost_center',''), v_dept.cost_center),
    nullif(p->>'work_order_no',''), v_uid, coalesce(nullif(p->>'pic_name',''), app.profile_name(v_uid)),
    nullif(p->>'purpose',''), nullif(p->>'remarks',''), v_uid)
  returning id into v_id;

  v_mr_no := app.next_doc_no('MR', v_ts);
  insert into public.material_requests (mr_no, issuing_id, request_date, department_id, requester_name, warehouse_id,
    cost_center, equipment_no, purpose, prepared_by, status)
  values (v_mr_no, v_id, v_shift.operational_date, v_dept.id, trim(p->>'requester_name'), v_wh.id,
    coalesce(nullif(p->>'cost_center',''), v_dept.cost_center), nullif(p->>'equipment_no',''), nullif(p->>'purpose',''),
    app.profile_name(v_uid), 'GENERATED')
  returning id into v_mr_id;

  -- deterministic lock order (material_id) avoids deadlocks between concurrent issuings
  for it in select * from jsonb_array_elements(p->'items') order by (value->>'material_id') loop
    v_line := v_line + 1;
    select * into v_mat from public.materials where id = (it->>'material_id')::uuid and is_active;
    if not found then raise exception 'MATERIAL_INVALID: Material baris % tidak valid', v_line; end if;
    if coalesce((it->>'issued_qty')::numeric, 0) <= 0 then raise exception 'QTY_INVALID: Issued qty % harus > 0', v_mat.material_code; end if;
    select qty into v_bal from public.inventory_balances where location_id = v_wh.location_id and material_id = v_mat.id;
    insert into public.issuing_items (issuing_id, line_no, material_id, stock_before, requested_qty, issued_qty, uom, packaging, notes)
    values (v_id, v_line, v_mat.id, coalesce(v_bal, 0), coalesce(nullif(it->>'requested_qty','')::numeric, (it->>'issued_qty')::numeric),
      (it->>'issued_qty')::numeric, v_mat.base_uom, nullif(it->>'packaging',''), nullif(it->>'notes',''))
    returning id into v_item;
    -- apply_movement re-checks the locked balance: no negative stock even under concurrency
    perform app.apply_movement(v_wh.location_id, v_mat.id, (it->>'issued_qty')::numeric, (-1)::smallint, 'ISSUING', 'ISSUING',
      v_id, v_no, v_item, true, null, null, v_ts);
    insert into public.material_request_items (mr_id, line_no, material_id, qty, uom)
    values (v_mr_id, v_line, v_mat.id, (it->>'issued_qty')::numeric, v_mat.base_uom);
    perform app.refresh_stock_alert(v_mat.id, v_wh.location_id);
  end loop;

  perform app.notify('MR', 'INFO', 'MR menunggu approval: ' || v_mr_no, 'Dari issuing ' || v_no, '/documents/mr/' || v_mr_id,
    'MR_PENDING:' || v_mr_id, 'SUPERVISOR');
  perform app.audit('POST', 'issuing', v_id::text, null, p, null);
  return jsonb_build_object('id', v_id, 'issuing_no', v_no, 'mr_id', v_mr_id, 'mr_no', v_mr_no, 'duplicate', false);
end $$;

-- ---------------------------------------------------------------------
-- Reversals (supervisor, reason mandatory, never delete)
-- ---------------------------------------------------------------------
create or replace function public.reverse_issuing(p_id uuid, p_reason text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['SUPERVISOR']); h public.issuing_headers; m record;
begin
  if coalesce(trim(p_reason), '') = '' then raise exception 'REASON_REQUIRED: Alasan reversal wajib diisi'; end if;
  select * into h from public.issuing_headers where id = p_id for update;
  if not found then raise exception 'NOT_FOUND: Issuing tidak ditemukan'; end if;
  if h.status = 'REVERSED' then raise exception 'ALREADY_REVERSED: Issuing % sudah di-reverse', h.issuing_no; end if;
  for m in select * from public.stock_movements where ref_type = 'ISSUING' and ref_id = p_id and reversal_of is null order by material_id loop
    perform app.apply_movement(m.location_id, m.material_id, m.qty, 1::smallint, 'REVERSAL_IN', 'ISSUING', p_id,
      h.issuing_no, m.ref_line_id, false, 'Reversal: ' || p_reason, m.id, now());
    perform app.refresh_stock_alert(m.material_id, m.location_id);
  end loop;
  update public.issuing_headers set status = 'REVERSED', reversed_at = now(), reversed_by = v_uid, reversal_reason = p_reason where id = p_id;
  update public.material_requests set status = 'VOIDED', void_reason = 'Issuing reversed: ' || p_reason where issuing_id = p_id;
  insert into public.approval_logs (entity_type, entity_id, action, from_status, to_status, reason, actor_id)
  values ('ISSUING', p_id, 'REVERSE', 'POSTED', 'REVERSED', p_reason, v_uid);
  perform app.audit('REVERSE', 'issuing', p_id::text, to_jsonb(h), null, p_reason);
  return jsonb_build_object('id', p_id, 'status', 'REVERSED');
end $$;

create or replace function public.reverse_receiving(p_id uuid, p_reason text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['SUPERVISOR']); h public.receiving_headers; m record; a record;
begin
  if coalesce(trim(p_reason), '') = '' then raise exception 'REASON_REQUIRED: Alasan reversal wajib diisi'; end if;
  select * into h from public.receiving_headers where id = p_id for update;
  if not found then raise exception 'NOT_FOUND: Receiving tidak ditemukan'; end if;
  if h.status = 'REVERSED' then raise exception 'ALREADY_REVERSED: Receiving % sudah di-reverse', h.receiving_no; end if;
  for m in select * from public.stock_movements where ref_type = 'RECEIVING' and ref_id = p_id and reversal_of is null order by material_id loop
    perform app.apply_movement(m.location_id, m.material_id, m.qty, (-1)::smallint, 'REVERSAL_OUT', 'RECEIVING', p_id,
      h.receiving_no, m.ref_line_id, false, 'Reversal: ' || p_reason, m.id, now());
    perform app.refresh_stock_alert(m.material_id, m.location_id);
  end loop;
  for a in select fa.*, fi.fillup_id from public.fillup_receiving_allocations fa
             join public.receiving_items ri on ri.id = fa.receiving_item_id
             join public.fillup_items fi on fi.id = fa.fillup_item_id
            where ri.receiving_id = p_id and not fa.is_reversed loop
    update public.fillup_items set received_qty = received_qty - a.qty where id = a.fillup_item_id;
    update public.fillup_receiving_allocations set is_reversed = true where id = a.id;
    perform app.fillup_recompute(a.fillup_id);
  end loop;
  update public.receiving_headers set status = 'REVERSED', reversed_at = now(), reversed_by = v_uid, reversal_reason = p_reason where id = p_id;
  insert into public.approval_logs (entity_type, entity_id, action, from_status, to_status, reason, actor_id)
  values ('RECEIVING', p_id, 'REVERSE', 'POSTED', 'REVERSED', p_reason, v_uid);
  perform app.audit('REVERSE', 'receiving', p_id::text, to_jsonb(h), null, p_reason);
  return jsonb_build_object('id', p_id, 'status', 'REVERSED');
end $$;

-- ---------------------------------------------------------------------
-- Material Request approval
-- ---------------------------------------------------------------------
create or replace function public.set_mr_status(p_id uuid, p_status text, p_reason text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid; r public.material_requests;
begin
  select * into r from public.material_requests where id = p_id for update;
  if not found then raise exception 'NOT_FOUND: MR tidak ditemukan'; end if;
  if p_status = 'PENDING_APPROVAL' then
    v_uid := app.require_role(array['OPERATOR','SUPERVISOR']);
    if r.status <> 'GENERATED' then raise exception 'MR_STATUS: MR harus berstatus GENERATED'; end if;
  elsif p_status = 'APPROVED' then
    v_uid := app.require_role(array['SUPERVISOR']);
    if r.status not in ('GENERATED','PENDING_APPROVAL') then raise exception 'MR_STATUS: MR % tidak bisa di-approve', r.status; end if;
    update public.material_requests set approved_by = app.profile_name(v_uid), checked_by = coalesce(checked_by, app.profile_name(v_uid)) where id = p_id;
    perform app.resolve_notification('MR_PENDING:' || p_id);
  elsif p_status = 'VOIDED' then
    v_uid := app.require_role(array['SUPERVISOR']);
    if coalesce(trim(p_reason), '') = '' then raise exception 'REASON_REQUIRED: Alasan void wajib diisi'; end if;
    perform app.resolve_notification('MR_PENDING:' || p_id);
  else raise exception 'MR_STATUS: Status % tidak valid', p_status; end if;
  update public.material_requests set status = p_status, void_reason = coalesce(p_reason, void_reason) where id = p_id;
  insert into public.approval_logs (entity_type, entity_id, action, from_status, to_status, reason, actor_id)
  values ('MR', p_id, p_status, r.status, p_status, p_reason, v_uid);
  return jsonb_build_object('id', p_id, 'status', p_status);
end $$;

-- ---------------------------------------------------------------------
-- Shifts: open, close (versioned snapshots), reopen, daily consolidation
-- ---------------------------------------------------------------------
create or replace function public.open_shift(p_date date default null, p_shift smallint default null, p_pic_name text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['OPERATOR','SUPERVISOR']); v_wh public.warehouses := app.wh(); s record; v_id uuid;
begin
  if p_date is null or p_shift is null then select * into s from public.resolve_shift(now()); p_date := s.operational_date; p_shift := s.shift_no; end if;
  insert into public.operational_shifts (warehouse_id, operational_date, shift_no, status, pic_id, pic_name, opened_by)
  values (v_wh.id, p_date, p_shift, 'OPEN', v_uid, coalesce(p_pic_name, app.profile_name(v_uid)), v_uid)
  on conflict (warehouse_id, operational_date, shift_no) do update set pic_name = coalesce(excluded.pic_name, operational_shifts.pic_name)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'operational_date', p_date, 'shift_no', p_shift);
end $$;

create or replace function app.shift_summary(p_location uuid, p_start timestamptz, p_end timestamptz)
returns table (material_id uuid, opening_qty numeric, receiving_qty numeric, issuing_qty numeric, transfer_in_qty numeric,
  transfer_out_qty numeric, adjustment_in_qty numeric, adjustment_out_qty numeric, closing_qty numeric)
language sql stable security definer set search_path = public as $$
  with mats as (
    select distinct material_id from public.stock_movements where location_id = p_location and occurred_at < p_end
  ), agg as (
    select m.material_id,
      coalesce(sum(sm.signed_qty) filter (where sm.occurred_at < p_start), 0) as opening_qty,
      coalesce(sum(sm.signed_qty) filter (where sm.occurred_at >= p_start and sm.movement_type in ('RECEIVING','OPENING')), 0)
        - coalesce(sum(sm.qty) filter (where sm.occurred_at >= p_start and sm.movement_type = 'REVERSAL_OUT' and sm.ref_type = 'RECEIVING'), 0) as receiving_qty,
      coalesce(sum(sm.qty) filter (where sm.occurred_at >= p_start and sm.movement_type = 'ISSUING'), 0)
        - coalesce(sum(sm.qty) filter (where sm.occurred_at >= p_start and sm.movement_type = 'REVERSAL_IN' and sm.ref_type = 'ISSUING'), 0) as issuing_qty,
      coalesce(sum(sm.qty) filter (where sm.occurred_at >= p_start and sm.movement_type = 'TRANSFER_IN'), 0) as transfer_in_qty,
      coalesce(sum(sm.qty) filter (where sm.occurred_at >= p_start and sm.movement_type = 'TRANSFER_OUT'), 0) as transfer_out_qty,
      coalesce(sum(sm.qty) filter (where sm.occurred_at >= p_start and sm.movement_type = 'ADJUSTMENT_IN'), 0) as adjustment_in_qty,
      coalesce(sum(sm.qty) filter (where sm.occurred_at >= p_start and sm.movement_type = 'ADJUSTMENT_OUT'), 0) as adjustment_out_qty,
      coalesce(sum(sm.signed_qty), 0) as closing_qty
    from mats m
    join public.stock_movements sm on sm.material_id = m.material_id and sm.location_id = p_location and sm.occurred_at < p_end
    group by m.material_id
  ) select * from agg
$$;

create or replace function public.close_shift(p_shift_id uuid, p_notes text default null, p_handover_notes text default null, p_handover_to text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid uuid := app.require_role(array['OPERATOR','SUPERVISOR']);
  s public.operational_shifts; b record; v_ver int; v_end timestamptz; v_wh public.warehouses := app.wh();
  v_last smallint;
begin
  select * into s from public.operational_shifts where id = p_shift_id for update;
  if not found then raise exception 'NOT_FOUND: Shift tidak ditemukan'; end if;
  if s.status = 'CLOSED' then raise exception 'SHIFT_CLOSED: Shift sudah ditutup'; end if;
  select * into b from public.shift_bounds(s.operational_date, s.shift_no);
  v_end := least(b.shift_end, now());
  v_ver := s.version + 1;
  update public.shift_stock_snapshots set is_current = false where shift_id = s.id and is_current;
  insert into public.shift_stock_snapshots (shift_id, version, location_id, material_id, opening_qty, receiving_qty, issuing_qty,
    transfer_in_qty, transfer_out_qty, adjustment_in_qty, adjustment_out_qty, closing_qty, created_by)
  select s.id, v_ver, v_wh.location_id, x.material_id, x.opening_qty, x.receiving_qty, x.issuing_qty, x.transfer_in_qty,
         x.transfer_out_qty, x.adjustment_in_qty, x.adjustment_out_qty, x.closing_qty, v_uid
  from app.shift_summary(v_wh.location_id, b.shift_start, b.shift_end) x;
  update public.operational_shifts set status = 'CLOSED', closed_at = now(), closed_by = v_uid, version = v_ver,
    notes = coalesce(p_notes, notes), handover_notes = coalesce(p_handover_notes, handover_notes),
    handover_to = coalesce(p_handover_to, handover_to)
  where id = s.id;
  perform app.resolve_notification('SHIFT_OPEN:' || s.operational_date || ':' || s.shift_no);
  select max(shift_no) into v_last from public.shift_definitions where is_active;
  if s.shift_no = v_last then perform app.consolidate_daily(s.operational_date); end if;
  perform app.audit('CLOSE', 'operational_shifts', s.id::text, to_jsonb(s), jsonb_build_object('version', v_ver), p_notes);
  return jsonb_build_object('id', s.id, 'version', v_ver, 'status', 'CLOSED');
end $$;

create or replace function app.consolidate_daily(p_date date)
returns void language plpgsql security definer set search_path = public as $$
declare v_wh public.warehouses := app.wh(); v_first smallint; v_last smallint; v_start timestamptz; v_end timestamptz; v_ver int;
begin
  select min(shift_no), max(shift_no) into v_first, v_last from public.shift_definitions where is_active;
  select shift_start into v_start from public.shift_bounds(p_date, v_first);
  select shift_end into v_end from public.shift_bounds(p_date, v_last);
  select coalesce(max(version), 0) + 1 into v_ver from public.daily_stock_snapshots where warehouse_id = v_wh.id and operational_date = p_date;
  update public.daily_stock_snapshots set is_current = false where warehouse_id = v_wh.id and operational_date = p_date;
  insert into public.daily_stock_snapshots (warehouse_id, operational_date, version, location_id, material_id, opening_qty,
    receiving_qty, issuing_qty, transfer_in_qty, transfer_out_qty, adjustment_in_qty, adjustment_out_qty, closing_qty)
  select v_wh.id, p_date, v_ver, v_wh.location_id, x.material_id, x.opening_qty, x.receiving_qty, x.issuing_qty,
         x.transfer_in_qty, x.transfer_out_qty, x.adjustment_in_qty, x.adjustment_out_qty, x.closing_qty
  from app.shift_summary(v_wh.location_id, v_start, v_end) x;
end $$;

create or replace function public.reopen_shift(p_shift_id uuid, p_reason text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['SUPERVISOR']); s public.operational_shifts;
begin
  if coalesce(trim(p_reason), '') = '' then raise exception 'REASON_REQUIRED: Alasan reopen wajib diisi'; end if;
  select * into s from public.operational_shifts where id = p_shift_id for update;
  if s.status <> 'CLOSED' then raise exception 'SHIFT_NOT_CLOSED: Shift belum ditutup'; end if;
  -- previous snapshot rows are kept (is_current stays true until the next close creates a new version)
  update public.operational_shifts set status = 'REOPENED', reopen_reason = p_reason, reopened_by = v_uid, reopened_at = now() where id = s.id;
  insert into public.approval_logs (entity_type, entity_id, action, from_status, to_status, reason, actor_id)
  values ('SHIFT', s.id, 'REOPEN', 'CLOSED', 'REOPENED', p_reason, v_uid);
  perform app.audit('REOPEN', 'operational_shifts', s.id::text, to_jsonb(s), null, p_reason);
  return jsonb_build_object('id', s.id, 'status', 'REOPENED');
end $$;

-- Live (not yet closed) shift summary for the UI
create or replace function public.get_shift_summary(p_date date, p_shift smallint)
returns table (material_id uuid, material_code text, description text, uom text, opening_qty numeric, receiving_qty numeric,
  issuing_qty numeric, transfer_in_qty numeric, transfer_out_qty numeric, adjustment_in_qty numeric, adjustment_out_qty numeric, closing_qty numeric)
language plpgsql stable security definer set search_path = public as $$
declare b record; v_wh public.warehouses := app.wh();
begin
  if not app.is_active_user() then raise exception 'AUTH_REQUIRED'; end if;
  select * into b from public.shift_bounds(p_date, p_shift);
  return query select x.material_id, m.material_code, m.description, m.base_uom, x.opening_qty, x.receiving_qty, x.issuing_qty,
    x.transfer_in_qty, x.transfer_out_qty, x.adjustment_in_qty, x.adjustment_out_qty, x.closing_qty
  from app.shift_summary(v_wh.location_id, b.shift_start, b.shift_end) x join public.materials m on m.id = x.material_id
  order by m.material_code;
end $$;
