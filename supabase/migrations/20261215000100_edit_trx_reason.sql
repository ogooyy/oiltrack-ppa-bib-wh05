-- =====================================================================
-- OILTRACK - Edit transaksi wajib menyertakan alasan.
-- Record lama tetap tersimpan sebagai VOID dengan alasan "Diedit: <alasan>",
-- sehingga jejak koreksi bisa ditelusuri dari Riwayat.
-- =====================================================================
create or replace function public.edit_trx(p_id uuid, p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid uuid := app.require_role(array['ADMIN','OPERATOR','OILMAN']);
  h public.trx_headers; r jsonb; v_n int;
  v_reason text := btrim(coalesce(p->>'editReason', ''));
begin
  if length(v_reason) < 3 then raise exception 'VALIDATION: Isi alasan edit (minimal 3 karakter).'; end if;
  select * into h from public.trx_headers where id = p_id for update;
  if not found then raise exception 'NOT_FOUND: Transaksi tidak ditemukan.'; end if;
  if h.status = 'VOID' then raise exception 'TRX_STATUS: Transaksi yang sudah dihapus tidak bisa diedit.'; end if;
  perform app.void_trx_core(p_id, 'Diedit: ' || left(v_reason, 300), v_uid);
  select count(*) into v_n from public.trx_headers where trx_no like h.trx_no || '/E%';
  update public.trx_headers set trx_no = h.trx_no || '/E' || (v_n + 1) where id = p_id;
  r := app.post_trx_core(jsonb_set(p - 'editReason', '{type}', to_jsonb(h.trx_type)), v_uid, coalesce(h.created_by_name, app.profile_name(v_uid)),
    h.request_id, true, h.trx_no);
  update public.trx_headers set replaced_by = (r->>'id')::uuid where id = p_id;
  return r;
end $$;
