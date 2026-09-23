-- =============================================================================
--  Rumah Jok Pontianak — Panel Admin
--  Skema database Supabase + Row Level Security + invoice publik
--
--  ============================ URUTAN PEMASANGAN ============================
--  Jalankan SELURUH berkas ini SEKALI, dari atas sampai bawah.
--  Berkas ini berisi 6 bagian yang saling bergantung, jadi urutannya penting:
--
--     Bagian 1 dari 6 — TABEL              membuat 5 tabel
--     Bagian 2 dari 6 — updated_at         pemicu stempel waktu
--     Bagian 3 dari 6 — KEAMANAN           RLS + cabut akses anon
--     Bagian 4 dari 6 — PERHITUNGAN        paid & status dihitung database
--     Bagian 5 dari 6 — INVOICE PUBLIK     fungsi untuk tautan pelanggan
--     Bagian 6 dari 6 — RAPIKAN DATA       selaraskan data yang sudah ada
--
--  Cara pakai:
--    1. Buka proyek Supabase -> SQL Editor -> New query
--    2. Salin SELURUH isi berkas ini
--    3. Tekan Run. Hasil normal: "Success. No rows returned"
--    4. Periksa hasilnya dengan supabase/periksa-pasang.sql
--
--  Aman dijalankan berulang (idempoten). Menjalankan ulang tidak menghapus data.
--
--  Kalau ada satu bagian yang gagal, seluruh perintah dibatalkan oleh Supabase
--  (dijalankan sebagai satu transaksi), sehingga tidak akan tertinggal separuh.
--  ==========================================================================
--
--  RANCANGAN KEAMANAN
--  - Tabel hanya bisa dibaca/ditulis oleh pemiliknya yang sudah login
--    (auth.uid() = owner_id).
--  - Peran "anon" (tanpa login) TIDAK diberi akses ke tabel mana pun.
--    Ini disengaja: anon key bersifat publik, jadi membuka tabel untuk anon
--    berarti membuka seluruh data pelanggan sekaligus.
--  - Pelanggan membuka invoice lewat fungsi get_public_invoice(token) yang
--    hanya mengembalikan SATU invoice sesuai token, dengan kolom terbatas
--    (tanpa nomor telepon / alamat pelanggan).
--
--  CATATAN ID
--  Id memakai text (UUID yang dibuat aplikasi). Alasannya: baris baru langsung
--  punya identitas tetap, sehingga aplikasi tidak perlu memetakan id sementara
--  ke id dari server.
-- =============================================================================

create extension if not exists pgcrypto;

-- =============================================================================
--  BAGIAN 1 DARI 6 — TABEL
-- =============================================================================

create table if not exists public.customers (
  id          text primary key,
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null,
  phone       text not null,
  address     text default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.invoices (
  id            text primary key,
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  customer_id   text not null references public.customers (id) on delete cascade,
  number        text not null,
  date          date not null default current_date,
  object_type   text not null default '',
  object_name   text not null default '',
  description   text default '',
  discount      numeric(14, 2) not null default 0,
  total         numeric(14, 2) not null default 0,
  paid          numeric(14, 2) not null default 0,
  status        text not null default 'DRAFT'
                check (status in ('DRAFT', 'ISSUED', 'PARTIAL', 'PAID', 'CANCELLED')),
  notes         text default '',
  public_token  uuid not null unique default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (owner_id, number)
);

create table if not exists public.invoice_items (
  id          text primary key,
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  invoice_id  text not null references public.invoices (id) on delete cascade,
  description text not null default '',
  qty         numeric(12, 2) not null default 1,
  price       numeric(14, 2) not null default 0,
  position    int not null default 0
);

-- Catatan: nilai "method" pada collections memakai WHATSAPP | TELEPON | LANGSUNG | SMS
create table if not exists public.payments (
  id          text primary key,
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  invoice_id  text not null references public.invoices (id) on delete cascade,
  amount      numeric(14, 2) not null check (amount > 0),
  method      text not null default 'CASH',
  date        date not null default current_date,
  notes       text default '',
  position    int not null default 0,
  created_at  timestamptz not null default now()
);

create table if not exists public.collections (
  id           text primary key,
  owner_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  invoice_id   text not null references public.invoices (id) on delete cascade,
  date         date not null default current_date,
  method       text not null default 'WHATSAPP',
  result       text not null default 'MENUNGGU',
  note         text default '',
  promise_date date,
  position     int not null default 0,
  created_at   timestamptz not null default now()
);

create index if not exists customers_owner_idx       on public.customers (owner_id);
create index if not exists invoices_owner_idx        on public.invoices (owner_id);
create index if not exists invoices_customer_idx     on public.invoices (customer_id);
create index if not exists invoice_items_invoice_idx on public.invoice_items (invoice_id);
create index if not exists payments_invoice_idx      on public.payments (invoice_id);
create index if not exists collections_invoice_idx   on public.collections (invoice_id);
create index if not exists invoices_public_token_idx on public.invoices (public_token);

-- =============================================================================
--  BAGIAN 2 DARI 6 — STEMPEL WAKTU updated_at
-- =============================================================================

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists customers_touch on public.customers;
create trigger customers_touch before update on public.customers
  for each row execute function public.touch_updated_at();

drop trigger if exists invoices_touch on public.invoices;
create trigger invoices_touch before update on public.invoices
  for each row execute function public.touch_updated_at();

-- =============================================================================
--  BAGIAN 3 DARI 6 — KEAMANAN (Row Level Security)
-- =============================================================================

alter table public.customers     enable row level security;
alter table public.invoices      enable row level security;
alter table public.invoice_items enable row level security;
alter table public.payments      enable row level security;
alter table public.collections   enable row level security;

-- Hapus SEMUA kebijakan yang ada pada tabel ini, apa pun namanya.
--
-- Ini penting: selain kebijakan buatan skrip ini, Supabase kadang membuat
-- kebijakan bawaan bernama lain (mis. "Enable read access for all users")
-- ketika Anda menekan tombol di menu Policies. Kebijakan seperti itu membuka
-- akses untuk peran anon dan tidak akan terhapus bila kita hanya menghapus
-- nama tertentu. Blok di bawah membersihkan semuanya lebih dahulu.
do $bersih$
declare
  r record;
begin
  for r in
    select policyname, tablename
      from pg_policies
     where schemaname = 'public'
       and tablename in ('customers', 'invoices', 'invoice_items', 'payments', 'collections')
  loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
    raise notice 'kebijakan lama dihapus: %.%', r.tablename, r.policyname;
  end loop;
end
$bersih$;

-- Setiap pemilik hanya melihat & mengubah barisnya sendiri.
-- Peran anon tidak punya kebijakan apa pun => tidak bisa menyentuh tabel.
create policy customers_own on public.customers
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

create policy invoices_own on public.invoices
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

create policy invoice_items_own on public.invoice_items
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

create policy payments_own on public.payments
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

create policy collections_own on public.collections
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- Jangan izinkan pembacaan lewat anon key.
--
-- Supabase secara bawaan memberi hak ALL pada tabel baru di skema public
-- kepada peran anon dan authenticated. Baris di bawah mencabutnya kembali.
-- Jadi ada dua lapis pengaman: kebijakan RLS di atas (tidak ada kebijakan
-- untuk anon) DAN pencabutan hak di sini.
revoke all on public.customers, public.invoices, public.invoice_items, public.payments, public.collections
  from anon;

-- Catatan: tabel di sini memakai id text, jadi tidak ada sequence yang perlu
-- dicabut. Hak pada fungsi pemicu touch_updated_at sengaja TIDAK dicabut,
-- karena fungsi itu hanya menyetel updated_at dan tidak dapat dipakai untuk
-- membaca data; mencabutnya hanya menambah risiko pemicu gagal saat update.

-- =============================================================================
--  BAGIAN 4 DARI 6 — TOTAL DAN STATUS INVOICE DIHITUNG OLEH DATABASE
--
-- Ini penting. Tanpa bagian ini, pembayaran tetap tersimpan di tabel payments
-- tetapi kolom invoices.paid tidak pernah ikut naik, sehingga invoice yang
-- sudah dibayar penuh tetap terbaca "belum lunas".
--
-- Perhitungan diletakkan di database, bukan di aplikasi, supaya angkanya tidak
-- dapat meleset walaupun dibuka dari beberapa perangkat sekaligus. Aplikasi
-- tidak mengirim nilai paid pada setiap simpan, jadi tidak ada nilai lama yang
-- bisa menimpa hasil hitungan di sini.
--
-- security definer dipakai supaya perhitungan tetap berjalan walau pengguna
-- sedang dalam konteks lain; kepemilikan baris tetap dijaga oleh RLS.
-- -----------------------------------------------------------------------------

create or replace function public.recalc_invoice_from_payments(p_invoice_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total  numeric(14, 2);
  v_paid   numeric(14, 2);
  v_status text;
begin
  select coalesce(sum(p.amount), 0)
    into v_paid
    from public.payments p
   where p.invoice_id = p_invoice_id;

  select i.total,
         case
           -- Pilihan manual dihormati: DRAFT dan CANCELLED tidak diubah otomatis
           when i.status in ('DRAFT', 'CANCELLED') then i.status
           when v_paid >= i.total then 'PAID'
           when v_paid > 0 then 'PARTIAL'
           else 'ISSUED'
         end
    into v_total, v_status
    from public.invoices i
   where i.id = p_invoice_id;

  -- Invoice sudah tidak ada (mis. ikut terhapus); tidak ada yang perlu dikerjakan
  if v_total is null then
    return;
  end if;

  update public.invoices
     set paid   = v_paid,
         status = v_status
   where id = p_invoice_id;
end;
$$;

create or replace function public.trg_payments_recalc()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  /* Baris lama perlu ikut dihitung ulang saat pembayaran dipindahkan ke
     invoice lain. new dan old tidak boleh diakses langsung di dalam satu
     ekspresi array, karena pada INSERT hanya new yang terisi dan pada DELETE
     hanya old yang terisi — menyentuh record yang kosong akan memicu galat. */
  if TG_OP in ('INSERT', 'UPDATE') then
    perform public.recalc_invoice_from_payments(new.invoice_id);
  end if;

  if TG_OP in ('UPDATE', 'DELETE') then
    perform public.recalc_invoice_from_payments(old.invoice_id);
  end if;

  return null;
end;
$$;

drop trigger if exists payments_recalc on public.payments;
create trigger payments_recalc
  after insert or update or delete on public.payments
  for each row execute function public.trg_payments_recalc();

-- Fungsi di atas hanya dipakai oleh pemicu, tidak untuk dipanggil dari aplikasi.
-- Pemicu tetap berjalan tanpa hak EXECUTE, jadi cabut saja supaya tidak ada
-- yang bisa memanggilnya langsung lewat API.
revoke all on function public.recalc_invoice_from_payments(text) from public, anon, authenticated;
revoke all on function public.trg_payments_recalc() from public, anon, authenticated;

-- =============================================================================
--  BAGIAN 5 DARI 6 — INVOICE PUBLIK
-- =============================================================================
--  security definer => boleh membaca tabel, tetapi hanya mengembalikan satu
--  baris sesuai token dan hanya kolom yang aman untuk pelanggan.
--  Nomor telepon dan alamat pelanggan tidak pernah ikut dikirim.
-- =============================================================================

create or replace function public.get_public_invoice(p_token uuid)
returns jsonb
language sql
security definer
stable
set search_path = public
as $$
  select jsonb_build_object(
    'number',      i.number,
    'date',        i.date,
    'objectType',  i.object_type,
    'objectName',  i.object_name,
    'description', i.description,
    'discount',    i.discount,
    'total',       i.total,
    'paid',        i.paid,
    'status',      i.status,
    'notes',       i.notes,
    'customer',    (select c.name from public.customers c where c.id = i.customer_id),
    'items',       coalesce((
                     select jsonb_agg(jsonb_build_object(
                              'description', it.description,
                              'qty',         it.qty,
                              'price',       it.price
                            ) order by it.position, it.id)
                       from public.invoice_items it
                      where it.invoice_id = i.id
                   ), '[]'::jsonb)
  )
  from public.invoices i
  where i.public_token = p_token;
$$;

-- Hanya fungsi ini yang boleh dipanggil tanpa login
revoke all on function public.get_public_invoice(uuid) from public;
grant execute on function public.get_public_invoice(uuid) to anon, authenticated;

-- =============================================================================
--  BAGIAN 6 DARI 6 — RAPIKAN DATA YANG SUDAH ADA
-- =============================================================================
--  Menyelaraskan kolom paid dan status pada invoice yang sudah tersimpan,
--  supaya cocok dengan jumlah pembayaran yang benar-benar tercatat.
--  Berguna untuk membereskan invoice yang dibuat sebelum Bagian 4 terpasang.
--  Tidak mengubah data pelanggan, item, atau pembayaran.

update public.invoices i
   set paid   = coalesce(sub.total, 0),
       status = case
                  when i.status in ('DRAFT', 'CANCELLED') then i.status
                  when coalesce(sub.total, 0) >= i.total then 'PAID'
                  when coalesce(sub.total, 0) > 0 then 'PARTIAL'
                  else 'ISSUED'
                end
  from (
    select inv.id as invoice_id, sum(p.amount) as total
      from public.invoices inv
      left join public.payments p on p.invoice_id = inv.id
     group by inv.id
  ) sub
 where sub.invoice_id = i.id
   and (i.paid is distinct from coalesce(sub.total, 0)
        or (i.status not in ('DRAFT', 'CANCELLED')
            and i.status is distinct from case
              when coalesce(sub.total, 0) >= i.total then 'PAID'
              when coalesce(sub.total, 0) > 0 then 'PARTIAL'
              else 'ISSUED'
            end));


-- Selesai.