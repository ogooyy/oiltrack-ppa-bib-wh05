-- Hapus tahap in-transit pada transfer WH05 -> Lube Station.
-- Alur baru: DRAFT -> APPROVED -> DISPATCH (stok langsung WH05 -> lube station, status COMPLETED).
-- receive_transfer & resolve_transfer_discrepancy tidak dipakai lagi.

alter table public.transfer_headers alter column transit_location_id drop not null;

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
  if jsonb_array_length(coalesce(p->'items','[]'::jsonb)) = 0 then raise exception 'ITEMS_REQUIRED: Minimal satu material'; end if;
  if (select count(*) <> count(distinct value->>'material_id') from jsonb_array_elements(p->'items')) then
    raise exception 'DUPLICATE_LINE: Material yang sama muncul lebih dari sekali';
  end if;
  v_no := app.next_doc_no('TF');
  insert into public.transfer_headers (transfer_no, idempotency_key, warehouse_id, origin_location_id, transit_location_id,
    destination_lube_station_id, destination_location_id, requester_name, sender_name, receiver_name, driver_name, vehicle_no, remarks, created_by)
  values (v_no, v_key, v_wh.id, v_wh.location_id, null, ls.id, ls.location_id,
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
declare v_uid uuid; h public.transfer_headers; it record; v_to text; c public.containers; v_ls_name text;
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
      select name into v_ls_name from public.lube_stations where id = h.destination_lube_station_id;
      for it in select * from public.transfer_items where transfer_id = p_id order by material_id loop
        perform app.apply_movement(h.origin_location_id, it.material_id, it.qty, (-1)::smallint, 'TRANSFER_OUT', 'TRANSFER',
          p_id, h.transfer_no, it.id, false, 'Transfer to lube station');
        perform app.apply_movement(h.destination_location_id, it.material_id, it.qty, 1::smallint, 'TRANSFER_IN', 'TRANSFER',
          p_id, h.transfer_no, it.id, false, 'Transfer from WH05');
        perform app.refresh_stock_alert(it.material_id, h.origin_location_id);
        update public.transfer_items set received_qty = qty where id = it.id;
        insert into public.transfer_receipts (transfer_id, transfer_item_id, received_qty, idempotency_key, received_by, receiver_name, notes)
        values (p_id, it.id, it.qty, gen_random_uuid(), v_uid, coalesce(h.receiver_name, v_ls_name), 'Auto: dispatch langsung');
        if it.container_id is not null then
          select * into c from public.containers where id = it.container_id for update;
          insert into public.container_movements (container_id, movement_kind, from_location_id, to_location_id, from_status, to_status,
            content_status, physical_condition, custody, ref_type, ref_id, ref_no, created_by)
          values (c.id, 'WH_TO_LUBE', c.current_location_id, h.destination_location_id, c.status, 'AT_LUBE_STATION', c.content_status,
            c.physical_condition, v_ls_name, 'TRANSFER', p_id, h.transfer_no, v_uid);
          update public.containers set current_location_id = h.destination_location_id, status = 'AT_LUBE_STATION', last_movement_at = now(),
            current_custody = v_ls_name where id = c.id;
        end if;
      end loop;
      v_to := 'COMPLETED';
      update public.transfer_headers set dispatched_by = v_uid, dispatched_at = now(), completed_at = now() where id = p_id;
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

create or replace function public.receive_transfer(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  raise exception 'TRANSFER_FLOW: Tahap in-transit sudah dihapus. Stok masuk lube station saat dispatch.';
end $$;

create or replace function public.resolve_transfer_discrepancy(p_item uuid, p_qty numeric, p_resolution text, p_reason text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  raise exception 'TRANSFER_FLOW: Tahap in-transit sudah dihapus. Koreksi selisih lewat Stock Adjustment.';
end $$;

-- Lepas & hapus lokasi WH05-TRANSIT bila belum pernah dipakai.
update public.warehouses set in_transit_location_id = null
 where in_transit_location_id in (select id from public.locations where code = 'WH05-TRANSIT');
do $$
declare v_loc uuid := (select id from public.locations where code = 'WH05-TRANSIT');
begin
  if v_loc is null then return; end if;
  if exists (select 1 from public.stock_movements where location_id = v_loc)
     or exists (select 1 from public.transfer_headers where transit_location_id = v_loc)
     or exists (select 1 from public.containers where current_location_id = v_loc) then
    update public.locations set is_active = false, holds_stock = false where id = v_loc;  -- pernah dipakai: arsipkan saja
  else
    delete from public.inventory_balances where location_id = v_loc and qty = 0;
    delete from public.locations where id = v_loc;
  end if;
end $$;
