# Rumah Jok Pontianak

Situs usaha serta panel admin untuk mengelola pelanggan, invoice, pembayaran,
dan penagihan usaha restorasi jok/sofa/upholstery. Berjalan tanpa proses build,
dengan Supabase sebagai database dan autentikasi.

## Susunan halaman

| Alamat          | Berkas         | Untuk siapa                       |
| --------------- | -------------- | --------------------------------- |
| `/`             | `index.html`   | Landing page — calon pelanggan    |
| `/admin.html`   | `admin.html`   | Panel admin — pemilik usaha       |
| `/invoice.html` | `invoice.html` | Invoice — pelanggan, lewat tautan |

Landing page berada di `index.html` karena hosting statis selalu menyajikan
berkas itu pada alamat akar `/`. Itu juga yang sesuai dengan `rel="canonical"`
di dalamnya. Panel admin karena itu memakai nama `admin.html`.

Masuk ke panel admin bisa lewat tautan **\"Panel pengelola\"** di footer landing
page. Tautan itu sengaja tampil tenang (huruf kecil, warna pudar) supaya tidak
menarik perhatian calon pelanggan, dan diberi `rel="nofollow"`.

## Struktur berkas

| Berkas                | Isi                                                       |
| --------------------- | --------------------------------------------------------- |
| `index.html`          | Landing page. Tailwind tidak dipakai; gayanya menyatu.    |
| `admin.html`          | Panel admin (markup). Tailwind dari CDN.                  |
| `invoice.html`        | Halaman invoice publik untuk pelanggan.                   |
| `assets/rumahjok.svg` | Logo Rumah Jok. Dipakai juga sebagai favicon.             |
| `styles.css`          | Gaya kustom panel: menu, tabel ponsel, modal, gaya cetak. |
| `config.js`           | URL dan anon key Supabase. **Perlu Anda isi.**            |
| `db.js`               | Lapisan data: semua komunikasi dengan Supabase.           |
| `app.js`              | Logika panel admin.                                       |
| `pratinjau-logo.html` | Halaman bantu untuk melihat logo. Boleh dihapus.          |
| `supabase/*.sql`      | Skema, pemeriksa, dan penguji database.                   |
| `.prettierrc.json`    | Aturan format kode.                                       |

Urutan pemuatan skrip penting: Tailwind → Supabase JS → `config.js` → `db.js` → `app.js`.

## Logo

Logo asli ada di `assets/rumahjok.svg`. Berkas itu berisi gambar PNG yang
tertanam, berukuran 1000×1000, dan **sudah membawa wadah sendiri** berupa
bingkai putih membulat. Karena itu logo tidak perlu diberi latar tambahan:
cukup dibatasi ukurannya dengan kelas `object-contain`.

Di dalam gambar sudah termuat tulisan nama usaha, sehingga pada navigasi
landing page **tidak** perlu ditambahkan teks nama lagi.

Pemakaian saat ini:

| Tempat                       | Ukuran tampil |
| ---------------------------- | ------------- |
| Navigasi landing page        | 42px          |
| Sidebar panel admin          | 40px          |
| Kepala invoice & layar masuk | 44px          |
| Favicon seluruh halaman      | —             |

## Penyiapan (sekali saja)

### 1. Buat proyek Supabase

Buat proyek baru di [supabase.com](https://supabase.com). Pilih region terdekat
(Singapore untuk Indonesia). Simpan kata sandi database yang diberikan.

### 2. Jalankan skema

Di dashboard Supabase, buka **SQL Editor → New query**, tempel seluruh isi
`supabase/schema.sql`, lalu tekan **Run**.

Berkas itu berisi 6 bagian yang harus dijalankan bersamaan, dari atas ke bawah:

| Bagian   | Isi                                                                                  |
| -------- | ------------------------------------------------------------------------------------ |
| 1 dari 6 | Membuat 5 tabel: `customers`, `invoices`, `invoice_items`, `payments`, `collections` |
| 2 dari 6 | Pemicu stempel waktu `updated_at`                                                    |
| 3 dari 6 | Row Level Security + pencabutan akses anon                                           |
| 4 dari 6 | Pemicu yang menghitung `paid` dan `status` dari tabel `payments`                     |
| 5 dari 6 | Fungsi `get_public_invoice` untuk tautan pelanggan                                   |
| 6 dari 6 | Menyelaraskan data `paid` dan `status` yang sudah ada                                |

Hasil normal: **"Success. No rows returned"**. Supabase menjalankan seluruh
berkas sebagai satu transaksi, jadi kalau ada satu bagian yang gagal, tidak ada
yang tertinggal separuh — perbaiki dulu lalu jalankan ulang.

Aman dijalankan berulang dan **tidak menghapus data**.

Setelah itu, jalankan `supabase/periksa-pasang.sql` untuk memastikan keenam
bagian benar-benar terpasang. Semua baris harus berbunyi `ADA`.

### 3. Isi `config.js`

Buka **Project Settings → API**, lalu salin dua nilai ke `config.js`:

- **Project URL** → `SUPABASE_URL`
- **anon public** key → `SUPABASE_ANON_KEY`

anon key memang bersifat publik dan aman ditaruh di sisi klien. Keamanan data
dijaga oleh Row Level Security di database. **Jangan pernah** menaruh
`service_role` key di berkas ini.

### 4. Buat akun admin

Buka **Authentication → Users → Add user**, isi email dan kata sandi Anda, lalu
centang **Auto Confirm User** agar bisa langsung masuk.

### 5. Masuk

Buka aplikasi, masuk dengan email dan kata sandi tersebut. Panel akan mulai
kosong — isi pelanggan dan invoice dari aplikasi.

## Keamanan data

| Jalur                              | Siapa yang boleh               | Cara kerja                         |
| ---------------------------------- | ------------------------------ | ---------------------------------- |
| Tabel `customers`, `invoices`, dll | Hanya pemilik yang sudah masuk | Kebijakan `auth.uid() = owner_id`  |
| Satu invoice untuk pelanggan       | Siapa pun yang memegang token  | Fungsi `get_public_invoice(token)` |

Peran `anon` **tidak** diberi akses ke tabel mana pun. Kalau tabel dibuka untuk
`anon`, siapa pun yang membaca berkas JS publik dapat membaca seluruh data
pelanggan. Karena itu akses publik hanya lewat satu fungsi yang mengembalikan
satu invoice sesuai token, dan tanpa nomor telepon atau alamat pelanggan.

Setiap invoice punya `public_token` (UUID acak). Token inilah yang membentuk
tautan publik `invoice.html#<token>`.

## Format kode

```powershell
npx --yes prettier@3.6.2 --write index.html admin.html invoice.html styles.css app.js db.js config.js README.md
```

Perhatian: jangan pernah menyalurkan hasil Prettier lewat pipe PowerShell
(`prettier x.html > out.html`). PowerShell menulis pipa sebagai UTF-16LE dan
merusak karakter non-ASCII. Selalu pakai `--write`.

## Catatan teknis

- Kata sandi dikelola Supabase Auth dan tidak pernah disimpan di aplikasi.
  Bila lupa, gunakan tautan "Lupa kata sandi?" pada layar masuk.
- **Kolom `paid` dan `status` invoice dihitung oleh database**, bukan oleh
  aplikasi. Pemicu `payments_recalc` pada tabel `payments` menghitung ulang
  keduanya setiap kali pembayaran ditambah, diubah, atau dihapus. Karena itu
  `db.js` sengaja **tidak** mengirim kolom `paid` saat menyimpan invoice —
  kalau dikirim, nilai lama dari perangkat lain bisa menimpa hasil hitungan.
  `DRAFT` dan `CANCELLED` dipertahankan sebagai pilihan manual; `ISSUED`,
  `PARTIAL`, dan `PAID` diturunkan dari jumlah pembayaran.
- Halaman publik memakai token pada bagian hash URL (`#token`) supaya tetap
  bekerja pada hosting statis tanpa aturan penulisan ulang rute.
- Cetak/PDF hanya menampilkan halaman detail invoice (lihat `@media print`).
- Tabel berubah menjadi kartu di ponsel melalui kelas `.rt` dengan atribut `data-l`.
- Menu dropdown diletakkan di level `<body>` dan diposisikan manual; di layar
  ≤640px berubah menjadi panel bawah.

## Menguji perhitungan pembayaran

`supabase/uji-hitung-ulang.sql` menguji empat skenario (bayar sebagian,
pelunasan, pembayaran dihapus, dan status `DRAFT` yang harus dipertahankan)
tanpa perlu login. Seluruh data percobaannya dibatalkan di akhir, jadi database
tetap bersih. Tempel berkas itu ke SQL Editor lalu baca tab **Notices**.

## Diketahui belum beres

- **Penomoran invoice dihitung di peramban.** Dua orang membuat invoice pada
  tanggal yang sama dapat memperoleh nomor yang sama. Untuk satu pengguna ini
  belum menjadi masalah, tetapi perlu dipindahkan ke database bila nanti dipakai
  lebih dari satu orang.
- **Belum ada pemulihan tautan publik.** Token invoice tidak dapat direset dari
  antarmuka; perlu diubah langsung di database bila tautan terlanjur tersebar.
- **`invoice.html` belum diuji dengan data sungguhan** karena perlu proyek
  Supabase yang aktif terlebih dahulu.
