-- =====================================================================
-- OILTRACK 0006 - Read models: stock monitoring, dashboard, vendor
-- performance, aging, global search, time-based alerts
-- All are SECURITY DEFINER read functions guarded by app.is_active_user().
-- =====================================================================

create or replace function public.stock_status(p_qty numeric, p_safety numeric, p_rop numeric, p_max numeric, p_min numeric)
returns text language sql immutable as $$
  select case
    when p_qty <= 0 then 'OUT_OF_STOCK'
    when p_safety is not null and p_qty <= p_safety then 'CRITICAL'
    when p_rop is not null and p_qty <= p_rop then 'LOW_STOCK'
    when p_max is not null and p_qty > p_max then 'OVERSTOCK'
    else 'NORMAL' end
$$;

-- Stock monitoring for a location over a period (default: month-to-date WITA)
create or replace function public.get_stock_monitoring(p_location uuid default null, p_from date default null, p_to date default null)
returns table (
  material_id uuid, material_code text, description text, category text, stock_class text, uom text,
  opening_qty numeric, receiving_qty numeric, issuing_qty numeric, transfer_in_qty numeric, transfer_out_qty numeric,
  adjustment_qty numeric, current_qty numeric, outstanding_fillup numeric, min_stock numeric, max_stock numeric,
  safety_stock numeric, reorder_point numeric, avg_daily_consumption numeric, days_of_stock numeric, stock_status text,
  last_updated timestamptz, is_active boolean)
language plpgsql stable security definer set search_path = public as $$
declare v_loc uuid := coalesce(p_location, (app.wh()).location_id);
  v_from timestamptz; v_to timestamptz;
begin
  if not app.is_active_user() then raise exception 'AUTH_REQUIRED'; end if;
  v_from := (coalesce(p_from, date_trunc('month', now() at time zone app.tz())::date)::timestamp) at time zone app.tz();
  v_to := ((coalesce(p_to, (now() at time zone app.tz())::date) + 1)::timestamp) at time zone app.tz();
  return query
  with mv as (
    select sm.material_id,
      sum(sm.signed_qty) filter (where sm.occurred_at < v_from) as opening,
      sum(case when sm.movement_type in ('RECEIVING','OPENING') then sm.qty when sm.movement_type = 'REVERSAL_OUT' and sm.ref_type = 'RECEIVING' then -sm.qty else 0 end)
        filter (where sm.occurred_at >= v_from and sm.occurred_at < v_to) as rcv,
      sum(case when sm.movement_type = 'ISSUING' then sm.qty when sm.movement_type = 'REVERSAL_IN' and sm.ref_type = 'ISSUING' then -sm.qty else 0 end)
        filter (where sm.occurred_at >= v_from and sm.occurred_at < v_to) as iss,
      sum(sm.qty) filter (where sm.occurred_at >= v_from and sm.occurred_at < v_to and sm.movement_type = 'TRANSFER_IN') as tin,
      sum(sm.qty) filter (where sm.occurred_at >= v_from and sm.occurred_at < v_to and sm.movement_type = 'TRANSFER_OUT') as tout,
      sum(case when sm.movement_type = 'ADJUSTMENT_IN' then sm.qty when sm.movement_type = 'ADJUSTMENT_OUT' then -sm.qty else 0 end)
        filter (where sm.occurred_at >= v_from and sm.occurred_at < v_to) as adj
    from public.stock_movements sm where sm.location_id = v_loc and sm.occurred_at < v_to
    group by sm.material_id
  ), adc as (
    select m2.id, public.avg_daily_consumption(m2.id) as adc from public.materials m2
  )
  select m.id, m.material_code, m.description, c.name, coalesce(c.stock_class, 'OTHER'), m.base_uom,
    coalesce(mv.opening, 0)::numeric, coalesce(mv.rcv, 0)::numeric, coalesce(mv.iss, 0)::numeric, coalesce(mv.tin, 0)::numeric,
    coalesce(mv.tout, 0)::numeric, coalesce(mv.adj, 0)::numeric, coalesce(b.qty, 0)::numeric,
    public.open_outstanding(m.id), m.min_stock, m.max_stock, m.safety_stock, m.reorder_point, adc.adc,
    case when coalesce(adc.adc, 0) > 0 then round(coalesce(b.qty, 0) / adc.adc, 1) else null end,
    public.stock_status(coalesce(b.qty, 0), m.safety_stock, m.reorder_point, m.max_stock, m.min_stock),
    b.last_movement_at, m.is_active
  from public.materials m
  left join public.material_categories c on c.id = m.category_id
  left join public.inventory_balances b on b.material_id = m.id and b.location_id = v_loc
  left join mv on mv.material_id = m.id
  left join adc on adc.id = m.id
  where m.is_active or coalesce(b.qty, 0) > 0
  order by m.material_code;
end $$;

-- Executive KPIs. Totals are per UOM (never summed across units).
create or replace function public.get_dashboard_kpis(p_from date default null, p_to date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb; v_loc uuid := (app.wh()).location_id; v_today date := (now() at time zone app.tz())::date;
  v_from timestamptz; v_to timestamptz;
begin
  if not app.is_active_user() then raise exception 'AUTH_REQUIRED'; end if;
  v_from := (coalesce(p_from, v_today)::timestamp) at time zone app.tz();
  v_to := ((coalesce(p_to, v_today) + 1)::timestamp) at time zone app.tz();
  select jsonb_build_object(
    'stock_by_class_uom', coalesce((select jsonb_agg(x) from (
        select coalesce(c.stock_class,'OTHER') as stock_class, m.base_uom as uom, sum(b.qty) as qty
        from public.inventory_balances b join public.materials m on m.id = b.material_id
        left join public.material_categories c on c.id = m.category_id
        where b.location_id = v_loc group by 1, 2 order by 1, 2) x), '[]'::jsonb),
    'active_materials', (select count(*) from public.materials where is_active),
    'below_min', (select count(*) from public.materials m left join public.inventory_balances b on b.material_id = m.id and b.location_id = v_loc
                  where m.is_active and coalesce(b.qty,0) > 0 and public.stock_status(coalesce(b.qty,0), m.safety_stock, m.reorder_point, m.max_stock, m.min_stock) in ('CRITICAL','LOW_STOCK')),
    'out_of_stock', (select count(*) from public.materials m left join public.inventory_balances b on b.material_id = m.id and b.location_id = v_loc
                  where m.is_active and coalesce(b.qty,0) <= 0),
    'receiving_period', coalesce((select jsonb_agg(x) from (select m.base_uom as uom, sum(sm.qty) as qty, count(distinct sm.ref_id) as docs
        from public.stock_movements sm join public.materials m on m.id = sm.material_id
        where sm.movement_type = 'RECEIVING' and sm.location_id = v_loc and sm.occurred_at >= v_from and sm.occurred_at < v_to group by 1) x), '[]'::jsonb),
    'issuing_period', coalesce((select jsonb_agg(x) from (select m.base_uom as uom, sum(sm.qty) as qty, count(distinct sm.ref_id) as docs
        from public.stock_movements sm join public.materials m on m.id = sm.material_id
        where sm.movement_type = 'ISSUING' and sm.location_id = v_loc and sm.occurred_at >= v_from and sm.occurred_at < v_to group by 1) x), '[]'::jsonb),
    'outstanding_fillup', (select count(distinct fh.id) from public.fillup_headers fh join public.fillup_items fi on fi.fillup_id = fh.id
        where fh.status in ('APPROVED','SENT_TO_VENDOR','CONFIRMED','IN_TRANSIT','PARTIAL_RECEIVED') and fi.requested_qty - fi.received_qty - fi.cancelled_qty > 0),
    'overdue_fillup', (select count(distinct fh.id) from public.fillup_headers fh join public.fillup_items fi on fi.fillup_id = fh.id
        where fh.status in ('APPROVED','SENT_TO_VENDOR','CONFIRMED','IN_TRANSIT','PARTIAL_RECEIVED')
          and fi.requested_qty - fi.received_qty - fi.cancelled_qty > 0 and coalesce(fi.required_date, fh.eta_date) < v_today),
    'ibc_outstanding', (select count(*) from public.containers where container_type = 'IBC' and is_active and status in ('AT_WH05','AT_LUBE_STATION','READY_TO_RETURN','IN_TRANSIT','DAMAGED')),
    'gt_outstanding', (select count(*) from public.containers where container_type = 'GREASE_TANK' and is_active and status in ('AT_WH05','AT_LUBE_STATION','READY_TO_RETURN','IN_TRANSIT','DAMAGED')),
    'pending_documents', (select count(*) from public.material_requests where status in ('GENERATED','PENDING_APPROVAL'))
                        + (select count(*) from public.fillup_headers where status = 'PENDING_APPROVAL')
                        + (select count(*) from public.transfer_headers where status in ('DRAFT','IN_TRANSIT','PARTIAL_RECEIVED'))
                        + (select count(*) from public.stock_adjustments where status = 'PENDING_APPROVAL')
                        + (select count(*) from public.delivery_notes where status in ('DRAFT','ISSUED','IN_TRANSIT'))
  ) into v;
  return v;
end $$;

-- Daily receiving vs issuing per UOM over a range (operational date)
create or replace function public.get_daily_movement(p_from date, p_to date, p_material uuid default null)
returns table (operational_date date, uom text, receiving numeric, issuing numeric, transfer_out numeric)
language sql stable security definer set search_path = public as $$
  select d::date, u.uom,
    coalesce(sum(sm.qty) filter (where sm.movement_type = 'RECEIVING'), 0),
    coalesce(sum(sm.qty) filter (where sm.movement_type = 'ISSUING'), 0),
    coalesce(sum(sm.qty) filter (where sm.movement_type = 'TRANSFER_OUT'), 0)
  from generate_series(p_from, p_to, interval '1 day') d
  cross join (select distinct base_uom as uom from public.materials where is_active) u
  left join public.stock_movements sm on sm.operational_date = d::date and sm.location_id = (app.wh()).location_id
    and (p_material is null or sm.material_id = p_material)
    and exists (select 1 from public.materials m where m.id = sm.material_id and m.base_uom = u.uom)
  where app.is_active_user()
  group by 1, 2 order by 1, 2
$$;

create or replace function public.get_consumption_breakdown(p_from date, p_to date, p_group text)
returns table (group_key text, group_name text, uom text, qty numeric)
language sql stable security definer set search_path = public as $$
  select case p_group when 'DEPARTMENT' then d.code when 'MATERIAL' then m.material_code
                      when 'CATEGORY' then coalesce(c.code, '-') else coalesce(l.code, h.destination_text, '-') end,
         case p_group when 'DEPARTMENT' then d.name when 'MATERIAL' then m.description
                      when 'CATEGORY' then coalesce(c.name, 'Uncategorized') else coalesce(l.name, h.destination_text, 'Unspecified') end,
         m.base_uom, sum(i.issued_qty)
  from public.issuing_items i
  join public.issuing_headers h on h.id = i.issuing_id and h.status = 'POSTED'
  join public.materials m on m.id = i.material_id
  left join public.material_categories c on c.id = m.category_id
  left join public.departments d on d.id = h.department_id
  left join public.locations l on l.id = h.destination_location_id
  where h.operational_date between p_from and p_to and app.is_active_user()
  group by 1, 2, 3 order by 4 desc
$$;

-- Supply to lube stations (internal transfers received; not consumption)
create or replace function public.get_lube_station_supply(p_from date, p_to date)
returns table (lube_station text, uom text, qty numeric)
language sql stable security definer set search_path = public as $$
  select ls.name, ti.uom, sum(tr.received_qty)
  from public.transfer_receipts tr join public.transfer_items ti on ti.id = tr.transfer_item_id
  join public.transfer_headers th on th.id = tr.transfer_id join public.lube_stations ls on ls.id = th.destination_lube_station_id
  where (tr.received_at at time zone app.tz())::date between p_from and p_to and app.is_active_user()
  group by 1, 2 order by 3 desc
$$;

create or replace function public.get_monthly_movement(p_months int default 12)
returns table (month text, uom text, receiving numeric, issuing numeric)
language sql stable security definer set search_path = public as $$
  select to_char(date_trunc('month', sm.operational_date), 'YYYY-MM'), m.base_uom,
    coalesce(sum(sm.qty) filter (where sm.movement_type = 'RECEIVING'), 0),
    coalesce(sum(sm.qty) filter (where sm.movement_type = 'ISSUING'), 0)
  from public.stock_movements sm join public.materials m on m.id = sm.material_id
  where sm.location_id = (app.wh()).location_id and sm.operational_date >= (date_trunc('month', now() at time zone app.tz()) - make_interval(months => p_months - 1))::date
    and app.is_active_user()
  group by 1, 2 order by 1, 2
$$;

create or replace function public.get_stock_trend(p_material uuid, p_days int default 30)
returns table (day date, closing_qty numeric)
language sql stable security definer set search_path = public as $$
  select d::date, coalesce((select sum(signed_qty) from public.stock_movements sm
     where sm.material_id = p_material and sm.location_id = (app.wh()).location_id
       and sm.occurred_at < ((d::date + 1)::timestamp at time zone app.tz())), 0)
  from generate_series((now() at time zone app.tz())::date - (p_days - 1), (now() at time zone app.tz())::date, interval '1 day') d
  where app.is_active_user()
$$;

-- Outstanding supply (line level)
create or replace view public.v_fillup_outstanding with (security_invoker = true) as
select fi.id as fillup_item_id, fh.id as fillup_id, fh.fillup_no, fh.status, fh.email_status, fh.approval_status, fh.priority,
  fh.request_date, coalesce(fi.required_date, fh.eta_date) as due_date, fh.vendor_id, v.name as vendor_name, v.code as vendor_code,
  fi.material_id, m.material_code, m.description, fi.uom, fi.requested_qty, fi.received_qty, fi.cancelled_qty,
  (fi.requested_qty - fi.received_qty - fi.cancelled_qty) as outstanding_qty,
  (fh.status in ('SENT_TO_VENDOR','CONFIRMED','IN_TRANSIT','PARTIAL_RECEIVED')) as is_sent_to_vendor,
  ((now() at time zone app.tz())::date - fh.request_date) as age_days,
  (coalesce(fi.required_date, fh.eta_date) < (now() at time zone app.tz())::date
     and fi.requested_qty - fi.received_qty - fi.cancelled_qty > 0) as is_overdue
from public.fillup_items fi
join public.fillup_headers fh on fh.id = fi.fillup_id
join public.vendors v on v.id = fh.vendor_id
join public.materials m on m.id = fi.material_id
where fh.status in ('PENDING_APPROVAL','APPROVED','SENT_TO_VENDOR','CONFIRMED','IN_TRANSIT','PARTIAL_RECEIVED','ON_HOLD')
  and fi.requested_qty - fi.received_qty - fi.cancelled_qty > 0;

-- Vendor performance (transparent formula; per UOM for quantities)
create or replace function public.get_vendor_performance(p_from date default null, p_to date default null)
returns table (vendor_id uuid, vendor_code text, vendor_name text, total_fillup bigint, uom text,
  requested_qty numeric, received_qty numeric, outstanding_qty numeric, rejected_qty numeric,
  fulfillment_rate numeric, due_lines bigint, ontime_lines bigint, ontime_rate numeric,
  avg_lead_time_days numeric, overdue_lines bigint, partial_deliveries bigint, container_outstanding bigint)
language sql stable security definer set search_path = public as $$
  with lines as (
    select fh.vendor_id, fi.*, coalesce(fi.required_date, fh.eta_date) as due_date, fh.approved_at, fh.status as h_status
    from public.fillup_items fi join public.fillup_headers fh on fh.id = fi.fillup_id
    where fh.approval_status = 'APPROVED'
      and (p_from is null or fh.request_date >= p_from) and (p_to is null or fh.request_date <= p_to)
      and fi.cancelled_qty < fi.requested_qty           -- fully cancelled lines excluded
  ), rej as (
    select fh.vendor_id, ri.uom, sum(ri.rejected_qty) as rejected
    from public.receiving_items ri join public.receiving_headers fh on fh.id = ri.receiving_id and fh.status = 'POSTED'
    where (p_from is null or fh.operational_date >= p_from) and (p_to is null or fh.operational_date <= p_to)
    group by 1, 2
  ), lead as (
    select fh.vendor_id, avg(extract(epoch from (fi.fully_received_at - fh.approved_at)) / 86400.0) as avg_lead
    from public.fillup_items fi join public.fillup_headers fh on fh.id = fi.fillup_id
    where fi.fully_received_at is not null and fh.approved_at is not null group by 1
  ), parts as (
    select fh.vendor_id, count(*) as n from (
      select fi.id, fi.fillup_id from public.fillup_receiving_allocations fa join public.fillup_items fi on fi.id = fa.fillup_item_id
      where not fa.is_reversed group by fi.id, fi.fillup_id having count(*) > 1) x
    join public.fillup_headers fh on fh.id = x.fillup_id group by 1
  )
  select v.id, v.code, v.name, count(distinct l.fillup_id), l.uom,
    coalesce(sum(l.requested_qty - l.cancelled_qty), 0), coalesce(sum(l.received_qty), 0),
    coalesce(sum(l.requested_qty - l.cancelled_qty - l.received_qty), 0), coalesce(max(rej.rejected), 0),
    case when sum(l.requested_qty - l.cancelled_qty) > 0 then round(100 * sum(l.received_qty) / sum(l.requested_qty - l.cancelled_qty), 1) end,
    count(*) filter (where l.due_date <= (now() at time zone app.tz())::date),
    count(*) filter (where l.due_date <= (now() at time zone app.tz())::date and l.fully_received_at is not null
                       and (l.fully_received_at at time zone app.tz())::date <= l.due_date),
    case when count(*) filter (where l.due_date <= (now() at time zone app.tz())::date) > 0 then
      round(100.0 * count(*) filter (where l.due_date <= (now() at time zone app.tz())::date and l.fully_received_at is not null
                       and (l.fully_received_at at time zone app.tz())::date <= l.due_date)
            / count(*) filter (where l.due_date <= (now() at time zone app.tz())::date), 1) end,
    round(max(lead.avg_lead)::numeric, 1),
    count(*) filter (where l.due_date < (now() at time zone app.tz())::date and l.requested_qty - l.cancelled_qty - l.received_qty > 0),
    coalesce(max(parts.n), 0),
    (select count(*) from public.containers c where c.owner_vendor_id = v.id and c.is_active and c.status not in ('AT_VENDOR','RETURNED'))
  from public.vendors v
  left join lines l on l.vendor_id = v.id
  left join rej on rej.vendor_id = v.id and rej.uom = l.uom
  left join lead on lead.vendor_id = v.id
  left join parts on parts.vendor_id = v.id
  where app.is_active_user()
  group by v.id, v.code, v.name, l.uom
  order by v.code, l.uom
$$;

-- Container aging with configurable buckets
create or replace function public.get_container_aging()
returns table (container_id uuid, container_type text, serial_no text, vendor_name text, status text, location_name text,
  content_status text, physical_condition text, last_received_at timestamptz, days_outstanding int, bucket text,
  expected_return_date date, is_overdue boolean, last_dn_no text)
language sql stable security definer set search_path = public as $$
  with cfg as (select coalesce((app.setting('aging_buckets') ->> 0)::int, 7) b1, coalesce((app.setting('aging_buckets') ->> 1)::int, 14) b2,
                      coalesce((app.setting('aging_buckets') ->> 2)::int, 30) b3)
  select c.id, c.container_type, c.serial_no, v.name, c.status, l.name, c.content_status, c.physical_condition, c.last_received_at,
    ((now() at time zone app.tz())::date - (c.last_received_at at time zone app.tz())::date)::int,
    case when c.last_received_at is null then 'N/A'
         when (now()::date - c.last_received_at::date) <= cfg.b1 then '0-' || cfg.b1
         when (now()::date - c.last_received_at::date) <= cfg.b2 then (cfg.b1 + 1) || '-' || cfg.b2
         when (now()::date - c.last_received_at::date) <= cfg.b3 then (cfg.b2 + 1) || '-' || cfg.b3
         else '>' || cfg.b3 end,
    c.expected_return_date, coalesce(c.expected_return_date < (now() at time zone app.tz())::date, false),
    (select dn_no from public.delivery_notes where id = c.last_dn_id)
  from public.containers c cross join cfg
  join public.vendors v on v.id = c.owner_vendor_id
  left join public.locations l on l.id = c.current_location_id
  where c.is_active and c.status not in ('AT_VENDOR','RETURNED') and app.is_active_user()
  order by 10 desc nulls last
$$;

-- Global search across master data & documents
create or replace function public.global_search(p_q text, p_limit int default 20)
returns table (kind text, ref_id uuid, label text, sublabel text, link text)
language sql stable security definer set search_path = public as $$
  with q as (select '%' || lower(trim(p_q)) || '%' as s)
  (select 'Material', m.id, m.material_code, m.description, '/stock?material=' || m.id from public.materials m, q
     where lower(m.material_code) like q.s or lower(m.description) like q.s limit p_limit)
  union all
  (select 'Fill Up', f.id, f.fillup_no, v.name || ' · ' || f.status, '/supply/fillup/' || f.id
     from public.fillup_headers f join public.vendors v on v.id = f.vendor_id, q where lower(f.fillup_no) like q.s limit p_limit)
  union all
  (select 'Delivery Note', d.id, d.dn_no, d.movement_type || ' · ' || d.status, '/containers/dn/' || d.id from public.delivery_notes d, q
     where lower(d.dn_no) like q.s limit p_limit)
  union all
  (select 'Material Request', r.id, r.mr_no, r.status, '/documents/mr/' || r.id from public.material_requests r, q
     where lower(r.mr_no) like q.s limit p_limit)
  union all
  (select case c.container_type when 'IBC' then 'IBC' else 'Grease Tank' end, c.id, c.serial_no, v.name || ' · ' || c.status,
     '/containers/' || c.id from public.containers c join public.vendors v on v.id = c.owner_vendor_id, q
     where lower(c.serial_no) like q.s limit p_limit)
  union all
  (select 'Receiving', h.id, h.receiving_no, 'DO ' || h.vendor_do_no, '/transactions/history?ref=' || h.receiving_no
     from public.receiving_headers h, q where lower(h.receiving_no) like q.s or lower(h.vendor_do_no) like q.s limit p_limit)
  union all
  (select 'Issuing', h.id, h.issuing_no, h.requester_name, '/transactions/history?ref=' || h.issuing_no
     from public.issuing_headers h, q where lower(h.issuing_no) like q.s limit p_limit)
  union all
  (select 'Transfer', h.id, h.transfer_no, h.status, '/transactions/transfer/' || h.id
     from public.transfer_headers h, q where lower(h.transfer_no) like q.s limit p_limit)
$$;

-- Time-based alerts (overdue Fill Up, due soon, container overdue, unclosed shift). Idempotent.
create or replace function public.refresh_time_alerts()
returns int language plpgsql volatile security definer set search_path = public as $$
declare r record; n int := 0; v_today date := (now() at time zone app.tz())::date; v_soon int := coalesce((app.setting('fillup_due_soon_days') #>> '{}')::int, 2);
  v_shift record;
begin
  if not (app.is_active_user() or current_user in ('postgres','service_role')) then raise exception 'AUTH_REQUIRED'; end if;
  for r in select distinct fillup_id, fillup_no, vendor_name, min(due_date) due from public.v_fillup_outstanding
           where status not in ('PENDING_APPROVAL','ON_HOLD') group by 1,2,3 loop
    if r.due < v_today then
      perform app.notify('FILLUP', 'CRITICAL', 'Fill Up overdue: ' || r.fillup_no, r.vendor_name || ' · due ' || r.due, '/supply/fillup/' || r.fillup_id, 'FU_OVERDUE:' || r.fillup_id);
      n := n + 1;
    elsif r.due <= v_today + v_soon then
      perform app.notify('FILLUP', 'WARNING', 'Fill Up jatuh tempo: ' || r.fillup_no, r.vendor_name || ' · due ' || r.due, '/supply/fillup/' || r.fillup_id, 'FU_DUESOON:' || r.fillup_id);
      n := n + 1;
    end if;
  end loop;
  for r in select * from public.containers where is_active and status not in ('AT_VENDOR','RETURNED') and expected_return_date < v_today loop
    perform app.notify('CONTAINER', 'WARNING', case r.container_type when 'IBC' then 'IBC' else 'Grease Tank' end || ' overdue return: ' || r.serial_no,
      'Expected ' || r.expected_return_date, '/containers/' || r.id, 'CONTAINER_OVERDUE:' || r.id);
    n := n + 1;
  end loop;
  -- previous shift still open?
  select * into v_shift from public.resolve_shift(now() - interval '13 hours');
  for r in select * from public.operational_shifts where status in ('OPEN','REOPENED')
           and (operational_date, shift_no) < (select operational_date, shift_no from public.resolve_shift(now())) loop
    perform app.notify('SHIFT', 'WARNING', 'Shift belum ditutup', 'Shift ' || r.shift_no || ' · ' || r.operational_date, '/shift',
      'SHIFT_OPEN:' || r.operational_date || ':' || r.shift_no);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.get_my_notifications(p_limit int default 30)
returns table (id uuid, category text, severity text, title text, message text, link text, created_at timestamptz, is_read boolean, is_resolved boolean)
language sql stable security definer set search_path = public as $$
  select n.id, n.category, n.severity, n.title, n.message, n.link, n.created_at, (r.user_id is not null), n.is_resolved
  from public.notifications n
  left join public.notification_reads r on r.notification_id = n.id and r.user_id = auth.uid()
  where app.is_active_user() and (n.target_role is null or app.has_role(array[n.target_role]))
    and (not n.is_resolved or n.created_at > now() - interval '3 days')
  order by n.is_resolved, n.created_at desc limit p_limit
$$;

create or replace function public.mark_notifications_read(p_ids uuid[])
returns void language sql volatile security definer set search_path = public as $$
  insert into public.notification_reads (notification_id, user_id)
  select unnest(p_ids), auth.uid() where app.is_active_user()
  on conflict do nothing
$$;
