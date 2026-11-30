-- =====================================================================
-- OILTRACK 0010 - Invite-only accounts.
-- Supabase allows public sign-ups by default. A self-registered account must
-- never gain read access: profiles start INACTIVE unless the account was
-- created by the server with app_metadata.oiltrack_invited = true
-- (only possible with the secret key, i.e. via an admin invite).
-- =====================================================================
alter table public.profiles alter column is_active set default false;

create or replace function app.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, is_active)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
          coalesce((new.raw_app_meta_data->>'oiltrack_invited')::boolean, false))
  on conflict (id) do nothing;
  return new;
end $$;

-- Is there already a Super Admin? (used by the one-time /setup bootstrap)
create or replace function public.has_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles ur join public.profiles p on p.id = ur.user_id and p.is_active
                 where ur.role_code = 'SUPER_ADMIN')
$$;
revoke execute on function public.has_super_admin() from public, anon, authenticated;
grant execute on function public.has_super_admin() to service_role;

-- Fix: inside a SECURITY DEFINER trigger current_user is the owner, so the
-- previous guard never fired. Allow only the service role or direct DB sessions
-- (no JWT subject, e.g. migrations) besides Super Admins.
create or replace function app.guard_profile_update() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.is_active is distinct from old.is_active or new.email is distinct from old.email)
     and not app.has_role(array['SUPER_ADMIN'])
     and coalesce(auth.role(), '') <> 'service_role'
     and auth.uid() is not null then
    raise exception 'FORBIDDEN: Hanya Super Admin yang dapat mengubah status/email user';
  end if;
  return new;
end $$;
