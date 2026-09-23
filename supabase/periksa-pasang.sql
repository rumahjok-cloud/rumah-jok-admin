/* =============================================================================
   Rumah Jok Pontianak — Pemeriksa pemasangan skema

   Menjawab satu pertanyaan: apakah keenam bagian supabase/schema.sql
   benar-benar sudah terpasang di database?

   CARA PAKAI
   1. Tempel SELURUH berkas ini ke SQL Editor Supabase
   2. Tekan Run
   3. Hasilnya muncul sebagai tabel

   HASIL YANG DIHARAPKAN: semua baris berbunyi "ADA", dan baris RINGKASAN
   berbunyi "0 bagian belum terpasang".
   Kalau ada yang "BELUM", jalankan ulang supabase/schema.sql.
   ============================================================================= */

with bagian as (
  select 'Bagian 1 — Tabel: customers'    as bagian, to_regclass('public.customers') is not null       as siap
  union all select 'Bagian 1 — Tabel: invoices',      to_regclass('public.invoices') is not null
  union all select 'Bagian 1 — Tabel: invoice_items', to_regclass('public.invoice_items') is not null
  union all select 'Bagian 1 — Tabel: payments',      to_regclass('public.payments') is not null
  union all select 'Bagian 1 — Tabel: collections',   to_regclass('public.collections') is not null

  union all select 'Bagian 2 — Pemicu updated_at',
    exists (
      select 1 from pg_trigger t
        join pg_class c on c.oid = t.tgrelid
       where c.relname = 'invoices'
         and t.tgname = 'invoices_touch'
         and not t.tgisinternal
    )

  union all select 'Bagian 3 — Kebijakan RLS lengkap (5 buah)',
    (
      select count(*) from pg_policies
       where schemaname = 'public'
         and tablename in ('customers', 'invoices', 'invoice_items', 'payments', 'collections')
         and policyname in (
               'customers_own', 'invoices_own', 'invoice_items_own', 'payments_own', 'collections_own'
             )
    ) = 5

  union all select 'Bagian 4 — Fungsi hitung ulang',
    exists (
      select 1 from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and p.proname = 'recalc_invoice_from_payments'
    )

  union all select 'Bagian 4 — Pemicu payments_recalc  <-- PENENTU STATUS LUNAS',
    exists (
      select 1 from pg_trigger t
        join pg_class c on c.oid = t.tgrelid
       where c.relname = 'payments'
         and t.tgname = 'payments_recalc'
         and not t.tgisinternal
    )

  union all select 'Bagian 5 — Fungsi invoice publik',
    exists (
      select 1 from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and p.proname = 'get_public_invoice'
    )
),
laporan as (
  select bagian,
         case when siap then 'ADA' else 'BELUM' end as status,
         case when siap then 'ok' else 'jalankan ulang supabase/schema.sql' end as tindakan,
         1 as urut
    from bagian

  union all

  select '--- RINGKASAN ---',
         (select count(*)::text from bagian where not siap) || ' bagian belum terpasang',
         case when (select count(*) from bagian where not siap) = 0
              then 'semua siap dipakai'
              else 'skema belum lengkap' end,
         9
)
select bagian, status, tindakan
  from laporan
 order by urut, bagian;
