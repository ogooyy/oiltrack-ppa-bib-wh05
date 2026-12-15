-- =====================================================================
-- OILTRACK - Stock opname untuk alur OGDC.
-- Input hasil hitung: ADMIN / OPERATOR / OILMAN (dulu OPERATOR, SUPERVISOR).
-- Posting selisih ke stok: ADMIN (dulu khusus SUPERVISOR). Super Admin selalu boleh.
-- Notifikasi selisih diarahkan ke menu /opname.
-- =====================================================================
create or replace function public.submit_opname(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['ADMIN','OPERATOR','OILMAN','SUPERVISOR']); v_key uuid := (p->>'idempotency_key')::uuid;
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
    perform app.notify('OPNAME', 'WARNING', 'Selisih stock opname: ' || v_no, 'Perlu diposting oleh Admin', '/opname', 'OPNAME:' || v_id, 'ADMIN');
  end if;
  return jsonb_build_object('id', v_id, 'opname_no', v_no, 'has_variance', v_var, 'duplicate', false);
end $$;

create or replace function public.approve_opname(p_id uuid, p_approve boolean, p_reason text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['ADMIN','SUPERVISOR']); o public.stock_opnames; it record; v_adj text; v_aid uuid; v_n int := 0;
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

