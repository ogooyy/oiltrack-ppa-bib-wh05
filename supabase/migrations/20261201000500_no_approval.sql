-- Sederhanakan alur: tanpa approval.
-- Fill Up: SUBMIT (Finalisasi) langsung APPROVED -> siap email ke vendor.
-- Transfer: create_transfer langsung memotong stok WH05 dan menambah stok lube station (COMPLETED).

create or replace function public.fillup_transition(p_id uuid, p_action text, p_reason text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid; h public.fillup_headers; v_to text; v_items int;
begin
  select * into h from public.fillup_headers where id = p_id for update;
  if not found then raise exception 'NOT_FOUND: Fill Up tidak ditemukan'; end if;
  case p_action
    when 'SUBMIT' then  -- tanpa approval: finalisasi langsung APPROVED (siap dikirim ke vendor)
      v_uid := app.require_role(array['SUPPLY_PIC','SUPERVISOR']);
      if h.status <> 'DRAFT' then raise exception 'FILLUP_STATUS: Hanya DRAFT yang bisa difinalisasi'; end if;
      select count(*) into v_items from public.fillup_items where fillup_id = p_id;
      if v_items = 0 then raise exception 'ITEMS_REQUIRED: Fill Up belum memiliki material'; end if;
      v_to := 'APPROVED';
      update public.fillup_headers set fillup_no = coalesce(fillup_no, app.next_doc_no('FU')), approval_status = 'APPROVED',
        approver_id = v_uid, approved_at = now() where id = p_id;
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
  -- tanpa approval: langsung posting stok WH05 -> lube station
  update public.transfer_headers set status = 'APPROVED', approved_by = v_uid, approved_at = now() where id = v_id;
  perform public.transfer_action(v_id, 'DISPATCH', null);
  return jsonb_build_object('id', v_id, 'transfer_no', v_no, 'duplicate', false, 'status', 'COMPLETED');
end $$;

-- Stock Adjustment: langsung posting (alasan tetap wajib, tercatat di ledger & audit).
create or replace function public.request_adjustment(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['OPERATOR','SUPERVISOR']); v_key uuid := (p->>'idempotency_key')::uuid; v_id uuid; v_no text; v_ex record;
  a public.stock_adjustments;
begin
  perform app.idem_lock(v_key);
  select id, adjustment_no into v_ex from public.stock_adjustments where idempotency_key = v_key;
  if found then return jsonb_build_object('id', v_ex.id, 'adjustment_no', v_ex.adjustment_no, 'duplicate', true); end if;
  if coalesce(trim(p->>'reason'),'') = '' then raise exception 'REASON_REQUIRED: Alasan adjustment wajib diisi'; end if;
  if p->>'direction' not in ('IN','OUT') then raise exception 'VALIDATION: Arah adjustment harus IN atau OUT'; end if;
  if coalesce((p->>'qty')::numeric, 0) <= 0 then raise exception 'VALIDATION: Qty harus > 0'; end if;
  v_no := app.next_doc_no('ADJ');
  insert into public.stock_adjustments (adjustment_no, idempotency_key, location_id, material_id, direction, qty, reason, source, requested_by,
    status, approved_by, approved_at)
  values (v_no, v_key, coalesce(nullif(p->>'location_id','')::uuid, (app.wh()).location_id), (p->>'material_id')::uuid, p->>'direction',
    (p->>'qty')::numeric, p->>'reason', 'MANUAL', v_uid, 'POSTED', v_uid, now())
  returning * into a;
  perform app.apply_movement(a.location_id, a.material_id, a.qty, (case when a.direction = 'IN' then 1 else -1 end)::smallint,
    case when a.direction = 'IN' then 'ADJUSTMENT_IN' else 'ADJUSTMENT_OUT' end, 'ADJUSTMENT', a.id, a.adjustment_no, null, false, a.reason);
  perform app.refresh_stock_alert(a.material_id, a.location_id);
  perform app.audit('ADJUSTMENT_POSTED', 'inventory', a.id::text, null, to_jsonb(a), a.reason);
  return jsonb_build_object('id', a.id, 'adjustment_no', v_no, 'duplicate', false, 'status', 'POSTED');
end $$;
