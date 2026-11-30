-- =====================================================================
-- OILTRACK 0009 - Hardening: pin search_path on remaining helper functions
-- (Supabase advisor 0011). SECURITY DEFINER RPCs callable by `authenticated`
-- are intentional: each one enforces its role via app.require_role().
-- =====================================================================
alter function app.touch_updated_at() set search_path = public;
alter function app.idem_lock(uuid) set search_path = public;
alter function app.block_ledger_mutation() set search_path = public;
alter function app.tz() set search_path = public;
alter function public.stock_status(numeric, numeric, numeric, numeric, numeric) set search_path = public;
