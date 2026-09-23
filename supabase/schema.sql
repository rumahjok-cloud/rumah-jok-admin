-- =============================================================================
--  Rumah Jok Pontianak — Panel Admin
--  Skema database Supabase + Row Level Security + invoice publik
--
--  CARA PAKAI
--  1. Buka proyek Supabase Anda
--  2. Menu "SQL Editor" -> "New query"
--  3. Tempel SELURUH berkas ini, lalu tekan "Run"
--
--  Aman dijalankan berulang (idempoten).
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

-- -----------------------------------------------------------------------------
-- 1. TABEL
-- -----------------------------------------------------------------------------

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

-- -----------------------------------------------------------------------------
-- 2. updated_at
-- -----------------------------------------------------------------------------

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

-- -----------------------------------------------------------------------------
-- 3. ROW LEVEL SECURITY
-- -----------------------------------------------------------------------------

alter table public.customers     enable row level security;
alter table public.invoices      enable row level security;
alter table public.invoice_items enable row level security;
alter table public.payments      enable row level security;
alter table public.collections   enable row level security;

-- Bersihkan kebijakan lama supaya skrip ini bisa dijalankan berulang
drop policy if exists customers_own     on public.customers;
drop policy if exists invoices_own      on public.invoices;
drop policy if exists invoice_items_own on public.invoice_items;
drop policy if exists payments_own      on public.payments;
drop policy if exists collections_own   on public.collections;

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

-- Jangan izinkan pembacaan lewat anon key
revoke all on public.customers, public.invoices, public.invoice_items, public.payments, public.collections
  from anon;

-- -----------------------------------------------------------------------------
-- 4. INVOICE PUBLIK
--    security definer => boleh membaca tabel, tetapi hanya mengembalikan satu
--    baris sesuai token dan hanya kolom yang aman untuk pelanggan.
--    Nomor telepon dan alamat pelanggan tidak pernah ikut dikirim.
-- -----------------------------------------------------------------------------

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

-- -----------------------------------------------------------------------------
-- 5. Data contoh TIDAK diisi. Panel dimulai kosong.
--    Isi pelanggan dan invoice lewat aplikasi.
-- -----------------------------------------------------------------------------

-- Selesai.
