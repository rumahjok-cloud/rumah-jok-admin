/* =============================================================================
   Rumah Jok Pontianak — lapisan data Supabase

   Semua komunikasi dengan database lewat berkas ini. app.js hanya berbicara
   dengan objek RJ di bawah, sehingga tampilan tidak perlu tahu soal SQL.

   Bentuk data di aplikasi (camelCase) dipetakan ke kolom database
   (snake_case) di sini, sehingga kode tampilan tidak berubah banyak.
   ============================================================================= */

(function () {
  const cfg = window.RJ_CONFIG || {};
  const configured = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);

  let client = null;
  if (configured && window.supabase && window.supabase.createClient) {
    client = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
  }

  /* Membuat id teks (UUID) di sisi aplikasi supaya baris baru langsung punya
     identitas tetap tanpa perlu menunggu balasan server. */
  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
      const r = (Math.random() * 16) | 0;
      return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  function fail(error, context) {
    const msg = error && error.message ? error.message : String(error);
    console.error('[RJ db] ' + context + ':', error);
    throw new Error(msg);
  }

  /* Supabase mengembalikan kolom jsonb sebagai teks pada sebagian tipe kolom.
     Helper ini memastikan hasilnya selalu objek atau null. */
  function parseInvoiceJson(data) {
    if (data == null) return null;
    if (typeof data === 'string') {
      try {
        return JSON.parse(data);
      } catch (err) {
        console.warn('[RJ db] gagal membaca data invoice:', err);
        return null;
      }
    }
    return data;
  }

  /* ---------- Cuplik data: database -> aplikasi ---------- */

  function toCustomer(row) {
    return {
      id: row.id,
      name: row.name,
      phone: row.phone,
      address: row.address || '',
    };
  }

  function toInvoice(row, items, payments, collections) {
    return {
      id: row.id,
      number: row.number,
      customerId: row.customer_id,
      date: row.date,
      objectType: row.object_type || '',
      objectName: row.object_name || '',
      description: row.description || '',
      discount: Number(row.discount) || 0,
      total: Number(row.total) || 0,
      paid: Number(row.paid) || 0,
      status: row.status,
      notes: row.notes || '',
      publicToken: row.public_token,
      items: items || [],
      payments: payments || [],
      collections: collections || [],
    };
  }

  function toItem(row, index) {
    return {
      id: row.id,
      description: row.description || '',
      qty: Number(row.qty) || 0,
      price: Number(row.price) || 0,
      position: typeof row.position === 'number' ? row.position : index,
    };
  }

  function toPayment(row, index) {
    return {
      id: row.id,
      amount: Number(row.amount) || 0,
      method: row.method,
      date: row.date,
      notes: row.notes || '',
      position: typeof row.position === 'number' ? row.position : index,
    };
  }

  function toCollection(row, index) {
    return {
      id: row.id,
      date: row.date,
      method: row.method,
      result: row.result,
      note: row.note || '',
      promiseDate: row.promise_date || '',
      position: typeof row.position === 'number' ? row.position : index,
    };
  }

  /* ---------- Cuplik data: aplikasi -> database ---------- */

  /* Fungsi ini sengaja TIDAK mengirim kolom paid.
     Kolom paid dan status dihitung ulang oleh pemicu di database
     (lihat bagian 3b pada supabase/schema.sql), berdasarkan jumlah baris di
     tabel payments. Kalau aplikasi ikut mengirim paid, nilai lama dari
     perangkat lain bisa menimpa hasil hitungan tersebut. */
  function invoiceRow(inv) {
    return {
      id: inv.id,
      customer_id: inv.customerId,
      number: inv.number,
      date: inv.date,
      object_type: inv.objectType || '',
      object_name: inv.objectName || '',
      description: inv.description || '',
      discount: Number(inv.discount) || 0,
      total: Number(inv.total) || 0,
      status: inv.status || 'DRAFT',
      notes: inv.notes || '',
    };
  }

  /* ---------- Akun & sesi ---------- */

  const auth = {
    available: configured,

    async getUser() {
      if (!client) return null;
      const { data, error } = await client.auth.getUser();
      if (error) return null;
      return data ? data.user : null;
    },

    async signIn(email, password) {
      if (!client) throw new Error('Supabase belum dikonfigurasi.');
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message);
      return data.user;
    },

    async signOut() {
      if (!client) return;
      await client.auth.signOut();
    },

    /* Kirim tautan reset kata sandi ke email */
    async resetPassword(email) {
      if (!client) throw new Error('Supabase belum dikonfigurasi.');
      const { error } = await client.auth.resetPasswordForEmail(email, {
        redirectTo: location.origin + location.pathname,
      });
      if (error) throw new Error(error.message);
    },

    /* Dipakai setelah pengguna mengeklik tautan reset di email */
    async updatePassword(newPassword) {
      if (!client) throw new Error('Supabase belum dikonfigurasi.');
      const { error } = await client.auth.updateUser({ password: newPassword });
      if (error) throw new Error(error.message);
    },

    onChange(callback) {
      if (!client) return;
      client.auth.onAuthStateChange((event) => callback(event));
    },
  };

  /* ---------- Memuat seluruh data milik pengguna yang sedang masuk ---------- */

  async function loadAll() {
    if (!client) throw new Error('Supabase belum dikonfigurasi.');

    const [cust, inv, items, pays, cols] = await Promise.all([
      client.from('customers').select('*').order('name'),
      client.from('invoices').select('*').order('date', { ascending: false }),
      client.from('invoice_items').select('*').order('position'),
      client.from('payments').select('*').order('position'),
      client.from('collections').select('*').order('position'),
    ]);

    for (const r of [cust, inv, items, pays, cols]) {
      if (r.error) fail(r.error, 'memuat data');
    }

    const itemsByInvoice = {};
    (items.data || []).forEach((row, idx) => {
      (itemsByInvoice[row.invoice_id] = itemsByInvoice[row.invoice_id] || []).push(toItem(row, idx));
    });

    const paysByInvoice = {};
    (pays.data || []).forEach((row, idx) => {
      (paysByInvoice[row.invoice_id] = paysByInvoice[row.invoice_id] || []).push(toPayment(row, idx));
    });

    const colsByInvoice = {};
    (cols.data || []).forEach((row, idx) => {
      (colsByInvoice[row.invoice_id] = colsByInvoice[row.invoice_id] || []).push(toCollection(row, idx));
    });

    return {
      customers: (cust.data || []).map(toCustomer),
      invoices: (inv.data || []).map((row) =>
        toInvoice(row, itemsByInvoice[row.id], paysByInvoice[row.id], colsByInvoice[row.id])
      ),
    };
  }

  /* ---------- Pelanggan ---------- */

  async function saveCustomer(c) {
    if (!client) throw new Error('Supabase belum dikonfigurasi.');
    const row = { id: c.id || uid(), name: c.name, phone: c.phone, address: c.address || '' };
    const { error } = await client.from('customers').upsert(row);
    if (error) fail(error, 'menyimpan pelanggan');
    return toCustomer(row);
  }

  async function deleteCustomer(id) {
    if (!client) throw new Error('Supabase belum dikonfigurasi.');
    const { error } = await client.from('customers').delete().eq('id', id);
    if (error) fail(error, 'menghapus pelanggan');
  }

  /* ---------- Invoice beserta itemnya ---------- */

  async function saveInvoice(inv) {
    if (!client) throw new Error('Supabase belum dikonfigurasi.');
    const row = invoiceRow(inv);
    const { error } = await client.from('invoices').upsert(row);
    if (error) fail(error, 'menyimpan invoice');

    /* Item diganti seluruhnya supaya penyuntingan tidak meninggalkan sisa */
    const del = await client.from('invoice_items').delete().eq('invoice_id', row.id);
    if (del.error) fail(del.error, 'membersihkan item invoice');

    const list = (inv.items || []).map((it, idx) => ({
      id: it.id || uid(),
      invoice_id: row.id,
      description: it.description || '',
      qty: Number(it.qty) || 0,
      price: Number(it.price) || 0,
      position: idx,
    }));

    if (list.length) {
      const ins = await client.from('invoice_items').insert(list);
      if (ins.error) fail(ins.error, 'menyimpan item invoice');
    }

    return Object.assign({}, inv, { id: row.id });
  }

  async function deleteInvoice(id) {
    if (!client) throw new Error('Supabase belum dikonfigurasi.');
    const { error } = await client.from('invoices').delete().eq('id', id);
    if (error) fail(error, 'menghapus invoice');
  }

  /* ---------- Pembayaran ---------- */

  async function savePayment(invoiceId, p) {
    if (!client) throw new Error('Supabase belum dikonfigurasi.');
    const row = {
      id: p.id || uid(),
      invoice_id: invoiceId,
      amount: Number(p.amount) || 0,
      method: p.method || 'CASH',
      date: p.date,
      notes: p.notes || '',
      position: typeof p.position === 'number' ? p.position : 0,
    };
    const { error } = await client.from('payments').upsert(row);
    if (error) fail(error, 'menyimpan pembayaran');
    return toPayment(row);
  }

  async function deletePayment(id) {
    if (!client) throw new Error('Supabase belum dikonfigurasi.');
    const { error } = await client.from('payments').delete().eq('id', id);
    if (error) fail(error, 'menghapus pembayaran');
  }

  /* ---------- Penagihan ---------- */

  async function saveCollection(invoiceId, c) {
    if (!client) throw new Error('Supabase belum dikonfigurasi.');
    const row = {
      id: c.id || uid(),
      invoice_id: invoiceId,
      date: c.date,
      method: c.method || 'WHATSAPP',
      result: c.result || 'MENUNGGU',
      note: c.note || '',
      promise_date: c.promiseDate || null,
      position: typeof c.position === 'number' ? c.position : 0,
    };
    const { error } = await client.from('collections').upsert(row);
    if (error) fail(error, 'menyimpan catatan penagihan');
    return toCollection(row);
  }

  async function deleteCollection(id) {
    if (!client) throw new Error('Supabase belum dikonfigurasi.');
    const { error } = await client.from('collections').delete().eq('id', id);
    if (error) fail(error, 'menghapus catatan penagihan');
  }

  /* ---------- Invoice publik (tanpa login) ---------- */

  async function getPublicInvoice(token) {
    if (!client) throw new Error('Supabase belum dikonfigurasi.');
    const { data, error } = await client.rpc('get_public_invoice', { p_token: token });
    if (error) fail(error, 'membuka invoice');
    return parseInvoiceJson(data);
  }

  /* ---------- Tautan invoice publik ---------- */

  /* Halaman publik memakai hash supaya tetap bekerja pada hosting statis:
     /invoice.html#<token> */
  function publicInvoiceUrl(token) {
    return location.origin + location.pathname.replace(/[^/]*$/, '') + 'invoice.html#' + encodeURIComponent(token);
  }

  window.RJ = {
    configured,
    client,
    uid,
    auth,
    loadAll,
    saveCustomer,
    deleteCustomer,
    saveInvoice,
    deleteInvoice,
    savePayment,
    deletePayment,
    saveCollection,
    deleteCollection,
    getPublicInvoice,
    publicInvoiceUrl,
    businessName: cfg.BUSINESS_NAME || 'Rumah Jok Pontianak',
    invoicePrefix: cfg.INVOICE_PREFIX || 'RJP',
  };
})();
