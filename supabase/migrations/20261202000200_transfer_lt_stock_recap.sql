-- =====================================================================
-- Form Transfer Oli & Coolant ke LT (PPA-BIB-F-SCM-29) + rekap stok harian/shift
-- =====================================================================
alter table public.trx_headers add column if not exists doc_kind text not null default 'STD';
alter table public.trx_headers drop constraint if exists trx_headers_doc_kind_chk;
alter table public.trx_headers add constraint trx_headers_doc_kind_chk check (doc_kind in ('STD','TRANSFER_LT'));
alter table public.trx_details add column if not exists sounding_awal numeric(18,3);
alter table public.trx_details add column if not exists sounding_akhir numeric(18,3);
alter table public.trx_details add column if not exists flowmeter_awal numeric(18,3);
alter table public.trx_details add column if not exists flowmeter_akhir numeric(18,3);

create or replace function app.post_trx_core(p jsonb, p_uid uuid, p_user_name text, p_request uuid default null,
  p_validate boolean default true, p_trx_no text default null, p_occurred timestamptz default now(),
  p_idem uuid default null, p_legacy text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_type text := upper(coalesce(p->>'type',''));
  v_id uuid; v_no text; ln jsonb; v_line int := 0; v_mat public.materials; v_qty numeric; v_parts text[];
  v_part text; v_each numeric; v_det uuid; v_mv uuid; v_after numeric; v_loc uuid := app.wh05_location();
  v_dir smallint; v_lines int := 0;
begin
  if v_type not in ('IN','OUT') then raise exception 'VALIDATION: Tipe transaksi harus IN atau OUT'; end if;
  if p_validate and v_type = 'IN' then
    if coalesce(p->>'date','') = '' then raise exception 'VALIDATION: Tanggal penerimaan wajib diisi.'; end if;
    if coalesce(p->>'shift','') = '' then raise exception 'VALIDATION: Shift penerimaan wajib dipilih.'; end if;
    if coalesce(p->>'vendor','') = '' then raise exception 'VALIDATION: Supplier / Vendor wajib dipilih.'; end if;
    if coalesce(trim(p->>'penerima'),'') = '' then raise exception 'VALIDATION: Nama Penerima / Crew Oil Storage wajib diisi.'; end if;
    if coalesce(p->>'receivingTime','') !~ '^\d{1,2}:\d{2}' then raise exception 'VALIDATION: Jam penerimaan wajib diisi.'; end if;
    if coalesce(trim(p->>'transporter'),'') = '' then raise exception 'VALIDATION: Nama Transportir / Ekspedisi wajib diisi.'; end if;
    if coalesce(trim(p->>'driver'),'') = '' then raise exception 'VALIDATION: Nama Driver Supplier wajib diisi.'; end if;
    if coalesce(trim(p->>'vehicleNo'),'') = '' then raise exception 'VALIDATION: No. Polisi kendaraan wajib diisi.'; end if;
    if coalesce(trim(p->>'fillupNo'),'') = '' then raise exception 'VALIDATION: Nomor PO / No Fill Up wajib diisi.'; end if;
    if coalesce(trim(p->>'doNumber'),'') = '' then raise exception 'VALIDATION: Nomor Surat Jalan / DO wajib diisi.'; end if;
    if coalesce(trim(p->>'security'),'') = '' then raise exception 'VALIDATION: Nama Security / Diperiksa Oleh wajib diisi.'; end if;
    if coalesce(trim(p->>'groupLeader'),'') = '' then raise exception 'VALIDATION: Nama Group Leader / Diketahui Oleh wajib diisi.'; end if;
  end if;
  if p_validate and v_type = 'OUT' and coalesce(p->>'date','') = '' then raise exception 'VALIDATION: Tanggal wajib diisi.'; end if;

  v_no := coalesce(p_trx_no, app.ogdc_id(v_type));
  v_dir := case when v_type = 'IN' then 1 else -1 end;
  insert into public.trx_headers (trx_no, legacy_id, idempotency_key, trx_type, trx_date, shift, vendor_name, penerima, sumber, tujuan,
    do_number, fillup_no, receiving_time, transporter, driver, vehicle_no, security_name, group_leader, remarks, photo_path,
    request_id, created_by, created_by_name, created_at, doc_kind)
  values (v_no, p_legacy, p_idem, v_type, coalesce(nullif(p->>'date','')::date, (now() at time zone 'Asia/Makassar')::date),
    nullif(p->>'shift',''), nullif(upper(trim(p->>'vendor')),''), nullif(trim(p->>'penerima'),''), nullif(upper(trim(p->>'sumber')),''),
    nullif(upper(trim(p->>'tujuan')),''), nullif(trim(p->>'doNumber'),''), nullif(upper(trim(p->>'fillupNo')),''),
    nullif(substring(p->>'receivingTime' from '^\d{1,2}:\d{2}'),''), nullif(upper(trim(p->>'transporter')),''),
    nullif(upper(trim(p->>'driver')),''), nullif(upper(trim(p->>'vehicleNo')),''), nullif(upper(trim(p->>'security')),''),
    nullif(upper(trim(p->>'groupLeader')),''), nullif(trim(p->>'remarks'),''), nullif(p->>'photoPath',''),
    p_request, p_uid, p_user_name, p_occurred,
    case when upper(coalesce(p->>'docKind','')) = 'TRANSFER_LT' and v_type = 'OUT' then 'TRANSFER_LT' else 'STD' end)
  returning id into v_id;

  for ln in select * from jsonb_array_elements(coalesce(p->'lines','[]'::jsonb)) loop
    v_qty := coalesce(nullif(ln->>'qty','')::numeric, 0);
    continue when coalesce(ln->>'materialId','') = '' or v_qty <= 0;
    select * into v_mat from public.materials where id = (ln->>'materialId')::uuid;
    if not found then raise exception 'MATERIAL_INVALID: Material tidak ditemukan: %', ln->>'materialId'; end if;
    -- seperti OGDC: beberapa No Lambung (dipisah koma/;/baris baru) membagi qty rata
    v_parts := array(select trim(x) from regexp_split_to_table(coalesce(ln->>'noLambung',''), '[,;\n]+') x where trim(x) <> '');
    if coalesce(array_length(v_parts, 1), 0) = 0 then v_parts := array['']; end if;
    v_each := round(v_qty / array_length(v_parts, 1), 3);
    foreach v_part in array v_parts loop
      v_line := v_line + 1; v_lines := v_lines + 1;
      insert into public.trx_details (trx_id, line_no, material_id, qty, satuan, no_lambung, sounding_awal, sounding_akhir, flowmeter_awal, flowmeter_akhir)
      values (v_id, v_line, v_mat.id, v_each, coalesce(nullif(ln->>'satuan',''), case v_mat.base_uom when 'L' then 'LITER' else v_mat.base_uom end), nullif(v_part,''),
        nullif(ln->>'soundingAwal','')::numeric, nullif(ln->>'soundingAkhir','')::numeric, nullif(ln->>'flowmeterAwal','')::numeric, nullif(ln->>'flowmeterAkhir','')::numeric)
      returning id into v_det;
      v_mv := app.apply_movement(v_loc, v_mat.id, v_each, v_dir, case when v_type = 'IN' then 'RECEIVING' else 'ISSUING' end,
        'TRX', v_id, v_no, v_det, v_type = 'OUT', null, null, p_occurred);
      select balance_after into v_after from public.stock_movements where id = v_mv;
      update public.trx_details set stock_before = v_after - v_dir * v_each, stock_after = v_after where id = v_det;
      perform app.refresh_stock_alert(v_mat.id, v_loc);
    end loop;
  end loop;
  if v_lines = 0 then raise exception 'ITEMS_REQUIRED: Tidak ada baris valid. Pastikan material dipilih dan qty lebih dari 0.'; end if;
  return jsonb_build_object('id', v_id, 'trx_no', v_no, 'saved', v_lines, 'duplicate', false);
end $$;

-- Tanggal & shift efektif tiap pergerakan stok WH05: transaksi IN/OUT memakai tanggal & shift yang diinput
-- (termasuk pembatalannya), pergerakan lain (saldo awal, koreksi master) memakai waktu posting.
create or replace function app.shift_no(p_label text) returns int language sql immutable as $$
  select case upper(trim(coalesce(p_label,''))) when 'SHIFT 1' then 1 when 'SHIFT 2' then 2 else null end
$$;

-- Rekap stok per material per hari & shift. Baris dengan eff_date null = saldo sebelum p_from.
-- security invoker: RLS materials (scope vendor) & stock_movements tetap berlaku.
create or replace function public.stock_recap(p_from date, p_to date)
returns table (material_id uuid, eff_date date, eff_shift int, qty_in numeric, qty_out numeric, net numeric)
language sql stable security invoker set search_path = public as $$
  with mv as (
    select m.material_id, m.movement_type, m.qty, m.signed_qty,
      coalesce(h.trx_date, m.operational_date) as d,
      coalesce(app.shift_no(h.shift), m.shift_no)::int as s
    from public.stock_movements m
    join public.materials mt on mt.id = m.material_id
    left join public.trx_headers h on m.ref_type = 'TRX' and h.id = m.ref_id
    where m.location_id = app.wh05_location()
  )
  select material_id, null::date, null::int, 0::numeric, 0::numeric, sum(signed_qty)
    from mv where d < p_from group by material_id
  union all
  select material_id, d, s,
    sum(case when movement_type in ('RECEIVING','OPENING','ADJUSTMENT_IN','TRANSFER_IN') then qty when movement_type = 'REVERSAL_OUT' then -qty else 0 end),
    sum(case when movement_type in ('ISSUING','ADJUSTMENT_OUT','TRANSFER_OUT') then qty when movement_type = 'REVERSAL_IN' then -qty else 0 end),
    sum(signed_qty)
    from mv where d between p_from and p_to group by material_id, d, s
$$;
grant execute on function public.stock_recap(date, date) to authenticated;
revoke execute on function public.stock_recap(date, date) from anon, public;
