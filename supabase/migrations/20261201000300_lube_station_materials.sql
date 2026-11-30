-- Material yang dilayani tiap Lube Station (SLOC). Dipakai untuk memfilter pilihan
-- material di form transfer. Tidak memengaruhi saldo stok.
create table if not exists public.lube_station_materials (
  lube_station_id uuid not null references public.lube_stations(id) on delete cascade,
  material_id     uuid not null references public.materials(id) on delete cascade,
  created_at      timestamptz not null default now(),
  primary key (lube_station_id, material_id)
);
create index if not exists lube_station_materials_material_idx on public.lube_station_materials(material_id);

alter table public.lube_station_materials enable row level security;
drop policy if exists lsm_read on public.lube_station_materials;
create policy lsm_read on public.lube_station_materials for select to authenticated using (app.is_active_user());
grant select on public.lube_station_materials to authenticated;
revoke insert, update, delete on public.lube_station_materials from anon, authenticated;

-- Ganti seluruh daftar material untuk satu lube station (SUPER_ADMIN).
create or replace function public.set_lube_station_materials(p_station uuid, p_materials uuid[])
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid uuid := app.require_role(array['SUPER_ADMIN']);
  v_old jsonb; v_n int;
begin
  if not exists (select 1 from public.lube_stations where id = p_station) then
    raise exception 'NOT_FOUND: Lube station tidak ditemukan';
  end if;
  select coalesce(jsonb_agg(material_id order by material_id), '[]') into v_old
    from public.lube_station_materials where lube_station_id = p_station;
  delete from public.lube_station_materials
   where lube_station_id = p_station and material_id <> all(coalesce(p_materials, '{}'));
  insert into public.lube_station_materials (lube_station_id, material_id)
  select p_station, m from unnest(coalesce(p_materials, '{}')) m
  on conflict do nothing;
  select count(*) into v_n from public.lube_station_materials where lube_station_id = p_station;
  perform app.audit('SET_LS_MATERIALS', 'master', p_station::text, jsonb_build_object('materials', v_old),
    jsonb_build_object('materials', to_jsonb(coalesce(p_materials, '{}'))));
  return jsonb_build_object('lube_station_id', p_station, 'count', v_n);
end $$;

grant execute on function public.set_lube_station_materials(uuid, uuid[]) to authenticated;
revoke execute on function public.set_lube_station_materials(uuid, uuid[]) from anon, public;
