/* Uji fungsi hitung ulang tanpa perlu login.

   Membuat pelanggan + invoice percobaan milik uid acak, mencoba tiga skenario
   pembayaran, memeriksa hasilnya, lalu menghapus semuanya. Seluruh pekerjaan
   dibatalkan di akhir (rollback), jadi database Anda tetap bersih.

   CARA PAKAI
   1. Tempel SELURUH berkas ini ke SQL Editor Supabase
   2. Tekan Run
   3. Baca tab "Notices" / "Messages"
*/
do $uji$
declare
  v_tamu    uuid := gen_random_uuid();
  v_cust    text := 'uji-pelanggan-1';
  v_inv     text := 'uji-invoice-1';
  v_paid    numeric;
  v_status  text;
begin
  -- Siapkan data percobaan sebagai pemilik palsu
  insert into public.customers (id, owner_id, name, phone, address)
  values (v_cust, v_tamu, 'Pelanggan Uji', '620000', '-');

  insert into public.invoices (id, owner_id, customer_id, number, date, object_type, object_name, total, paid, status)
  values (v_inv, v_tamu, v_cust, 'UJI-001', current_date, 'Sofa', 'Uji', 1000000, 0, 'ISSUED');

  -- SKENARIO 1: pembayaran sebagian
  insert into public.payments (id, owner_id, invoice_id, amount, method, date)
  values ('uji-bayar-1', v_tamu, v_inv, 400000, 'CASH', current_date);

  select paid, status into v_paid, v_status from public.invoices where id = v_inv;
  if v_paid = 400000 and v_status = 'PARTIAL' then
    raise notice 'SKENARIO 1 LULUS: bayar 400rb dari 1jt -> paid=% status=%', v_paid, v_status;
  else
    raise notice 'SKENARIO 1 GAGAL: diharapkan paid=400000 status=PARTIAL, ternyata paid=% status=%', v_paid, v_status;
  end if;

  -- SKENARIO 2: pelunasan
  insert into public.payments (id, owner_id, invoice_id, amount, method, date)
  values ('uji-bayar-2', v_tamu, v_inv, 600000, 'TRANSFER', current_date);

  select paid, status into v_paid, v_status from public.invoices where id = v_inv;
  if v_paid = 1000000 and v_status = 'PAID' then
    raise notice 'SKENARIO 2 LULUS: ditambah 600rb -> paid=% status=% (LUNAS)', v_paid, v_status;
  else
    raise notice 'SKENARIO 2 GAGAL: diharapkan paid=1000000 status=PAID, ternyata paid=% status=%', v_paid, v_status;
  end if;

  -- SKENARIO 3: pembayaran dihapus, harus kembali sebagian
  delete from public.payments where id = 'uji-bayar-2';

  select paid, status into v_paid, v_status from public.invoices where id = v_inv;
  if v_paid = 400000 and v_status = 'PARTIAL' then
    raise notice 'SKENARIO 3 LULUS: pembayaran dihapus -> paid=% status=%', v_paid, v_status;
  else
    raise notice 'SKENARIO 3 GAGAL: diharapkan paid=400000 status=PARTIAL, ternyata paid=% status=%', v_paid, v_status;
  end if;

  -- SKENARIO 4: DRAFT tidak boleh berubah otomatis
  update public.invoices set status = 'DRAFT' where id = v_inv;
  insert into public.payments (id, owner_id, invoice_id, amount, method, date)
  values ('uji-bayar-3', v_tamu, v_inv, 600000, 'CASH', current_date);

  select paid, status into v_paid, v_status from public.invoices where id = v_inv;
  if v_paid = 1000000 and v_status = 'DRAFT' then
    raise notice 'SKENARIO 4 LULUS: status DRAFT dipertahankan -> paid=% status=%', v_paid, v_status;
  else
    raise notice 'SKENARIO 4 GAGAL: diharapkan paid=1000000 status=DRAFT, ternyata paid=% status=%', v_paid, v_status;
  end if;

  raise notice '--- semua skenario selesai, data percobaan dibatalkan ---';
  raise exception 'selesai-mundur';
exception
  when others then
    if sqlerrm <> 'selesai-mundur' then
      raise notice 'GALAT TAK TERDUGA: %', sqlerrm;
    end if;
end
$uji$;
