-- Jalankan migrasi ini di Supabase SQL Editor setelah booking-access.sql,
-- tenant-scheduling.sql, platform-contact.sql, dashboard-realtime.sql,
-- dan security-hardening.sql.
-- Isi migrasi ini aman dijalankan berulang kali (idempotent).

begin;

-- 1. Pastikan index unik pada booking.kode ada (lewati bila belum ada index unik).
do $migration$
begin
  if not exists (
    select 1
    from pg_indexes
    where schemaname = 'public'
      and tablename = 'booking'
      and indexdef ~* 'create unique index'
      and indexdef ~* '\(\s*kode\s*\)'
  ) then
    if not exists (
      select 1 from public.booking group by kode having count(*) > 1
    ) then
      create unique index booking_kode_unique_idx on public.booking (kode);
    end if;
  end if;
end;
$migration$;

-- 2. Pastikan hak akses kolom mitra untuk anon tetap aman (tanpa telepon/email/auth_user_id).
revoke select on table public.mitra from public, anon;
revoke select (
  id,
  slug,
  nama,
  kategori,
  alamat,
  telepon,
  email,
  auth_user_id,
  jam_mulai,
  jam_selesai,
  is_active
) on table public.mitra from public, anon;

grant select (
  id,
  slug,
  nama,
  kategori,
  alamat,
  jam_mulai,
  jam_selesai,
  is_active
) on table public.mitra to anon;

-- 3. Izinkan pengguna yang sudah masuk (authenticated) tetap bisa melihat
--    daftar layanan dan jam operasional tempat aktif di halaman publik,
--    tanpa membuka isolasi tabel mitra antar-pemilik usaha.
create or replace function public.is_mitra_active(p_mitra_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1 from public.mitra m
    where m.id = p_mitra_id and m.is_active
  );
$function$;

revoke all on function public.is_mitra_active(uuid) from public;
grant execute on function public.is_mitra_active(uuid) to anon, authenticated;

drop policy if exists "authenticated can read active services" on public.layanan;
create policy "authenticated can read active services"
on public.layanan for select to authenticated
using (public.is_mitra_active(mitra_id));

drop policy if exists "authenticated can read active weekly hours" on public.jadwal_mingguan;
create policy "authenticated can read active weekly hours"
on public.jadwal_mingguan for select to authenticated
using (public.is_mitra_active(mitra_id));

-- 4. RPC publik baca-saja untuk daftar mitra aktif (tanpa mengekspos telepon/email).
create or replace function public.list_mitra_publik()
returns table (
  id uuid,
  slug text,
  nama text,
  kategori text,
  alamat text,
  jam_mulai time,
  jam_selesai time
)
language sql
stable
security definer
set search_path = ''
as $function$
  select m.id, m.slug, m.nama, m.kategori, m.alamat, m.jam_mulai, m.jam_selesai
  from public.mitra m
  where m.is_active
  order by m.nama;
$function$;

revoke all on function public.list_mitra_publik() from public, anon, authenticated;
grant execute on function public.list_mitra_publik() to anon, authenticated;

-- 5. Perbarui create_booking: gunakan awalan kode BY- (BookingYukk!) dan cek anti-bentrok kode.
drop function if exists public.create_booking(uuid, uuid, date, time, text, text, integer);
create function public.create_booking(
  p_mitra_id uuid,
  p_layanan_id uuid,
  p_tanggal date,
  p_jam_mulai time,
  p_nama text,
  p_telepon text,
  p_jumlah_orang integer default 1
)
returns table (
  booking_id uuid, kode text, tanggal date, jam_mulai time,
  jam_selesai time, status text, jumlah_orang integer
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_jadwal public.jadwal_mingguan%rowtype;
  v_durasi_satu integer;
  v_durasi_total integer;
  v_selesai time;
  v_booking_id uuid;
  v_kode text;
  v_now timestamp;
begin
  if p_jumlah_orang not between 1 and 12 then
    raise exception 'Jumlah orang harus antara 1 sampai 12.';
  end if;
  if p_nama is null or length(trim(p_nama)) not between 2 and 80 then
    raise exception 'Nama pemesan harus 2 sampai 80 huruf.';
  end if;
  if p_telepon is null or length(regexp_replace(p_telepon, '[^0-9]', '', 'g')) not between 10 and 15 then
    raise exception 'Nomor WhatsApp tidak valid.';
  end if;
  v_now := now() at time zone 'Asia/Jakarta';
  if p_tanggal < v_now::date then
    raise exception 'Tanggal booking sudah lewat.';
  end if;

  perform 1 from public.mitra m where m.id = p_mitra_id and m.is_active for update;
  if not found then
    raise exception 'Usaha tidak ditemukan atau sedang tidak aktif.';
  end if;

  select j.* into v_jadwal
  from public.jadwal_mingguan j
  where j.mitra_id = p_mitra_id
    and j.hari = extract(dow from p_tanggal)::smallint
    and j.buka;
  if not found then
    raise exception 'Tempat tutup pada tanggal tersebut.';
  end if;

  select l.durasi into v_durasi_satu
  from public.layanan l
  where l.id = p_layanan_id and l.mitra_id = p_mitra_id;
  if not found then
    raise exception 'Layanan tidak ditemukan.';
  end if;

  v_durasi_total := v_durasi_satu * p_jumlah_orang;
  v_selesai := p_jam_mulai + make_interval(mins => v_durasi_total);

  if p_jam_mulai < v_jadwal.jam_mulai or v_selesai > v_jadwal.jam_selesai
    or mod(extract(epoch from (p_jam_mulai - v_jadwal.jam_mulai))::integer, 1800) <> 0 then
    raise exception 'Waktu yang dipilih berada di luar jam buka yang tersedia.';
  end if;
  if p_tanggal = v_now::date and p_jam_mulai <= v_now::time then
    raise exception 'Jam yang dipilih sudah lewat.';
  end if;
  if v_jadwal.istirahat_mulai is not null
    and p_jam_mulai < v_jadwal.istirahat_selesai
    and v_selesai > v_jadwal.istirahat_mulai then
    raise exception 'Jadwal yang dipilih bertabrakan dengan jam istirahat.';
  end if;
  if exists (
    select 1 from public.booking b
    where b.mitra_id = p_mitra_id and b.tanggal = p_tanggal
      and b.status <> 'dibatalkan'
      and b.jam_mulai < v_selesai and b.jam_selesai > p_jam_mulai
  ) then
    raise exception 'Jam ini baru saja dipesan orang lain. Silakan pilih jam lain.';
  end if;
  if exists (
    select 1 from public.penutupan_jadwal j
    where j.mitra_id = p_mitra_id and j.tanggal = p_tanggal
      and j.jam_mulai < v_selesai and j.jam_selesai > p_jam_mulai
  ) then
    raise exception 'Jam ini sedang ditutup oleh pemilik tempat. Silakan pilih jam lain.';
  end if;

  v_booking_id := gen_random_uuid();
  loop
    v_kode := 'BY-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    exit when not exists (select 1 from public.booking b where b.kode = v_kode);
  end loop;

  return query
  insert into public.booking as b (
    id, mitra_id, layanan_id, kode, nama, telepon, tanggal,
    jam_mulai, jam_selesai, status, jumlah_orang, durasi_menit
  )
  values (
    v_booking_id, p_mitra_id, p_layanan_id, v_kode, trim(p_nama), trim(p_telepon),
    p_tanggal, p_jam_mulai, v_selesai, 'menunggu', p_jumlah_orang, v_durasi_total
  )
  returning b.id, b.kode, b.tanggal, b.jam_mulai, b.jam_selesai, b.status, b.jumlah_orang;
end;
$function$;

revoke all on function public.create_booking(uuid, uuid, date, time, text, text, integer) from public, anon, authenticated;
grant execute on function public.create_booking(uuid, uuid, date, time, text, text, integer) to anon, authenticated;

-- 6. Sinkronkan mitra.jam_mulai & jam_selesai saat mitra memperbarui jadwal mingguan.
create or replace function public.save_jadwal_mingguan(p_mitra_id uuid, p_jadwal jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_open time;
  v_close time;
begin
  perform 1
  from public.mitra m
  where m.id = p_mitra_id and m.auth_user_id = (select auth.uid())
  for update;
  if not found then
    raise exception 'Mitra tidak ditemukan atau akses ditolak.';
  end if;
  if jsonb_typeof(p_jadwal) <> 'array' or jsonb_array_length(p_jadwal) <> 7 then
    raise exception 'Jadwal harus berisi tepat tujuh hari.';
  end if;
  if (select count(distinct (j->>'hari')::smallint) from jsonb_array_elements(p_jadwal) j) <> 7 then
    raise exception 'Setiap hari dalam seminggu harus dicantumkan tepat satu kali.';
  end if;
  if not exists (
    select 1 from jsonb_array_elements(p_jadwal) j
    where (j->>'buka')::boolean
  ) then
    raise exception 'Usaha harus buka minimal satu hari.';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_jadwal) j
    left join public.booking b
      on b.mitra_id = p_mitra_id
      and b.status <> 'dibatalkan'
      and extract(dow from b.tanggal)::smallint = (j->>'hari')::smallint
      and (
        not (j->>'buka')::boolean
        or b.jam_mulai < (j->>'jam_mulai')::time
        or b.jam_selesai > (j->>'jam_selesai')::time
        or (
          nullif(j->>'istirahat_mulai', '') is not null
          and b.jam_mulai < (j->>'istirahat_selesai')::time
          and b.jam_selesai > (j->>'istirahat_mulai')::time
        )
      )
    where b.id is not null and b.tanggal >= (now() at time zone 'Asia/Jakarta')::date
  ) then
    raise exception 'Perubahan jadwal bertabrakan dengan booking mendatang. Pindahkan atau batalkan booking terlebih dahulu.';
  end if;

  insert into public.jadwal_mingguan (
    mitra_id, hari, buka, jam_mulai, jam_selesai, istirahat_mulai, istirahat_selesai
  )
  select
    p_mitra_id, (j->>'hari')::smallint, (j->>'buka')::boolean,
    case when (j->>'buka')::boolean then (j->>'jam_mulai')::time else null end,
    case when (j->>'buka')::boolean then (j->>'jam_selesai')::time else null end,
    nullif(j->>'istirahat_mulai', '')::time,
    nullif(j->>'istirahat_selesai', '')::time
  from jsonb_array_elements(p_jadwal) j
  on conflict (mitra_id, hari) do update set
    buka = excluded.buka,
    jam_mulai = excluded.jam_mulai,
    jam_selesai = excluded.jam_selesai,
    istirahat_mulai = excluded.istirahat_mulai,
    istirahat_selesai = excluded.istirahat_selesai;

  select min(jm.jam_mulai), max(jm.jam_selesai)
  into v_open, v_close
  from public.jadwal_mingguan jm
  where jm.mitra_id = p_mitra_id and jm.buka;

  if v_open is not null and v_close is not null then
    update public.mitra
    set jam_mulai = v_open,
        jam_selesai = v_close
    where id = p_mitra_id;
  end if;
end;
$function$;

revoke all on function public.save_jadwal_mingguan(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.save_jadwal_mingguan(uuid, jsonb) to authenticated;

-- 7. Izinkan tutup_jam menutup slot terakhir meskipun jam_selesai usaha bukan kelipatan 30 menit.
create or replace function public.tutup_jam(
  p_mitra_id uuid, p_tanggal date, p_jam_mulai time, p_jam_selesai time
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_jadwal public.jadwal_mingguan%rowtype;
begin
  perform 1
  from public.mitra m
  where m.id = p_mitra_id and m.auth_user_id = (select auth.uid()) and m.is_active
  for update;
  if not found then
    raise exception 'Mitra tidak ditemukan atau akses ditolak.';
  end if;
  select j.* into v_jadwal from public.jadwal_mingguan j
  where j.mitra_id = p_mitra_id and j.hari = extract(dow from p_tanggal)::smallint and j.buka;
  if not found or p_jam_selesai <= p_jam_mulai
    or p_jam_mulai < v_jadwal.jam_mulai or p_jam_selesai > v_jadwal.jam_selesai
    or mod(extract(epoch from (p_jam_mulai - v_jadwal.jam_mulai))::integer, 1800) <> 0
    or (
      p_jam_selesai <> v_jadwal.jam_selesai
      and mod(extract(epoch from (p_jam_selesai - v_jadwal.jam_mulai))::integer, 1800) <> 0
    ) then
    raise exception 'Rentang penutupan harus mengikuti slot 30 menit pada jam buka.';
  end if;
  if exists (
    select 1 from public.booking b
    where b.mitra_id = p_mitra_id and b.tanggal = p_tanggal
      and b.status <> 'dibatalkan'
      and b.jam_mulai < p_jam_selesai and b.jam_selesai > p_jam_mulai
  ) then
    raise exception 'Rentang waktu memiliki pesanan aktif dan tidak dapat ditutup.';
  end if;
  insert into public.penutupan_jadwal (mitra_id, tanggal, jam_mulai, jam_selesai)
  values (p_mitra_id, p_tanggal, p_jam_mulai, p_jam_selesai);
end;
$function$;

revoke all on function public.tutup_jam(uuid, date, time, time) from public, anon, authenticated;
grant execute on function public.tutup_jam(uuid, date, time, time) to authenticated;

commit;
