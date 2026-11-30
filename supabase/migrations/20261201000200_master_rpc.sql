-- =====================================================================
-- OILTRACK 0011 - Atomic master-data helpers that need a linked location
-- (lube stations and vendors own a row in public.locations).
-- =====================================================================
create or replace function public.upsert_lube_station(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['SUPER_ADMIN']); v_id uuid := nullif(p->>'id','')::uuid; v_loc uuid; v_code text := upper(trim(p->>'code'));
begin
  if coalesce(v_code,'') = '' or coalesce(trim(p->>'name'),'') = '' then raise exception 'VALIDATION: Kode dan nama wajib diisi'; end if;
  if v_id is null then
    insert into public.locations (code, name, location_type) values (v_code, trim(p->>'name'), 'LUBE_STATION') returning id into v_loc;
    insert into public.lube_stations (code, name, location_id, area, pic_name, is_active)
    values (v_code, trim(p->>'name'), v_loc, nullif(p->>'area',''), nullif(p->>'pic_name',''), coalesce((p->>'is_active')::boolean, true)) returning id into v_id;
  else
    update public.lube_stations set code = v_code, name = trim(p->>'name'), area = nullif(p->>'area',''), pic_name = nullif(p->>'pic_name',''),
      is_active = coalesce((p->>'is_active')::boolean, true) where id = v_id returning location_id into v_loc;
    update public.locations set code = v_code, name = trim(p->>'name'), is_active = coalesce((p->>'is_active')::boolean, true) where id = v_loc;
  end if;
  return jsonb_build_object('id', v_id, 'location_id', v_loc);
end $$;

create or replace function public.upsert_vendor(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := app.require_role(array['SUPER_ADMIN']); v_id uuid := nullif(p->>'id','')::uuid; v_loc uuid; v_code text := upper(trim(p->>'code'));
begin
  if coalesce(v_code,'') = '' or coalesce(trim(p->>'name'),'') = '' then raise exception 'VALIDATION: Kode dan nama vendor wajib diisi'; end if;
  if v_id is null then
    insert into public.locations (code, name, location_type, holds_stock) values ('VENDOR-' || v_code, 'Vendor ' || trim(p->>'name'), 'VENDOR', false)
    on conflict (code) do update set name = excluded.name returning id into v_loc;
    insert into public.vendors (code, name, location_id) values (v_code, trim(p->>'name'), v_loc) returning id into v_id;
  end if;
  update public.vendors set code = v_code, name = trim(p->>'name'), pic_name = nullif(p->>'pic_name',''), primary_email = nullif(lower(trim(p->>'primary_email')),''),
    additional_emails = coalesce(array(select lower(trim(x)) from jsonb_array_elements_text(coalesce(p->'additional_emails','[]'::jsonb)) x where trim(x) <> ''), '{}'),
    cc_emails = coalesce(array(select lower(trim(x)) from jsonb_array_elements_text(coalesce(p->'cc_emails','[]'::jsonb)) x where trim(x) <> ''), '{}'),
    phone = nullif(p->>'phone',''), lead_time_days = nullif(p->>'lead_time_days','')::int, address = nullif(p->>'address',''),
    is_active = coalesce((p->>'is_active')::boolean, true), notes = nullif(p->>'notes','')
  where id = v_id;
  return jsonb_build_object('id', v_id);
end $$;

grant execute on function public.upsert_lube_station(jsonb), public.upsert_vendor(jsonb) to authenticated;
revoke execute on function public.upsert_lube_station(jsonb), public.upsert_vendor(jsonb) from anon, public;
