/* =============================================================================
   Rumah Jok Pontianak — Pemeriksaan keamanan

   Berkas ini TERPISAH dari schema.sql dan hanya untuk memeriksa.
   Tidak mengubah apa pun. Aman dijalankan kapan saja.

   CARA PAKAI
   Salin SATU kueri (dari PEMERIKSAAN 1, 2, atau 3) ke SQL Editor, tekan Run,
   lalu baca hasilnya. Jangan jalankan ketiganya sekaligus.

   HASIL YANG DIHARAPKAN

   PEMERIKSAAN 1 -> tabel hasil KOSONG
                    artinya anon tidak punya hak apa pun atas tabel

   PEMERIKSAAN 2 -> semua baris berbunyi "OK: anon ditolak"
                    artinya percobaan membaca sebagai anon memang gagal

   PEMERIKSAAN 3 -> 5 baris, tiap tabel tepat 1 kebijakan berakhiran _own
                    artinya tidak ada kebijakan sisa yang membuka akses anon
   ============================================================================= */


/* =============================================================================
   PEMERIKSAAN 1 — Hak akses peran anon
   Hasil BENAR: kosong, tidak ada baris sama sekali.
   ============================================================================= */

select table_name, privilege_type
  from information_schema.role_table_grants
 where grantee = 'anon'
   and table_schema = 'public'
   and table_name in ('customers', 'invoices', 'invoice_items', 'payments', 'collections')
 order by table_name, privilege_type;


/* =============================================================================
   PEMERIKSAAN 2 — Benar-benar mencoba membaca sebagai anon
   Hasil BENAR: setiap baris berbunyi "OK: anon ditolak".
   Bila ada yang berbunyi "BAHAYA", jangan masukkan data pelanggan dulu.

   Kueri ini hanya membaca, tidak mengubah apa pun. Peran anon dipasang
   sementara dan otomatis kembali setelah kueri selesai.
   ============================================================================= */

do $periksa$
declare
  v_hasil jsonb;
  v_tabel text;
begin
  set local role anon;

  foreach v_tabel in array array['customers', 'invoices', 'invoice_items', 'payments', 'collections'] loop
    begin
      execute format('select coalesce(jsonb_agg(t), ''[]''::jsonb) from public.%I t', v_tabel) into v_hasil;

      if jsonb_array_length(v_hasil) > 0 then
        raise notice 'BAHAYA: anon BISA membaca tabel % (% baris terlihat)', v_tabel, jsonb_array_length(v_hasil);
      else
        raise notice 'PERIKSA: anon dapat menjalankan select pada % tetapi hasilnya kosong', v_tabel;
      end if;

    exception
      when insufficient_privilege then
        raise notice 'OK: anon ditolak pada tabel %', v_tabel;
    end;
  end loop;

  raise notice '--- pemeriksaan 2 selesai. Yang benar: semua baris berbunyi "OK: anon ditolak" ---';
end
$periksa$;


/* =============================================================================
   PEMERIKSAAN 3 — Daftar kebijakan yang aktif
   Hasil BENAR: 5 baris, dan setiap baris berisi tepat satu nama:
     customers_own, invoices_own, invoice_items_own, payments_own, collections_own
   Bila ada nama lain, kebijakan itu perlu diperiksa karena bisa membuka
   akses untuk anon.
   ============================================================================= */

select tablename,
       array_agg(policyname order by policyname) as daftar_kebijakan,
       count(*)                                 as jumlah
  from pg_policies
 where schemaname = 'public'
   and tablename in ('customers', 'invoices', 'invoice_items', 'payments', 'collections')
 group by tablename
 order by tablename;
