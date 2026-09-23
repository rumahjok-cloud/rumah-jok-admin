/* Periksa apakah perbaikan status lunas benar-benar sudah aktif.

   CARA PAKAI
   1. Tempel SELURUH berkas ini ke SQL Editor Supabase
   2. Tekan Run
   3. Hasilnya muncul sebagai tabel di bawah kueri

   Semua baris harus berbunyi "ADA" atau "AKTIF".
   Kalau ada yang "BELUM", jalankan ulang supabase/schema.sql.
*/

with bagian as (
  select 'Tabel: customers'                 as bagian, to_regclass('public.customers') is not null                 as siap
  union all select 'Tabel: invoices',               to_regclass('public.invoices') is not null
  union all select 'Tabel: invoice_items',          to_regclass('public.invoice_items') is not null
  union all select 'Tabel: payments',               to_regclass('public.payments') is not null
  union all select 'Tabel: collections',            to_regclass('public.collections') is not null

  union all select 'Fungsi: hitung ulang pembayaran',
    exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'recalc_invoice_from_payments')

  union all select 'Fungsi: pemicu pembayaran',
    exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'trg_payments_recalc')

  union all select 'Pemicu: payments_recalc', 
    exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid
             where c.relname = 'payments' and t.tgname = 'payments_recalc' and not t.tgisinternal)

  union all select 'Fungsi: invoice publik',
    exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'get_public_invoice')

  union all select 'Kebijakan RLS: 5 kebijakan _own',
    (select count(*) from pg_policies
      where schemaname = 'public'
        and tablename in ('customers','invoices','invoice_items','payments','collections')) = 5
)
select bagian,
       case when siap then 'ADA' else 'BELUM' end as status,
       case when siap then 'ok' else 'jalankan ulang supabase/schema.sql' end as tindakan
  from bagian
 order by siap, bagian;
