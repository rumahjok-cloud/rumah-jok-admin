/* =============================================================================
   Rumah Jok Pontianak — konfigurasi koneksi Supabase

   URL dan anon key diisi di sini.
   anon key bersifat PUBLIK (ikut terkirim ke peramban) — itu memang
   peruntukannya. Keamanan data dijaga oleh Row Level Security di database,
   bukan dengan menyembunyikan kunci ini. Jangan pernah menaruh service_role
   key di berkas ini.

   Cara mengisi:
     1. Buka proyek Supabase Anda
     2. Menu "Project Settings" -> "API"
     3. Salin "Project URL"       -> tempel ke SUPABASE_URL
     4. Salin kunci "anon public" -> tempel ke SUPABASE_ANON_KEY
   ============================================================================= */

window.RJ_CONFIG = {
  SUPABASE_URL: 'https://znlejuzrrzfbpkcibhlj.supabase.co',
  SUPABASE_ANON_KEY:
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpubGVqdXpycnpmYnBrY2liaGxqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAxMjMwNzMsImV4cCI6MjEwNTY5OTA3M30.qT9sMoqTNcc91EUqjgZWsMjjB7y_ReRvxOSGfUE091M',

  /* Nama usaha, dipakai pada halaman invoice publik */
  BUSINESS_NAME: 'Rumah Jok Pontianak',

  /* Awalan nomor invoice, mis. RJP-260923-001 */
  INVOICE_PREFIX: 'RJP',
};
