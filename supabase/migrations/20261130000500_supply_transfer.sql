-- =====================================================================
-- OILTRACK 0005 - Fill Up, email outbox, transfer, opname/adjustment,
-- containers & delivery notes
-- =====================================================================

-- ---------------------------------------------------------------------
-- Fill Up
-- ---------------------------------------------------------------------
create or replace function app.fillup_log(p_id uuid, p_from text, p_to text, p_note text)
returns void language sql security definer set search_path = public as $$
  insert into public.fillup_status_history (fillup_id, from_status, to_status, note, actor_id)
  values (p_id, p_from, p_to, p_note, auth.uid())
$$;

-- Avg daily consumption over rolling window (configurable, default 30 days)
create or replace function public.avg_daily_consumption(p_material uuid, p_days int default null)
returns numeric language sql stable security definer set search_path = public as $$
  select round(coalesce(sum(case when movement_type = 'ISSUING' then qty
                                when movement_type = 'REVERSAL_IN' and ref_type = 'ISSUING' then -qty else 0 end), 0)
               / greatest(coalesce(p_days, (app.setting('consumption_window_days') #>> '{}')::int, 30), 1), 3)
  from public.stock_movements
  where material_id = p_material
    and occurred_at >= now() - make_interval(days => coalesce(p_days, (app.setting('consumption_window_days') #>> '{}')::int, 30))
$$;

create or replace function public.open_outstanding(p_material uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(fi.requested_qty - fi.received_qty - fi.cancelled_qty), 0)
  from public.fillup_items fi join public.fillup_headers fh on fh.id = fi.fillup_id
  where fi.material_id = p_material
    and fh.status in ('PENDING_APPROVAL','APPROVED','SENT_TO_VENDOR','CONFIRMED','IN_TRANSIT','PARTIAL_RECEIVED','ON_HOLD')
$$;

create or replace function public.get_restock_suggestions(p_vendor uuid default null)
returns table (material_id uuid, material_code text, description text, uom text, packaging text, current_stock numeric,
  safety_stock numeric, reorder_point numeric, max_stock numeric, avg_daily_consumption numeric, open_outstanding numeric,
  suggested_qty numeric, has_active_fillup boolean, preferred_vendor_id uuid)
language sql stable security definer set search_path = public as $$
  select m.id, m.material_code, m.description, m.base_uom, m.packaging_type,
         coalesce(b.qty, 0), m.safety_stock, m.reorder_point, m.max_stock,
         public.avg_daily_consumption(m.id), public.open_outstanding(m.id),
         case when m.max_stock is null then null
              else greatest(m.max_stock - coalesce(b.qty, 0) - public.open_outstanding(m.id), 0) end,
         public.open_outstanding(m.id) > 0, m.preferred_vendor_id
  from public.materials m
  left join public.inventory_balances b on b.material_id = m.id and b.location_id = (app.wh()).location_id
  where m.is_active and app.is_active_user()
    and (p_vendor is null or m.preferred_vendor_id = p_vendor or m.alternative_vendor_id = p_vendor
         or exists (select 1 from public.vendor_materials vm where vm.vendor_id = p_vendor and vm.material_id = m.id))
  order by m.material_code
$$;

-- p: {id?, idempotency_key, vendor_id, eta_date, priority, remarks, items:[{material_id, requested_qty, required_date, notes, suggested_qty}]}
create or replace function public.save_fillup(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid uuid := app.require_role(array['SUPPLY_PIC','SUPERVISOR']);
  v_id uuid := nullif(p->>'id','')::uuid; h public.fillup_headers; it jsonb; v_line int := 0; v_mat public.materials;
  v_key uuid := nullif(p->>'idempotency_key','')::uuid; v_wh public.warehouses := app.wh(); v_bal numeric;
begin
  if v_id is null then
    perform app.idem_lock(v_key);
    select * into h from public.fillup_headers where idempotency_key = v_key;
    if found then return jsonb_build_object('id', h.id, 'duplicate', true); end if;
    insert into public.fillup_headers (idempotency_key, vendor_id, warehouse_id, eta_date, priority, remarks, requester_id, created_by)
    values (v_key, (p->>'vendor_id')::uuid, v_wh.id, nullif(p->>'eta_date','')::date, coalesce(nullif(p->>'priority',''), 'NORMAL'),
      nullif(p->>'remarks',''), v_uid, v_uid)
    returning id into v_id;
    perform app.fillup_log(v_id, null, 'DRAFT', 'Created');
  else
    select * into h from public.fillup_headers where id = v_id for update;
    if h.status <> 'DRAFT' then raise exception 'FILLUP_LOCKED: Hanya Fill Up DRAFT yang bisa diubah'; end if;
    update public.fillup_headers set vendor_id = (p->>'vendor_id')::uuid, eta_date = nullif(p->>'eta_date','')::date,
      priority = coalesce(nullif(p->>'priority',''), 'NORMAL'), remarks = nullif(p->>'remarks','') where id = v_id;
    delete from public.fillup_items where fillup_id = v_id;
  end if;

  if (select count(*) <> count(distinct value->>'material_id') from jsonb_array_elements(coalesce(p->'items','[]'::jsonb))) then
    raise exception 'DUPLICATE_LINE: Material yang sama muncul lebih dari sekali';
  end if;
  for it in select * from jsonb_array_elements(coalesce(p->'items','[]'::jsonb)) loop
    v_line := v_line + 1;
    select * into v_mat from public.materials where id = (it->>'material_id')::uuid and is_active;
    if not found then raise exception 'MATERIAL_INVALID: Material baris % tidak valid', v_line; end if;
    select qty into v_bal from public.inventory_balances where material_id = v_mat.id and location_id = v_wh.location_id;
    insert into public.fillup_items (fillup_id, line_no, material_id, uom, packaging, stock_at_request, safety_stock_at_request,
      avg_daily_consumption, existing_outstanding, suggested_qty, requested_qty, required_date, notes)
    values (v_id, v_line, v_mat.id, v_mat.base_uom, v_mat.packaging_type, coalesce(v_bal, 0), v_mat.safety_stock,
      public.avg_daily_consumption(v_mat.id), public.open_outstanding(v_mat.id), nullif(it->>'suggested_qty','')::numeric,
      (it->>'requested_qty')::numeric, coalesce(nullif(it->>'required_date','')::date, nullif(p->>'eta_date','')::date), nullif(it->>'notes',''));
  end loop;
  return jsonb_build_object('id', v_id, 'duplicate', false);
end $$;

create or replace function public.fillup_transition(p_id uuid, p_action text, p_reason text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid; h public.fillup_headers; v_to text; v_items int;
begin
  select * into h from public.fillup_headers where id = p_id for update;
  if not found then raise exception 'NOT_FOUND: Fill Up tidak ditemukan'; end if;
  case p_action
    when 'SUBMIT' then
      v_uid := app.require_role(array['SUPPLY_PIC','SUPERVISOR']);
      if h.status <> 'DRAFT' then raise exception 'FILLUP_STATUS: Hanya DRAFT yang bisa disubmit'; end if;
      select count(*) into v_items from public.fillup_items where fillup_id = p_id;
      if v_items = 0 then raise exception 'ITEMS_REQUIRED: Fill Up belum memiliki material'; end if;
      v_to := 'PENDING_APPROVAL';
      update public.fillup_headers set fillup_no = coalesce(fillup_no, app.next_doc_no('FU')), approval_status = 'PENDING' where id = p_id;
      perform app.notify('FILLUP', 'INFO', 'Fill Up menunggu approval', (select fillup_no from public.fillup_headers where id = p_id),
        '/supply/fillup/' || p_id, 'FU_APPROVAL:' || p_id, 'SUPERVISOR');
    when 'APPROVE' then
      v_uid := app.require_role(array['SUPERVISOR']);
      if h.status <> 'PENDING_APPROVAL' then raise exception 'FILLUP_STATUS: Fill Up tidak dalam status pending approval'; end if;
      v_to := 'APPROVED';
      update public.fillup_headers set approval_status = 'APPROVED', approver_id = v_uid, approved_at = now() where id = p_id;
      perform app.resolve_notification('FU_APPROVAL:' || p_id);
    when 'REJECT' then
      v_uid := app.require_role(array['SUPERVISOR']);
      if h.status <> 'PENDING_APPROVAL' then raise exception 'FILLUP_STATUS: Fill Up tidak dalam status pending approval'; end if;
      if coalesce(trim(p_reason),'') = '' then raise exception 'REASON_REQUIRED: Alasan reject wajib diisi'; end if;
      v_to := 'REJECTED';
      update public.fillup_headers set approval_status = 'REJECTED', approver_id = v_uid, approved_at = now() where id = p_id;
      perform app.resolve_notification('FU_APPROVAL:' || p_id);
    when 'MARK_SENT' then  -- manual send (outside the app) after approval
      v_uid := app.require_role(array['SUPPLY_PIC','SUPERVISOR']);
      if h.status <> 'APPROVED' then raise exception 'FILLUP_STATUS: Fill Up harus APPROVED'; end if;
      v_to := 'SENT_TO_VENDOR';
      update public.fillup_headers set sent_at = now() where id = p_id;
    when 'CONFIRM' then
      v_uid := app.require_role(array['SUPPLY_PIC','SUPERVISOR']);
      if h.status not in ('APPROVED','SENT_TO_VENDOR') then raise exception 'FILLUP_STATUS: Fill Up belum dikirim ke vendor'; end if;
      v_to := 'CONFIRMED';
      update public.fillup_headers set vendor_confirmed_at = now() where id = p_id;
    when 'IN_TRANSIT' then
      v_uid := app.require_role(array['SUPPLY_PIC','SUPERVISOR']);
      if h.status not in ('APPROVED','SENT_TO_VENDOR','CONFIRMED') then raise exception 'FILLUP_STATUS: Status % tidak bisa ke In Transit', h.status; end if;
      v_to := 'IN_TRANSIT';
    when 'HOLD' then
      v_uid := app.require_role(array['SUPPLY_PIC','SUPERVISOR']);
      if h.status in ('CLOSED','CANCELLED','REJECTED','FULLY_RECEIVED','ON_HOLD') then raise exception 'FILLUP_STATUS: Tidak bisa di-hold'; end if;
      v_to := 'ON_HOLD';
      update public.fillup_headers set status_before_hold = h.status where id = p_id;
    when 'RESUME' then
      v_uid := app.require_role(array['SUPPLY_PIC','SUPERVISOR']);
      if h.status <> 'ON_HOLD' then raise exception 'FILLUP_STATUS: Fill Up tidak sedang on hold'; end if;
      v_to := coalesce(h.status_before_hold, 'APPROVED');
    when 'CANCEL' then
      v_uid := app.require_role(array['SUPERVISOR']);
      if coalesce(trim(p_reason),'') = '' then raise exception 'REASON_REQUIRED: Alasan cancel wajib diisi'; end if;
      if h.status in ('CLOSED','CANCELLED','FULLY_RECEIVED') then raise exception 'FILLUP_STATUS: Tidak bisa dibatalkan'; end if;
      -- cancel remaining outstanding; received quantities stay
      update public.fillup_items set cancelled_qty = requested_qty - received_qty where fillup_id = p_id;
      v_to := case when exists (select 1 from public.fillup_items where fillup_id = p_id and received_qty > 0) then 'CLOSED' else 'CANCELLED' end;
    when 'CLOSE' then
      v_uid := app.require_role(array['SUPPLY_PIC','SUPERVISOR']);
      if h.status not in ('FULLY_RECEIVED','PARTIAL_RECEIVED') then raise exception 'FILLUP_STATUS: Hanya Fill Up yang sudah diterima yang bisa di-close'; end if;
      if h.status = 'PARTIAL_RECEIVED' then
        if not app.has_role(array['SUPERVISOR']) then raise exception 'FORBIDDEN: Close parsial butuh supervisor'; end if;
        if coalesce(trim(p_reason),'') = '' then raise exception 'REASON_REQUIRED: Alasan close parsial wajib diisi'; end if;
        update public.fillup_items set cancelled_qty = requested_qty - received_qty where fillup_id = p_id;
      end if;
      v_to := 'CLOSED';
    else raise exception 'ACTION_INVALID: Aksi % tidak dikenal', p_action;
  end case;
  update public.fillup_headers set status = v_to where id = p_id;
  perform app.fillup_log(p_id, h.status, v_to, coalesce(p_reason, p_action));
  insert into public.approval_logs (entity_type, entity_id, action, from_status, to_status, reason, actor_id)
  values ('FILLUP', p_id, p_action, h.status, v_to, p_reason, v_uid);
  return jsonb_build_object('id', p_id, 'status', v_to);
end $$;

create or replace function public.cancel_fillup_line(p_item uuid, p_qty numeric, p_reason text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['SUPERVISOR']); fi public.fillup_items;
begin
  if coalesce(trim(p_reason),'') = '' then raise exception 'REASON_REQUIRED: Alasan wajib diisi'; end if;
  select * into fi from public.fillup_items where id = p_item for update;
  if p_qty <= 0 or p_qty > fi.requested_qty - fi.received_qty - fi.cancelled_qty then
    raise exception 'QTY_INVALID: Qty cancel melebihi outstanding';
  end if;
  update public.fillup_items set cancelled_qty = cancelled_qty + p_qty where id = p_item;
  perform app.fillup_recompute(fi.fillup_id);
  perform app.fillup_log(fi.fillup_id, null, (select status from public.fillup_headers where id = fi.fillup_id),
    'Cancel ' || p_qty || ' ' || fi.uom || ': ' || p_reason);
  return jsonb_build_object('item', p_item, 'cancelled', p_qty);
end $$;

create or replace function public.record_vendor_confirmation(p_fillup uuid, p_eta date, p_by text, p_channel text, p_note text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['SUPPLY_PIC','SUPERVISOR']); h public.fillup_headers;
begin
  select * into h from public.fillup_headers where id = p_fillup for update;
  insert into public.vendor_confirmations (fillup_id, confirmed_eta, confirmed_by_vendor, channel, note, recorded_by)
  values (p_fillup, p_eta, p_by, p_channel, p_note, v_uid);
  update public.fillup_headers set eta_date = coalesce(p_eta, eta_date), vendor_confirmed_at = now() where id = p_fillup;
  if h.status in ('APPROVED','SENT_TO_VENDOR') then
    update public.fillup_headers set status = 'CONFIRMED' where id = p_fillup;
    perform app.fillup_log(p_fillup, h.status, 'CONFIRMED', 'Vendor confirmation: ' || coalesce(p_note, ''));
  end if;
  return jsonb_build_object('id', p_fillup);
end $$;

-- ---------------------------------------------------------------------
-- Email outbox. Rows are created here (authorization); the server route
-- sends via provider using the service role and records the true result.
-- ---------------------------------------------------------------------
create or replace function public.queue_fillup_email(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['SUPPLY_PIC','SUPERVISOR']); h public.fillup_headers; o public.email_outbox;
begin
  select * into h from public.fillup_headers where id = (p->>'fillup_id')::uuid for update;
  if not found then raise exception 'NOT_FOUND: Fill Up tidak ditemukan'; end if;
  if h.approval_status <> 'APPROVED' or h.status in ('REJECTED','CANCELLED','DRAFT','PENDING_APPROVAL') then
    raise exception 'FILLUP_NOT_APPROVED: Email hanya dapat dikirim untuk Fill Up yang sudah disetujui';
  end if;
  if jsonb_array_length(coalesce(p->'to','[]'::jsonb)) = 0 then raise exception 'RECIPIENT_REQUIRED: Penerima email belum diisi di Vendor Master'; end if;
  select * into o from public.email_outbox where idempotency_key = p->>'idempotency_key';
  if found then return jsonb_build_object('id', o.id, 'status', o.status, 'duplicate', true); end if;
  -- block a second concurrent send for the same Fill Up while one is in flight
  if exists (select 1 from public.email_outbox where fillup_id = h.id and status in ('PENDING','SENDING')) then
    raise exception 'EMAIL_IN_PROGRESS: Email untuk Fill Up ini sedang diproses';
  end if;
  insert into public.email_outbox (idempotency_key, fillup_id, to_emails, cc_emails, subject, body_text, attachments, sent_by)
  values (p->>'idempotency_key', h.id, array(select jsonb_array_elements_text(p->'to')),
    array(select jsonb_array_elements_text(coalesce(p->'cc','[]'::jsonb))), p->>'subject', p->>'body',
    coalesce(p->'attachments','[]'::jsonb), v_uid)
  returning * into o;
  update public.fillup_headers set email_status = 'QUEUED' where id = h.id;
  return jsonb_build_object('id', o.id, 'status', o.status, 'duplicate', false);
end $$;

-- Called by server (service role) only
create or replace function public.record_email_result(p_outbox uuid, p_success boolean, p_provider text, p_message_id text, p_error text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare o public.email_outbox; h public.fillup_headers;
begin
  if coalesce(auth.role(), '') <> 'service_role' and current_user not in ('postgres','service_role') then
    raise exception 'FORBIDDEN: server only';
  end if;
  select * into o from public.email_outbox where id = p_outbox for update;
  if p_success then
    update public.email_outbox set status = 'SENT', provider = p_provider, provider_message_id = p_message_id, sent_at = now(), error_message = null where id = o.id;
    insert into public.email_logs (outbox_id, event, detail) values (o.id, 'SENT', jsonb_build_object('message_id', p_message_id));
    select * into h from public.fillup_headers where id = o.fillup_id for update;
    update public.fillup_headers set email_status = 'SENT', sent_at = coalesce(sent_at, now()),
      status = case when status = 'APPROVED' then 'SENT_TO_VENDOR' else status end where id = h.id;
    if h.status = 'APPROVED' then
      insert into public.fillup_status_history (fillup_id, from_status, to_status, note, actor_id)
      values (h.id, 'APPROVED', 'SENT_TO_VENDOR', 'Email sent: ' || coalesce(p_message_id, ''), o.sent_by);
    end if;
    perform app.resolve_notification('EMAIL_FAILED:' || o.fillup_id);
  else
    update public.email_outbox set status = 'FAILED', provider = p_provider, error_message = p_error, retry_count = retry_count + 1 where id = o.id;
    insert into public.email_logs (outbox_id, event, detail) values (o.id, 'FAILED', jsonb_build_object('error', p_error));
    update public.fillup_headers set email_status = 'FAILED' where id = o.fillup_id;
    perform app.notify('EMAIL', 'WARNING', 'Email vendor gagal', coalesce(p_error, ''), '/supply/fillup/' || o.fillup_id, 'EMAIL_FAILED:' || o.fillup_id, 'SUPPLY_PIC');
  end if;
  return jsonb_build_object('id', o.id, 'success', p_success);
end $$;

create or replace function public.mark_email_sending(p_outbox uuid)
returns boolean language plpgsql volatile security definer set search_path = public as $$
declare v_ok boolean;
begin
  if coalesce(auth.role(), '') <> 'service_role' and current_user not in ('postgres','service_role') then raise exception 'FORBIDDEN'; end if;
  update public.email_outbox set status = 'SENDING' where id = p_outbox and status in ('PENDING','FAILED') returning true into v_ok;
  if coalesce(v_ok, false) then insert into public.email_logs (outbox_id, event) values (p_outbox, 'ATTEMPT'); end if;
  return coalesce(v_ok, false);
end $$;

-- Retry: re-queue a FAILED outbox row (same row, retry_count tracked)
create or replace function public.retry_email(p_outbox uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['SUPPLY_PIC','SUPERVISOR']); o public.email_outbox;
begin
  select * into o from public.email_outbox where id = p_outbox for update;
  if o.status <> 'FAILED' then raise exception 'EMAIL_STATUS: Hanya email FAILED yang bisa di-retry'; end if;
  update public.email_outbox set status = 'PENDING' where id = p_outbox;
  update public.fillup_headers set email_status = 'QUEUED' where id = o.fillup_id;
  return jsonb_build_object('id', p_outbox, 'status', 'PENDING');
end $$;

-- ---------------------------------------------------------------------
-- Stock Transfer WH05 -> Lube Station
-- ---------------------------------------------------------------------
create or replace function public.create_transfer(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid uuid := app.require_role(array['OPERATOR','SUPERVISOR']);
  v_key uuid := (p->>'idempotency_key')::uuid; v_wh public.warehouses := app.wh(); ls public.lube_stations;
  v_id uuid; v_no text; it jsonb; v_line int := 0; v_mat public.materials; v_ex record;
begin
  perform app.idem_lock(v_key);
  select id, transfer_no into v_ex from public.transfer_headers where idempotency_key = v_key;
  if found then return jsonb_build_object('id', v_ex.id, 'transfer_no', v_ex.transfer_no, 'duplicate', true); end if;
  select * into ls from public.lube_stations where id = (p->>'lube_station_id')::uuid and is_active;
  if not found then raise exception 'LUBE_STATION_INVALID: Lube Station tujuan tidak valid'; end if;
  if v_wh.in_transit_location_id is null then raise exception 'CONFIG: Lokasi in-transit gudang belum dikonfigurasi'; end if;
  if jsonb_array_length(coalesce(p->'items','[]'::jsonb)) = 0 then raise exception 'ITEMS_REQUIRED: Minimal satu material'; end if;
  if (select count(*) <> count(distinct value->>'material_id') from jsonb_array_elements(p->'items')) then
    raise exception 'DUPLICATE_LINE: Material yang sama muncul lebih dari sekali';
  end if;
  v_no := app.next_doc_no('TF');
  insert into public.transfer_headers (transfer_no, idempotency_key, warehouse_id, origin_location_id, transit_location_id,
    destination_lube_station_id, destination_location_id, requester_name, sender_name, receiver_name, driver_name, vehicle_no, remarks, created_by)
  values (v_no, v_key, v_wh.id, v_wh.location_id, v_wh.in_transit_location_id, ls.id, ls.location_id,
    nullif(p->>'requester_name',''), coalesce(nullif(p->>'sender_name',''), app.profile_name(v_uid)), nullif(p->>'receiver_name',''),
    nullif(p->>'driver_name',''), nullif(p->>'vehicle_no',''), nullif(p->>'remarks',''), v_uid)
  returning id into v_id;
  for it in select * from jsonb_array_elements(p->'items') loop
    v_line := v_line + 1;
    select * into v_mat from public.materials where id = (it->>'material_id')::uuid and is_active;
    if not found then raise exception 'MATERIAL_INVALID: Material baris % tidak valid', v_line; end if;
    insert into public.transfer_items (transfer_id, line_no, material_id, qty, uom, packaging, container_id, notes)
    values (v_id, v_line, v_mat.id, (it->>'qty')::numeric, v_mat.base_uom, nullif(it->>'packaging',''),
      nullif(it->>'container_id','')::uuid, nullif(it->>'notes',''));
  end loop;
  insert into public.transfer_documents (transfer_id, doc_no) values (v_id, v_no);
  perform app.notify('TRANSFER', 'INFO', 'Transfer menunggu approval: ' || v_no, ls.name, '/transactions/transfer/' || v_id,
    'TF_APPROVAL:' || v_id, 'SUPERVISOR');
  return jsonb_build_object('id', v_id, 'transfer_no', v_no, 'duplicate', false);
end $$;

create or replace function public.transfer_action(p_id uuid, p_action text, p_reason text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid; h public.transfer_headers; it record; v_to text; c public.containers;
begin
  select * into h from public.transfer_headers where id = p_id for update;
  if not found then raise exception 'NOT_FOUND: Transfer tidak ditemukan'; end if;
  case p_action
    when 'APPROVE' then
      v_uid := app.require_role(array['SUPERVISOR']);
      if h.status <> 'DRAFT' then raise exception 'TRANSFER_STATUS: Hanya DRAFT yang bisa di-approve'; end if;
      v_to := 'APPROVED';
      update public.transfer_headers set approved_by = v_uid, approved_at = now() where id = p_id;
      perform app.resolve_notification('TF_APPROVAL:' || p_id);
    when 'DISPATCH' then
      v_uid := app.require_role(array['OPERATOR','SUPERVISOR']);
      if h.status <> 'APPROVED' then raise exception 'TRANSFER_STATUS: Transfer harus APPROVED sebelum dispatch'; end if;
      perform app.assert_shift_open(h.warehouse_id, now());
      for it in select * from public.transfer_items where transfer_id = p_id order by material_id loop
        perform app.apply_movement(h.origin_location_id, it.material_id, it.qty, (-1)::smallint, 'TRANSFER_OUT', 'TRANSFER',
          p_id, h.transfer_no, it.id, false, 'Dispatch to transit');
        perform app.apply_movement(h.transit_location_id, it.material_id, it.qty, 1::smallint, 'TRANSFER_IN', 'TRANSFER',
          p_id, h.transfer_no, it.id, false, 'In transit');
        perform app.refresh_stock_alert(it.material_id, h.origin_location_id);
        if it.container_id is not null then
          select * into c from public.containers where id = it.container_id for update;
          insert into public.container_movements (container_id, movement_kind, from_location_id, to_location_id, from_status, to_status,
            content_status, physical_condition, custody, ref_type, ref_id, ref_no, created_by)
          values (c.id, 'WH_TO_LUBE', c.current_location_id, h.transit_location_id, c.status, 'IN_TRANSIT', c.content_status,
            c.physical_condition, coalesce(h.driver_name, 'Driver'), 'TRANSFER', p_id, h.transfer_no, v_uid);
          update public.containers set current_location_id = h.transit_location_id, status = 'IN_TRANSIT', last_movement_at = now(),
            current_custody = coalesce(h.driver_name, 'Driver') where id = c.id;
        end if;
      end loop;
      v_to := 'IN_TRANSIT';
      update public.transfer_headers set dispatched_by = v_uid, dispatched_at = now() where id = p_id;
      perform app.notify('TRANSFER', 'INFO', 'Transfer menunggu penerimaan: ' || h.transfer_no, null,
        '/transactions/transfer/' || p_id, 'TF_RECEIPT:' || p_id, 'LUBE_PIC');
    when 'CANCEL' then
      v_uid := app.require_role(array['OPERATOR','SUPERVISOR']);
      if h.status not in ('DRAFT','APPROVED') then raise exception 'TRANSFER_STATUS: Transfer yang sudah dispatch tidak bisa dibatalkan'; end if;
      if coalesce(trim(p_reason),'') = '' then raise exception 'REASON_REQUIRED: Alasan wajib diisi'; end if;
      v_to := 'CANCELLED';
      update public.transfer_documents set status = 'VOIDED' where transfer_id = p_id;
      perform app.resolve_notification('TF_APPROVAL:' || p_id);
    else raise exception 'ACTION_INVALID: Aksi % tidak dikenal', p_action;
  end case;
  update public.transfer_headers set status = v_to where id = p_id;
  insert into public.approval_logs (entity_type, entity_id, action, from_status, to_status, reason, actor_id)
  values ('TRANSFER', p_id, p_action, h.status, v_to, p_reason, v_uid);
  return jsonb_build_object('id', p_id, 'status', v_to);
end $$;

-- p: {transfer_id, idempotency_key, receiver_name, notes, items:[{transfer_item_id, received_qty}]}
create or replace function public.receive_transfer(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid(); h public.transfer_headers; it jsonb; ti public.transfer_items; v_key uuid := (p->>'idempotency_key')::uuid;
  v_status text; c public.containers;
begin
  select * into h from public.transfer_headers where id = (p->>'transfer_id')::uuid for update;
  if not found then raise exception 'NOT_FOUND: Transfer tidak ditemukan'; end if;
  if not (app.has_role(array['SUPERVISOR']) or app.has_role_at(array['LUBE_PIC'], h.destination_location_id)) then
    raise exception 'FORBIDDEN: Hanya PIC Lube Station tujuan atau supervisor yang dapat konfirmasi penerimaan' using errcode = '42501';
  end if;
  perform app.idem_lock(v_key);
  if exists (select 1 from public.transfer_receipts where idempotency_key = v_key) then
    return jsonb_build_object('id', h.id, 'status', h.status, 'duplicate', true);
  end if;
  if h.status not in ('IN_TRANSIT','PARTIAL_RECEIVED') then raise exception 'TRANSFER_STATUS: Transfer belum dispatch atau sudah selesai'; end if;
  for it in select * from jsonb_array_elements(p->'items') loop
    if coalesce((it->>'received_qty')::numeric, 0) <= 0 then continue; end if;
    select * into ti from public.transfer_items where id = (it->>'transfer_item_id')::uuid and transfer_id = h.id for update;
    if not found then raise exception 'ITEM_INVALID: Baris transfer tidak valid'; end if;
    if (it->>'received_qty')::numeric > ti.qty - ti.received_qty - ti.reconciled_qty then
      raise exception 'OVER_RECEIPT: Qty diterima melebihi sisa in-transit (% %)', ti.qty - ti.received_qty - ti.reconciled_qty, ti.uom;
    end if;
    perform app.apply_movement(h.transit_location_id, ti.material_id, (it->>'received_qty')::numeric, (-1)::smallint, 'TRANSFER_OUT',
      'TRANSFER', h.id, h.transfer_no, ti.id, false, 'Received at lube station');
    perform app.apply_movement(h.destination_location_id, ti.material_id, (it->>'received_qty')::numeric, 1::smallint, 'TRANSFER_IN',
      'TRANSFER', h.id, h.transfer_no, ti.id, false, 'Received at lube station');
    update public.transfer_items set received_qty = received_qty + (it->>'received_qty')::numeric where id = ti.id;
    insert into public.transfer_receipts (transfer_id, transfer_item_id, received_qty, idempotency_key, received_by, receiver_name, notes)
    values (h.id, ti.id, (it->>'received_qty')::numeric, v_key, v_uid, coalesce(nullif(p->>'receiver_name',''), app.profile_name(v_uid)), nullif(p->>'notes',''));
    if ti.container_id is not null then
      select * into c from public.containers where id = ti.container_id for update;
      insert into public.container_movements (container_id, movement_kind, from_location_id, to_location_id, from_status, to_status,
        content_status, physical_condition, custody, ref_type, ref_id, ref_no, created_by)
      values (c.id, 'WH_TO_LUBE', c.current_location_id, h.destination_location_id, c.status, 'AT_LUBE_STATION', c.content_status,
        c.physical_condition, (select name from public.lube_stations where id = h.destination_lube_station_id), 'TRANSFER', h.id, h.transfer_no, v_uid);
      update public.containers set current_location_id = h.destination_location_id, status = 'AT_LUBE_STATION', last_movement_at = now(),
        current_custody = (select name from public.lube_stations where id = h.destination_lube_station_id) where id = c.id;
    end if;
  end loop;
  perform app.transfer_recompute(h.id);
  select status into v_status from public.transfer_headers where id = h.id;
  return jsonb_build_object('id', h.id, 'status', v_status, 'duplicate', false);
end $$;

create or replace function app.transfer_recompute(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_open numeric; v_recv numeric; v_rec numeric; v_new text; h public.transfer_headers;
begin
  select * into h from public.transfer_headers where id = p_id;
  select sum(qty - received_qty - reconciled_qty), sum(received_qty), sum(reconciled_qty) into v_open, v_recv, v_rec
  from public.transfer_items where transfer_id = p_id;
  v_new := case when v_open > 0 then (case when v_recv > 0 or v_rec > 0 then 'PARTIAL_RECEIVED' else 'IN_TRANSIT' end)
                when v_rec > 0 then 'RECEIVED' else 'COMPLETED' end;
  update public.transfer_headers set status = v_new, has_discrepancy = (v_rec > 0 or (v_open > 0 and v_recv > 0)),
    completed_at = case when v_new in ('COMPLETED','RECEIVED') then now() else null end where id = p_id;
  if v_open <= 0 then perform app.resolve_notification('TF_RECEIPT:' || p_id); end if;
end $$;

-- Settle in-transit discrepancy (supervisor). RETURN_TO_ORIGIN moves back to WH05, WRITE_OFF posts ADJUSTMENT_OUT from transit.
create or replace function public.resolve_transfer_discrepancy(p_item uuid, p_qty numeric, p_resolution text, p_reason text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['SUPERVISOR']); ti public.transfer_items; h public.transfer_headers; v_adj text;
begin
  if coalesce(trim(p_reason),'') = '' then raise exception 'REASON_REQUIRED: Alasan rekonsiliasi wajib diisi'; end if;
  select * into ti from public.transfer_items where id = p_item for update;
  select * into h from public.transfer_headers where id = ti.transfer_id for update;
  if p_qty <= 0 or p_qty > ti.qty - ti.received_qty - ti.reconciled_qty then raise exception 'QTY_INVALID: Melebihi sisa in-transit'; end if;
  if p_resolution = 'RETURN_TO_ORIGIN' then
    perform app.apply_movement(h.transit_location_id, ti.material_id, p_qty, (-1)::smallint, 'TRANSFER_OUT', 'TRANSFER', h.id, h.transfer_no, ti.id, false, 'Discrepancy return: ' || p_reason);
    perform app.apply_movement(h.origin_location_id, ti.material_id, p_qty, 1::smallint, 'TRANSFER_IN', 'TRANSFER', h.id, h.transfer_no, ti.id, false, 'Discrepancy return: ' || p_reason);
  elsif p_resolution = 'WRITE_OFF' then
    v_adj := app.next_doc_no('ADJ');
    insert into public.stock_adjustments (adjustment_no, idempotency_key, location_id, material_id, direction, qty, reason, source, status, requested_by, approved_by, approved_at)
    values (v_adj, gen_random_uuid(), h.transit_location_id, ti.material_id, 'OUT', p_qty, 'Transfer ' || h.transfer_no || ': ' || p_reason,
      'TRANSFER_DISCREPANCY', 'POSTED', v_uid, v_uid, now());
    perform app.apply_movement(h.transit_location_id, ti.material_id, p_qty, (-1)::smallint, 'ADJUSTMENT_OUT', 'ADJUSTMENT', h.id, v_adj, ti.id, false, p_reason);
  else raise exception 'RESOLUTION_INVALID'; end if;
  update public.transfer_items set reconciled_qty = reconciled_qty + p_qty where id = ti.id;
  insert into public.transfer_discrepancies (transfer_item_id, qty, resolution, reason, approved_by) values (ti.id, p_qty, p_resolution, p_reason, v_uid);
  perform app.transfer_recompute(h.id);
  return jsonb_build_object('item', p_item, 'resolved', p_qty);
end $$;

-- ---------------------------------------------------------------------
-- Stock Opname & Adjustment
-- ---------------------------------------------------------------------
create or replace function public.submit_opname(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['OPERATOR','SUPERVISOR']); v_key uuid := (p->>'idempotency_key')::uuid;
  v_loc uuid := coalesce(nullif(p->>'location_id','')::uuid, (app.wh()).location_id); v_id uuid; v_no text; it jsonb; v_ex record; v_var boolean;
begin
  perform app.idem_lock(v_key);
  select id, opname_no into v_ex from public.stock_opnames where idempotency_key = v_key;
  if found then return jsonb_build_object('id', v_ex.id, 'opname_no', v_ex.opname_no, 'duplicate', true); end if;
  v_no := app.next_doc_no('SO');
  insert into public.stock_opnames (opname_no, idempotency_key, location_id, pic_id, pic_name, notes, created_by)
  values (v_no, v_key, v_loc, v_uid, coalesce(nullif(p->>'pic_name',''), app.profile_name(v_uid)), nullif(p->>'notes',''), v_uid)
  returning id into v_id;
  for it in select * from jsonb_array_elements(p->'items') loop
    insert into public.stock_opname_items (opname_id, material_id, system_qty, physical_qty, reason)
    values (v_id, (it->>'material_id')::uuid,
      coalesce((select qty from public.inventory_balances where location_id = v_loc and material_id = (it->>'material_id')::uuid), 0),
      (it->>'physical_qty')::numeric, nullif(it->>'reason',''));
  end loop;
  select exists (select 1 from public.stock_opname_items where opname_id = v_id and variance_qty <> 0) into v_var;
  if v_var then
    perform app.notify('OPNAME', 'WARNING', 'Selisih stock opname: ' || v_no, 'Menunggu approval supervisor', '/transactions/opname/' || v_id, 'OPNAME:' || v_id, 'SUPERVISOR');
  end if;
  return jsonb_build_object('id', v_id, 'opname_no', v_no, 'has_variance', v_var, 'duplicate', false);
end $$;

create or replace function public.approve_opname(p_id uuid, p_approve boolean, p_reason text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['SUPERVISOR']); o public.stock_opnames; it record; v_adj text; v_aid uuid; v_n int := 0;
begin
  select * into o from public.stock_opnames where id = p_id for update;
  if o.status <> 'SUBMITTED' then raise exception 'OPNAME_STATUS: Opname sudah diproses'; end if;
  if not p_approve then
    if coalesce(trim(p_reason),'') = '' then raise exception 'REASON_REQUIRED: Alasan reject wajib diisi'; end if;
    update public.stock_opnames set status = 'REJECTED', approver_id = v_uid, approved_at = now() where id = p_id;
  else
    for it in select * from public.stock_opname_items where opname_id = p_id and variance_qty <> 0 order by material_id loop
      v_adj := app.next_doc_no('ADJ');
      insert into public.stock_adjustments (adjustment_no, idempotency_key, location_id, material_id, direction, qty, reason, source, opname_id,
        status, requested_by, approved_by, approved_at)
      values (v_adj, gen_random_uuid(), o.location_id, it.material_id, case when it.variance_qty > 0 then 'IN' else 'OUT' end,
        abs(it.variance_qty), coalesce(it.reason, 'Stock opname ' || o.opname_no), 'OPNAME', o.id, 'POSTED', o.created_by, v_uid, now())
      returning id into v_aid;
      perform app.apply_movement(o.location_id, it.material_id, abs(it.variance_qty),
        (case when it.variance_qty > 0 then 1 else -1 end)::smallint,
        case when it.variance_qty > 0 then 'ADJUSTMENT_IN' else 'ADJUSTMENT_OUT' end, 'ADJUSTMENT', v_aid, v_adj, null, false, 'Opname ' || o.opname_no);
      perform app.refresh_stock_alert(it.material_id, o.location_id);
      v_n := v_n + 1;
    end loop;
    update public.stock_opnames set status = 'APPROVED', approver_id = v_uid, approved_at = now() where id = p_id;
  end if;
  perform app.resolve_notification('OPNAME:' || p_id);
  insert into public.approval_logs (entity_type, entity_id, action, from_status, to_status, reason, actor_id)
  values ('OPNAME', p_id, case when p_approve then 'APPROVE' else 'REJECT' end, 'SUBMITTED', case when p_approve then 'APPROVED' else 'REJECTED' end, p_reason, v_uid);
  return jsonb_build_object('id', p_id, 'adjustments', v_n);
end $$;

create or replace function public.request_adjustment(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['OPERATOR','SUPERVISOR']); v_key uuid := (p->>'idempotency_key')::uuid; v_id uuid; v_no text; v_ex record;
begin
  perform app.idem_lock(v_key);
  select id, adjustment_no into v_ex from public.stock_adjustments where idempotency_key = v_key;
  if found then return jsonb_build_object('id', v_ex.id, 'adjustment_no', v_ex.adjustment_no, 'duplicate', true); end if;
  if coalesce(trim(p->>'reason'),'') = '' then raise exception 'REASON_REQUIRED: Alasan adjustment wajib diisi'; end if;
  v_no := app.next_doc_no('ADJ');
  insert into public.stock_adjustments (adjustment_no, idempotency_key, location_id, material_id, direction, qty, reason, source, requested_by)
  values (v_no, v_key, coalesce(nullif(p->>'location_id','')::uuid, (app.wh()).location_id), (p->>'material_id')::uuid, p->>'direction',
    (p->>'qty')::numeric, p->>'reason', 'MANUAL', v_uid)
  returning id into v_id;
  perform app.notify('ADJUSTMENT', 'INFO', 'Adjustment menunggu approval: ' || v_no, p->>'reason', '/transactions/adjustment', 'ADJ:' || v_id, 'SUPERVISOR');
  return jsonb_build_object('id', v_id, 'adjustment_no', v_no, 'duplicate', false);
end $$;

create or replace function public.approve_adjustment(p_id uuid, p_approve boolean, p_reason text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['SUPERVISOR']); a public.stock_adjustments;
begin
  select * into a from public.stock_adjustments where id = p_id for update;
  if a.status <> 'PENDING_APPROVAL' then raise exception 'ADJ_STATUS: Adjustment sudah diproses'; end if;
  if p_approve then
    perform app.apply_movement(a.location_id, a.material_id, a.qty, (case when a.direction = 'IN' then 1 else -1 end)::smallint,
      case when a.direction = 'IN' then 'ADJUSTMENT_IN' else 'ADJUSTMENT_OUT' end, 'ADJUSTMENT', a.id, a.adjustment_no, null, false, a.reason);
    perform app.refresh_stock_alert(a.material_id, a.location_id);
    update public.stock_adjustments set status = 'POSTED', approved_by = v_uid, approved_at = now() where id = p_id;
  else
    if coalesce(trim(p_reason),'') = '' then raise exception 'REASON_REQUIRED: Alasan reject wajib diisi'; end if;
    update public.stock_adjustments set status = 'REJECTED', approved_by = v_uid, approved_at = now() where id = p_id;
  end if;
  perform app.resolve_notification('ADJ:' || p_id);
  insert into public.approval_logs (entity_type, entity_id, action, from_status, to_status, reason, actor_id)
  values ('ADJUSTMENT', p_id, case when p_approve then 'APPROVE' else 'REJECT' end, 'PENDING_APPROVAL', case when p_approve then 'POSTED' else 'REJECTED' end, p_reason, v_uid);
  return jsonb_build_object('id', p_id, 'status', case when p_approve then 'POSTED' else 'REJECTED' end);
end $$;

-- ---------------------------------------------------------------------
-- Delivery Notes & container movement (custody only changes on confirm)
-- ---------------------------------------------------------------------
create or replace function public.save_delivery_note(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['OPERATOR','SUPERVISOR']); v_key uuid := (p->>'idempotency_key')::uuid;
  v_id uuid; v_no text; it jsonb; v_line int := 0; v_ex record;
begin
  perform app.idem_lock(v_key);
  select id, dn_no into v_ex from public.delivery_notes where idempotency_key = v_key;
  if found then return jsonb_build_object('id', v_ex.id, 'dn_no', v_ex.dn_no, 'duplicate', true); end if;
  if jsonb_array_length(coalesce(p->'items','[]'::jsonb)) = 0 then raise exception 'ITEMS_REQUIRED: Minimal satu container'; end if;
  if nullif(p->>'destination_location_id','') is null then raise exception 'DESTINATION_REQUIRED: Tujuan wajib diisi'; end if;
  v_no := app.next_doc_no('DN');
  insert into public.delivery_notes (dn_no, idempotency_key, movement_type, vendor_id, origin_location_id, destination_location_id,
    vehicle_no, driver_name, sender_name, receiver_name, ref_type, ref_id, ref_no, notes, status, created_by)
  values (v_no, v_key, p->>'movement_type', nullif(p->>'vendor_id','')::uuid, nullif(p->>'origin_location_id','')::uuid,
    (p->>'destination_location_id')::uuid, nullif(p->>'vehicle_no',''), nullif(p->>'driver_name',''), nullif(p->>'sender_name',''),
    nullif(p->>'receiver_name',''), nullif(p->>'ref_type',''), nullif(p->>'ref_id','')::uuid, nullif(p->>'ref_no',''), nullif(p->>'notes',''),
    'DRAFT', v_uid)
  returning id into v_id;
  for it in select * from jsonb_array_elements(p->'items') loop
    v_line := v_line + 1;
    insert into public.delivery_note_items (dn_id, line_no, container_id, content_status, physical_condition, quantity, remarks)
    values (v_id, v_line, (it->>'container_id')::uuid, coalesce(nullif(it->>'content_status',''), 'EMPTY'),
      coalesce(nullif(it->>'physical_condition',''), 'GOOD'), nullif(it->>'quantity','')::numeric, nullif(it->>'remarks',''));
  end loop;
  if nullif(p->>'ref_type','') = 'TRANSFER' and nullif(p->>'ref_id','') is not null then
    update public.transfer_headers set dn_id = v_id where id = (p->>'ref_id')::uuid;
  end if;
  return jsonb_build_object('id', v_id, 'dn_no', v_no, 'duplicate', false);
end $$;

create or replace function public.dn_action(p_id uuid, p_action text, p_receiver text default null, p_reason text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['OPERATOR','SUPERVISOR','LUBE_PIC']); d public.delivery_notes; it record; c public.containers;
  v_to text; v_dest public.locations; v_cstatus text; v_kind text; v_from public.locations;
begin
  select * into d from public.delivery_notes where id = p_id for update;
  if not found then raise exception 'NOT_FOUND: DN tidak ditemukan'; end if;
  case p_action
    when 'ISSUE' then if d.status <> 'DRAFT' then raise exception 'DN_STATUS: Hanya DRAFT yang bisa di-issue'; end if; v_to := 'ISSUED';
    when 'IN_TRANSIT' then if d.status <> 'ISSUED' then raise exception 'DN_STATUS: DN harus ISSUED'; end if; v_to := 'IN_TRANSIT';
    when 'CANCEL' then
      if d.status not in ('DRAFT','ISSUED') then raise exception 'DN_STATUS: DN tidak bisa dibatalkan'; end if;
      if coalesce(trim(p_reason),'') = '' then raise exception 'REASON_REQUIRED: Alasan wajib diisi'; end if;
      v_to := 'CANCELLED';
    when 'CONFIRM' then  -- handover confirmed: containers move now
      if d.status not in ('ISSUED','IN_TRANSIT') then raise exception 'DN_STATUS: DN harus ISSUED / IN TRANSIT untuk konfirmasi'; end if;
      select * into v_dest from public.locations where id = d.destination_location_id;
      v_cstatus := case v_dest.location_type when 'WAREHOUSE' then 'AT_WH05' when 'LUBE_STATION' then 'AT_LUBE_STATION'
                    when 'VENDOR' then 'RETURNED' when 'IN_TRANSIT' then 'IN_TRANSIT' else 'IN_TRANSIT' end;
      for it in select * from public.delivery_note_items where dn_id = p_id loop
        select * into c from public.containers where id = it.container_id for update;
        select * into v_from from public.locations where id = c.current_location_id;
        v_kind := case when v_dest.location_type = 'VENDOR' then 'WH_TO_VENDOR'
                       when v_dest.location_type = 'LUBE_STATION' then 'WH_TO_LUBE'
                       when v_dest.location_type = 'WAREHOUSE' and v_from.location_type = 'LUBE_STATION' then 'LUBE_TO_WH'
                       when v_dest.location_type = 'WAREHOUSE' then 'VENDOR_TO_WH' else 'OTHER' end;
        insert into public.container_movements (container_id, movement_kind, from_location_id, to_location_id, from_status, to_status,
          content_status, physical_condition, custody, ref_type, ref_id, ref_no, created_by)
        values (c.id, v_kind, c.current_location_id, d.destination_location_id, c.status,
          case when it.physical_condition = 'DAMAGED' and v_cstatus <> 'RETURNED' then 'DAMAGED' else v_cstatus end,
          it.content_status, it.physical_condition, coalesce(p_receiver, d.receiver_name, v_dest.name), 'DN', d.id, d.dn_no, v_uid);
        update public.containers set current_location_id = d.destination_location_id,
          status = case when it.physical_condition = 'DAMAGED' and v_cstatus <> 'RETURNED' then 'DAMAGED' else v_cstatus end,
          content_status = it.content_status, physical_condition = it.physical_condition,
          content_material_id = case when it.content_status = 'EMPTY' then null else content_material_id end,
          current_custody = coalesce(p_receiver, d.receiver_name, v_dest.name), last_movement_at = now(), last_dn_id = d.id,
          expected_return_date = case when v_cstatus = 'RETURNED' then null else expected_return_date end
        where id = c.id;
        if v_cstatus = 'RETURNED' then perform app.resolve_notification('CONTAINER_OVERDUE:' || c.id); end if;
      end loop;
      v_to := 'COMPLETED';
      update public.delivery_notes set confirmed_by = v_uid, confirmed_at = now(), receiver_name = coalesce(p_receiver, receiver_name) where id = p_id;
    else raise exception 'ACTION_INVALID: Aksi % tidak dikenal', p_action;
  end case;
  update public.delivery_notes set status = v_to where id = p_id;
  insert into public.approval_logs (entity_type, entity_id, action, from_status, to_status, reason, actor_id)
  values ('DN', p_id, p_action, d.status, v_to, p_reason, v_uid);
  return jsonb_build_object('id', p_id, 'status', v_to);
end $$;

create or replace function public.set_container_status(p_id uuid, p_status text, p_reason text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['OPERATOR','SUPERVISOR']); c public.containers;
begin
  if p_status not in ('READY_TO_RETURN','DAMAGED','MISSING','AT_WH05','AT_LUBE_STATION') then raise exception 'STATUS_INVALID'; end if;
  if coalesce(trim(p_reason),'') = '' then raise exception 'REASON_REQUIRED: Alasan wajib diisi'; end if;
  select * into c from public.containers where id = p_id for update;
  insert into public.container_movements (container_id, movement_kind, from_location_id, to_location_id, from_status, to_status,
    content_status, physical_condition, custody, notes, created_by)
  values (c.id, 'OTHER', c.current_location_id, c.current_location_id, c.status, p_status, c.content_status,
    case when p_status = 'DAMAGED' then 'DAMAGED' else c.physical_condition end, c.current_custody, p_reason, v_uid);
  update public.containers set status = p_status, physical_condition = case when p_status = 'DAMAGED' then 'DAMAGED' else physical_condition end,
    content_status = case when p_status = 'READY_TO_RETURN' then 'EMPTY' else content_status end, last_movement_at = now() where id = p_id;
  return jsonb_build_object('id', p_id, 'status', p_status);
end $$;
