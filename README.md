# Rumah Jok Pontianak — Panel Admin V2

Aplikasi web statis (tanpa server, tanpa proses build) untuk mengelola pelanggan,
invoice, pembayaran, dan penagihan usaha restorasi sofa/kursi/upholstery.

## Struktur berkas

| Berkas | Isi |
| --- | --- |
| `index.html` | Markup saja. Tailwind dimuat dari CDN. |
| `styles.css` | Gaya kustom pelengkap Tailwind (menu, tabel ponsel, cetak). |
| `app.js` | Seluruh logika aplikasi. |
| `.prettierrc.json` | Aturan format (printWidth 120, tab 2, petik tunggal, LF). |

Urutan pemuatan penting: Tailwind CDN → `styles.css` → `app.js` (di akhir `<body>`).

## Menjalankan

Buka `index.html` langsung di peramban (mode `file://`), atau layani sebagai
berkas statis:

```powershell
npx --yes serve .
```

Login awal: **admin / admin123** (tombol "Isi otomatis" mengisi otomatis).

## Format kode

```powershell
npx --yes prettier@3.6.2 --write index.html styles.css app.js
```

Perhatian: jangan pernah menyalurkan hasil Prettier lewat pipe PowerShell
(`prettier x.html > out.html`). PowerShell menulis pipa sebagai UTF-16LE dan
merusak karakter non-ASCII. Selalu pakai `--write`.

## Status saat ini

**Mode demo, belum ada backend.** Semua data disimpan di `localStorage` pada
peramban, hanya di perangkat ini.

Kunci penyimpanan:

| Kunci | Media | Isi |
| --- | --- | --- |
| `rumahjok.admin.v2` | localStorage | pelanggan, invoice, penomoran berikutnya |
| `rumahjok.auth.v1` | localStorage | nama pengguna, salt, hash PBKDF2 |
| `rumahjok.session.keep` | localStorage | sesi bila "Ingat saya" dicentang |
| `rumahjok.session.write` | sessionStorage | sesi sementara |

## Catatan teknis

- Login hanya pengaman tampilan, bukan keamanan sungguhan. Kata sandi di-hash
  PBKDF2-SHA256 (120.000 iterasi) lewat `crypto.subtle`, dengan cadangan hash
  lemah bila `crypto.subtle` tidak tersedia.
- Namun siapa pun yang dapat membuka berkas ini tetap bisa membaca data, karena
  semuanya ada di sisi klien.
- Menu dropdown sengaja diletakkan di level `<body>` lalu diposisikan manual oleh
  `positionMenu()`; di layar ≤640px berubah menjadi panel bawah lewat `.menu-sheet`.
- Cetak/PDF hanya menampilkan `#page-invoice-detail` (lihat `@media print` di
  `styles.css`).
- Tabel berubah menjadi kartu di ponsel melalui kelas `.rt` dengan atribut `data-l`
  sebagai label baris.

## Diketahui belum beres

- **Link invoice publik belum ada.** `publicInvoiceUrl()` menghasilkan
  `/invoice/<nomor>`, tetapi rute tersebut belum dibuat. Penjagaan di `shareLink()`
  hanya mendeteksi `file://`, sehingga setelah di-hosting (HTTPS) tombol *Salin
  link invoice* akan menyalin tautan 404 tanpa peringatan, dan pesan WhatsApp ikut
  memuat tautan mati tersebut. Perbaiki sebelum mengirim invoice ke pelanggan.
- **Data belum tersinkron antar perangkat.** Setiap peramban punya `localStorage`
  sendiri. Setelah deploy, HP dan laptop tetap menampilkan data berbeda sampai
  Supabase aktif.
- **Login bukan pengaman sungguhan.** Kata sandi awal masih tertulis di `app.js`
  (baris 276, 311, 326). Siapa pun yang membuka perkakas pengembang dapat memanggil
  `renderAll()` tanpa melewati gerbang login.
- **Penomoran invoice dihitung di peramban.** Dua orang membuat invoice bersamaan
  dapat memperoleh nomor yang sama. Harus dipindahkan ke server saat Supabase aktif.
- **Nama pelanggan asli masih ada di data contoh** (`SEED_INVOICES`), jadi repo
  sebaiknya tetap privat sampai data contoh diganti nama fiktif.

## Rencana

Repo ini untuk saat ini bersifat privat. Urutan kerja yang disepakati:
Git → repo privat → deploy statis → baru Supabase (akses langsung dari peramban
memakai `anon key` + RLS).
