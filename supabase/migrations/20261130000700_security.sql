-- =====================================================================
-- OILTRACK 0007 - Row Level Security, grants, storage, realtime
-- Principle: reads require an active profile; every inventory-affecting
-- write goes through SECURITY DEFINER RPCs that check roles server-side.
-- =====================================================================

-- ---------- enable RLS everywhere ----------
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;

-- ---------- read policies (active users) ----------
do $$ declare t text; begin
  foreach t in array array[
    'system_settings','roles','locations','warehouses','departments','lube_stations','material_categories','uoms','vendors',
    'materials','material_uom_conversions','vendor_materials','shift_definitions','document_types',
    'inventory_balances','stock_movements','operational_shifts','shift_stock_snapshots','daily_stock_snapshots',
    'attachments','approval_logs',
    'fillup_headers','fillup_items','fillup_status_history','vendor_confirmations','email_outbox','email_logs',
    'containers','container_movements','receiving_headers','receiving_items','fillup_receiving_allocations',
    'issuing_headers','issuing_items','transfer_headers','transfer_items','transfer_receipts','transfer_discrepancies',
    'stock_opnames','stock_opname_items','stock_adjustments','delivery_notes','delivery_note_items',
    'material_requests','material_request_items','transfer_documents','document_templates','profiles']
  loop
    execute format('create policy %1$s_read on public.%1$I for select to authenticated using (app.is_active_user())', t);
  end loop;
end $$;

-- the user's own profile is readable even before activation checks
create policy profiles_read_self on public.profiles for select to authenticated using (id = auth.uid());
create policy user_roles_read on public.user_roles for select to authenticated using (user_id = auth.uid() or app.has_role(array['SUPER_ADMIN']));
create policy audit_logs_read on public.audit_logs for select to authenticated using (app.has_role(array['SUPER_ADMIN']));
create policy document_sequences_read on public.document_sequences for select to authenticated using (app.has_role(array['SUPER_ADMIN']));

-- notifications: role-targeted
create policy notifications_read on public.notifications for select to authenticated
  using (app.is_active_user() and (target_role is null or app.has_role(array[target_role])));
create policy notification_reads_own on public.notification_reads for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- master data write policies ----------
do $$ declare t text; begin
  foreach t in array array['system_settings','roles','locations','warehouses','departments','lube_stations','material_categories',
    'uoms','vendors','materials','material_uom_conversions','vendor_materials','shift_definitions','document_types','document_templates']
  loop
    execute format('create policy %1$s_admin_ins on public.%1$I for insert to authenticated with check (app.has_role(array[''SUPER_ADMIN'']))', t);
    execute format('create policy %1$s_admin_upd on public.%1$I for update to authenticated using (app.has_role(array[''SUPER_ADMIN''])) with check (app.has_role(array[''SUPER_ADMIN'']))', t);
  end loop;
end $$;

-- Containers: supervisors and operators can register new IBC/GT; status changes go through RPCs
create policy containers_ins on public.containers for insert to authenticated with check (app.has_role(array['SUPERVISOR','OPERATOR']));
create policy containers_upd on public.containers for update to authenticated
  using (app.has_role(array['SUPERVISOR'])) with check (app.has_role(array['SUPERVISOR']));

-- Profiles & roles: admin manages; users may edit their own contact fields (column-limited via grant below)
create policy profiles_admin_upd on public.profiles for update to authenticated using (app.has_role(array['SUPER_ADMIN']));
create policy profiles_self_upd on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy user_roles_admin on public.user_roles for all to authenticated
  using (app.has_role(array['SUPER_ADMIN'])) with check (app.has_role(array['SUPER_ADMIN']));

-- Attachments: uploader registers metadata; no delete
create policy attachments_ins on public.attachments for insert to authenticated
  with check (app.is_active_user() and uploaded_by = auth.uid());

-- ---------- grants ----------
revoke all on all tables in schema public from anon;
grant select on all tables in schema public to authenticated;
grant insert, update on public.system_settings, public.roles, public.locations, public.warehouses, public.departments,
  public.lube_stations, public.material_categories, public.uoms, public.vendors, public.materials, public.material_uom_conversions,
  public.shift_definitions, public.document_types, public.document_templates, public.containers to authenticated;
grant insert, update, delete on public.vendor_materials, public.user_roles, public.notification_reads to authenticated;
grant insert on public.attachments to authenticated;
-- self-service profile edit limited to safe columns; admin edits everything via RLS above
grant update (full_name, phone, position, employee_id, last_seen_at, is_active, email) on public.profiles to authenticated;
grant all on all tables in schema public to service_role;

-- ---------- function execution ----------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.record_email_result(uuid, boolean, text, text, text) from authenticated;
revoke execute on function public.mark_email_sending(uuid) from authenticated;

revoke execute on all functions in schema app from public, anon, authenticated;
grant execute on function app.has_role(text[]), app.has_role_at(text[], uuid), app.is_active_user(), app.tz(),
  app.setting(text, jsonb) to authenticated;
grant execute on all functions in schema app to service_role;

-- profile is_active can only be changed by admins (self-update cannot deactivate/activate oneself)
create or replace function app.guard_profile_update() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.is_active is distinct from old.is_active or new.email is distinct from old.email) and not app.has_role(array['SUPER_ADMIN'])
     and current_user not in ('postgres','service_role','supabase_admin') then
    raise exception 'FORBIDDEN: Hanya Super Admin yang dapat mengubah status/email user';
  end if;
  return new;
end $$;
create trigger t_profiles_guard before update on public.profiles for each row execute function app.guard_profile_update();

-- ---------- storage (private bucket, signed URLs only) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('oiltrack-private', 'oiltrack-private', false, 10485760,
  array['image/jpeg','image/png','image/webp','image/heic','application/pdf'])
on conflict (id) do update set public = false;

create policy oiltrack_private_read on storage.objects for select to authenticated
  using (bucket_id = 'oiltrack-private' and app.is_active_user());
create policy oiltrack_private_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'oiltrack-private' and app.is_active_user());

-- ---------- realtime ----------
do $$ declare t text; begin
  foreach t in array array['inventory_balances','stock_movements','fillup_headers','containers','notifications','transfer_headers','operational_shifts']
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;
