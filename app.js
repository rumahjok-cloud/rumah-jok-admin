/* =========================================================================
   Rumah Jok Pontianak - Panel Admin V2
   app.js - seluruh logika aplikasi (dipisah dari index.html)

   Urutan bagian:
     1. Data contoh (SEED)
     2. State + penyimpanan lokal
     3. Akun & sesi (login, kata sandi, gerbang)
     4. Utilitas (simpan, format, label, umur tagihan)
     5. Render (statistik, grafik, tabel, detail invoice)
     6. Navigasi halaman
     7. Pelanggan (CRUD)
     8. Invoice (CRUD)
     9. Pembayaran
    10. Menu tekan (status & aksi invoice)
    11. Penagihan
    12. Aksi lain (terbitkan, PDF, reset) & inisialisasi

   Catatan: belum ada backend. Semua data disimpan di localStorage.
   ========================================================================= */

/* ---------- 1. Data contoh (dipakai saat pertama kali dibuka) ---------- */
const SEED_CUSTOMERS = [
  { id: 1, name: 'Budi Santoso', phone: '6281233445566', address: 'Pontianak Kota' },
  { id: 2, name: 'Andi Pratama', phone: '6281377889900', address: 'Sungai Raya' },
  { id: 3, name: 'CV Maju Jaya', phone: '62561778899', address: 'Siantan' },
  { id: 4, name: 'Rina Amelia', phone: '6282144556677', address: 'Pontianak Selatan' },
];

const SEED_INVOICES = [
  {
    id: 1,
    number: 'RJP-260922-001',
    customerId: 1,
    date: '2026-09-22',
    objectType: 'Sofa',
    objectName: 'Sofa Minimalis 3 Seater',
    description: 'Restorasi dan pelapisan ulang sofa ruang tamu.',
    items: [
      { description: 'Pelapisan kain sofa full set', qty: 1, price: 4000000 },
      { description: 'Perbaikan busa dudukan', qty: 1, price: 500000 },
    ],
    discount: 0,
    total: 4500000,
    paid: 4500000,
    status: 'PAID',
    notes: 'Pekerjaan selesai.',
    payments: [{ amount: 4500000, method: 'TRANSFER', date: '2026-09-22', notes: 'Pelunasan penuh.' }],
  },
  {
    id: 2,
    number: 'RJP-260921-002',
    customerId: 3,
    date: '2026-09-21',
    objectType: 'Sofa Kulit',
    objectName: 'Sofa Kulit 3 Seater',
    description: 'Restorasi upholstery sofa kulit.',
    items: [
      { description: 'Ganti kain upholstery', qty: 1, price: 2700000 },
      { description: 'Perbaikan busa', qty: 1, price: 500000 },
    ],
    discount: 0,
    total: 3200000,
    paid: 1500000,
    status: 'PARTIAL',
    notes: 'Termin kedua setelah pekerjaan selesai.',
    payments: [{ amount: 1500000, method: 'CASH', date: '2026-09-21', notes: 'Termin pertama.' }],
    collections: [
      {
        date: '2026-09-22',
        method: 'WHATSAPP',
        result: 'JANJI',
        note: 'Sisa akan ditransfer setelah barang selesai.',
        promiseDate: '2026-09-25',
      },
    ],
  },
  {
    id: 3,
    number: 'RJP-260920-003',
    customerId: 2,
    date: '2026-09-20',
    objectType: 'Sofa Sudut',
    objectName: 'Sofa Sudut L',
    description: 'Custom upholstery sofa sudut.',
    items: [{ description: 'Custom kain sofa sudut', qty: 1, price: 6800000 }],
    discount: 0,
    total: 6800000,
    paid: 0,
    status: 'ISSUED',
    notes: '',
    payments: [],
  },
  {
    id: 4,
    number: 'RJP-260919-004',
    customerId: 4,
    date: '2026-09-19',
    objectType: 'Kursi Makan',
    objectName: 'Kursi Makan 6 pcs',
    description: 'Pelapisan ulang.',
    items: [{ description: 'Pelapisan 6 kursi', qty: 6, price: 300000 }],
    discount: 0,
    total: 1800000,
    paid: 0,
    status: 'DRAFT',
    notes: '',
    payments: [],
  },
];

/* ---------- State + penyimpanan lokal ---------- */
const STORAGE_KEY = 'rumahjok.admin.v2';
const clone = (x) => JSON.parse(JSON.stringify(x));

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || !Array.isArray(d.customers) || !Array.isArray(d.invoices)) return null;
    return d;
  } catch (err) {
    console.warn('Data lokal tidak terbaca, memakai data demo:', err);
    return null;
  }
}
const stored = loadState();
let customers = stored ? stored.customers : clone(SEED_CUSTOMERS);
let invoices = (stored ? stored.invoices : clone(SEED_INVOICES)).map((i) => ({
  ...i,
  payments: i.payments || [],
  items: i.items || [],
  collections: i.collections || [],
}));
let nextCustomerId = (stored && stored.nextCustomerId) || Math.max(0, ...customers.map((c) => Number(c.id) || 0)) + 1;
let nextInvoiceId = (stored && stored.nextInvoiceId) || Math.max(0, ...invoices.map((i) => Number(i.id) || 0)) + 1;
let currentInvoiceId = null,
  editingInvoiceId = null,
  editingCustomerId = null;

/* ---------- Akun & sesi ---------- */
const AUTH_KEY = 'rumahjok.auth.v1';
const SESSION_WRITE = 'rumahjok.session.write'; // sesi sementara, hilang saat peramban ditutup
const SESSION_KEEP = 'rumahjok.session.keep'; // sesi bila "Ingat saya" dicentang
const DEFAULT_AUTH = { u: 'admin', n: 'Administrator', salt: '', hash: '', defaultPass: true };
let auth = null;

function b64(bytes) {
  return btoa(String.fromCharCode.apply(null, bytes));
}
function unb64(text) {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let n = 0; n < bin.length; n++) out[n] = bin.charCodeAt(n);
  return out;
}
function randomSalt() {
  const s = new Uint8Array(16);
  crypto.getRandomValues(s);
  return b64(s);
}
async function hashPass(pass, salt) {
  if (crypto && crypto.subtle && crypto.subtle.importKey) {
    try {
      const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
      const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt: unb64(salt), iterations: 120000, hash: 'SHA-256' },
        key,
        256
      );
      return 'pbkdf2$' + b64(new Uint8Array(bits));
    } catch (err) {
      console.warn('PBKDF2 tidak tersedia, memakai cadangan:', err);
    }
  }
  let h = 5381;
  const mix = salt + '|' + pass;
  for (let n = 0; n < mix.length; n++) h = ((h << 5) + h + mix.charCodeAt(n)) | 0;
  let h2 = 52711;
  for (let n = mix.length - 1; n >= 0; n--) h2 = ((h2 << 5) + h2 + mix.charCodeAt(n)) | 0;
  return 'fallback$' + (h >>> 0).toString(16) + (h2 >>> 0).toString(16);
}
function loadAuth() {
  try {
    const raw = localStorage.getItem(AUTH_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (d && d.u && d.hash && d.salt) return d;
    }
  } catch (err) {
    console.warn('Data akun tidak terbaca:', err);
  }
  return null;
}
function saveAuth() {
  try {
    localStorage.setItem(AUTH_KEY, JSON.stringify(auth));
  } catch (err) {
    console.warn('Gagal menyimpan akun:', err);
  }
}
function sessionToken() {
  try {
    return localStorage.getItem(SESSION_KEEP) || sessionStorage.getItem(SESSION_WRITE) || '';
  } catch (err) {
    return '';
  }
}
function startSession(remember) {
  const token = { u: auth.u, t: Date.now(), r: !!remember };
  try {
    if (remember) {
      localStorage.setItem(SESSION_KEEP, JSON.stringify(token));
      sessionStorage.removeItem(SESSION_WRITE);
    } else {
      sessionStorage.setItem(SESSION_WRITE, JSON.stringify(token));
      localStorage.removeItem(SESSION_KEEP);
    }
  } catch (err) {
    console.warn('Gagal menyimpan sesi:', err);
  }
}
function clearSession() {
  try {
    localStorage.removeItem(SESSION_KEEP);
    sessionStorage.removeItem(SESSION_WRITE);
  } catch (err) {}
}
function sessionValid() {
  const raw = sessionToken();
  if (!raw) return false;
  try {
    const t = JSON.parse(raw);
    return !!(t && t.u && t.u === auth.u);
  } catch (err) {
    return false;
  }
}
function renderAccount() {
  sideUserName.textContent = auth.n || auth.u;
  sideAvatar.textContent = (auth.n || auth.u || 'A').trim().charAt(0).toUpperCase();
  authUserLabel.textContent = auth.u;
}
function showGate() {
  clearSession();
  document.body.classList.add('locked');
  loginPass.value = '';
  loginError.classList.add('hidden');
  loginError.classList.remove('flex');
  loginSubmit.disabled = false;
  loginSubmit.textContent = 'Masuk';
  setTimeout(() => {
    (auth.defaultPass ? loginPass : loginUser).focus();
  }, 120);
}
function hideGate() {
  document.body.classList.remove('locked');
  closeAllModals();
  navigate('dashboard');
  renderAccount();
  renderAll();
}
function loginFail(msg) {
  loginError.innerHTML =
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" class="mt-0.5 h-4 w-4 shrink-0"><circle cx="10" cy="10" r="7"/><path d="M10 6.5v4.2M10 13.3h.01"/></svg><span>' +
    esc(msg) +
    '</span>';
  loginError.classList.remove('hidden');
  loginError.classList.add('flex');
}
async function initAuth() {
  auth = loadAuth();
  if (!auth) {
    auth = { ...DEFAULT_AUTH, salt: randomSalt() };
    auth.hash = await hashPass('admin123', auth.salt);
    saveAuth();
  }
  renderAccount();
  if (sessionValid()) {
    hideGate();
  } else {
    showGate();
  }
}
loginForm.onsubmit = async (e) => {
  e.preventDefault();
  const u = loginUser.value.trim().toLowerCase(),
    p = loginPass.value;
  loginSubmit.disabled = true;
  loginSubmit.textContent = 'Memeriksa...';
  loginError.classList.add('hidden');
  loginError.classList.remove('flex');
  const h = await hashPass(p, auth.salt);
  loginSubmit.disabled = false;
  loginSubmit.textContent = 'Masuk';
  if (u !== String(auth.u).toLowerCase() || h !== auth.hash) {
    loginFail('Nama pengguna atau kata sandi salah.');
    loginPass.value = '';
    loginPass.focus();
    return;
  }
  startSession(loginRemember.checked);
  loginPass.value = '';
  loginRemember.checked = false;
  hideGate();
  toast('Selamat datang, ' + (auth.n || auth.u) + '.');
};
fillDefaultBtn.onclick = () => {
  loginUser.value = auth.u || 'admin';
  loginPass.value = 'admin123';
  loginError.classList.add('hidden');
  loginError.classList.remove('flex');
  loginSubmit.focus();
};
togglePass.onclick = () => {
  const on = loginPass.type === 'password';
  loginPass.type = on ? 'text' : 'password';
  togglePass.textContent = on ? 'Tutup' : 'Lihat';
  loginPass.focus();
};
forgotBtn.onclick = () => forgotBox.classList.toggle('hidden');
resetAuthBtn.onclick = async () => {
  if (!confirm('Kembalikan akun login ke admin / admin123? Data pelanggan dan invoice tidak dihapus.')) return;
  const salt = randomSalt();
  const hash = await hashPass('admin123', salt);
  auth = { ...DEFAULT_AUTH, salt, hash, defaultPass: true };
  saveAuth();
  clearSession();
  renderAccount();
  loginUser.value = 'admin';
  loginPass.value = '';
  forgotBox.classList.add('hidden');
  loginFail('Akun dikembalikan. Silakan masuk dengan admin / admin123.');
};
logoutBtn.onclick = () => {
  if (!confirm('Keluar dari panel admin?')) return;
  showGate();
  toast('Anda telah keluar.');
};
passForm.onsubmit = async (e) => {
  e.preventDefault();
  const show = (ok, text) => {
    passMsg.textContent = text;
    passMsg.className =
      'rounded-xl px-4 py-3 text-sm ' + (ok ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700');
  };
  const cur = await hashPass(curPass.value, auth.salt);
  if (cur !== auth.hash || String(newPass.value).length < 6 || newPass.value !== newPass2.value) {
    const why =
      cur !== auth.hash ? 'Kata sandi sekarang salah.' : 'Kata sandi baru minimal 6 karakter dan harus sama dua kali.';
    show(false, why);
    return;
  }
  auth.salt = randomSalt();
  auth.hash = await hashPass(newPass.value, auth.salt);
  auth.defaultPass = false;
  saveAuth();
  e.target.reset();
  show(true, 'Kata sandi diperbarui. Gunakan kata sandi baru saat masuk berikutnya.');
};

/* ---------- 4. Utilitas ---------- */
function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ customers, invoices, nextCustomerId, nextInvoiceId }));
  } catch (err) {
    console.warn('Gagal menyimpan ke localStorage:', err);
    toast('Penyimpanan lokal penuh - perubahan tidak tersimpan.');
  }
}

const rupiah = (n) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n || 0);
const customer = (id) => customers.find((x) => Number(x.id) === Number(id));
const current = () => invoices.find((x) => x.id === currentInvoiceId);
const countInvoices = (id) => invoices.filter((i) => Number(i.customerId) === Number(id)).length;
const esc = (s) =>
  String(s == null ? '' : s).replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]
  );
const STATUS_LABEL = {
  DRAFT: 'Draf',
  ISSUED: 'Diterbitkan',
  PARTIAL: 'Dibayar sebagian',
  PAID: 'Lunas',
  CANCELLED: 'Dibatalkan',
};
const METHOD_LABEL = { CASH: 'Tunai', TRANSFER: 'Transfer', QRIS: 'QRIS', OTHER: 'Lainnya' };
const CONTACT_LABEL = { WHATSAPP: 'WhatsApp', TELEPON: 'Telepon', LANGSUNG: 'Bertemu langsung', SMS: 'SMS' };
const RESULT_LABEL = {
  MENUNGGU: 'Menunggu jawaban',
  JANJI: 'Janji bayar',
  BELUM: 'Belum ada respon',
  DIBICARAKAN: 'Masih dibicarakan',
  GAGAL: 'Tidak bisa dihubungi',
};
const label = (map, val) => map[val] || val;
const badge = (s) => {
  const c = {
    PAID: 'bg-emerald-50 text-emerald-700',
    PARTIAL: 'bg-amber-50 text-amber-700',
    ISSUED: 'bg-indigo-50 text-indigo-700',
    DRAFT: 'bg-slate-100 text-slate-600',
    CANCELLED: 'bg-rose-50 text-rose-700',
  };
  return `<span class="rounded-full px-2.5 py-1 text-[11px] font-semibold ${c[s] || c.DRAFT}">${esc(label(STATUS_LABEL, s))}</span>`;
};
function syncStatus(i) {
  if (i.status === 'CANCELLED') return i.status;
  if (i.paid >= i.total) return 'PAID';
  if (i.paid > 0) return 'PARTIAL';
  return i.status === 'DRAFT' ? 'DRAFT' : 'ISSUED';
}
function nextNumber(date) {
  const pre =
    'RJP-' +
    String(date || '')
      .replace(/\D/g, '')
      .slice(2, 8) +
    '-';
  const used = invoices
    .filter((i) => String(i.number).indexOf(pre) === 0)
    .map((i) => Number(String(i.number).slice(pre.length)) || 0);
  return pre + String(Math.max(0, ...used) + 1).padStart(3, '0');
}
const today = () => {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};
function daysBetween(a, b) {
  return Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000);
}
function ageDays(i) {
  return Math.max(0, daysBetween(i.date, today()));
}
function overdue(i) {
  return i.status !== 'CANCELLED' && i.status !== 'DRAFT' && i.total - i.paid > 0;
}
function lastCollection(i) {
  return i.collections && i.collections.length ? i.collections[i.collections.length - 1] : null;
}
function openPromise(i) {
  const c = lastCollection(i);
  return c && c.result === 'JANJI' && c.promiseDate ? c.promiseDate : null;
}
function collectSort(a, b) {
  const ra = openPromise(a),
    rb = openPromise(b);
  if (ra && rb) return ra < rb ? -1 : 1;
  if (ra) return -1;
  if (rb) return 1;
  return ageDays(b) - ageDays(a);
}
const AGING = (i) => {
  const d = ageDays(i);
  if (d >= 60) return { bg: 'bg-rose-50 text-rose-700', label: d + ' hari - kritis' };
  if (d >= 30) return { bg: 'bg-rose-50 text-rose-600', label: d + ' hari - terlambat' };
  if (d >= 14) return { bg: 'bg-amber-50 text-amber-700', label: d + ' hari - perlu ditagih' };
  if (d >= 7) return { bg: 'bg-amber-50 text-amber-600', label: d + ' hari' };
  return { bg: 'bg-slate-100 text-slate-600', label: d + ' hari - baru' };
};
function defaultTone(i) {
  const d = ageDays(i);
  if (d >= 30) return 'TEGAS';
  if (d >= 14) return 'SEDANG';
  return 'HALUS';
}
function buildCollectMessage(i, tone) {
  const c = customer(i.customerId);
  const remaining = Math.max(0, i.total - i.paid);
  const nm = c ? c.name : 'Pelanggan';
  const tanggal = (x) => {
    try {
      return new Date(x + 'T00:00:00').toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
    } catch (e) {
      return x;
    }
  };
  const head = {
    HALUS: `Assalamualaikum ${nm}, semoga sehat selalu. Kami dari Rumah Jok Pontianak ingin mengingatkan bahwa invoice berikut masih memiliki sisa pembayaran.`,
    SEDANG: `Selamat pagi ${nm}. Kami dari Rumah Jok Pontianak ingin menindaklanjuti invoice berikut yang belum kami terima pelunasannya. Mohon dibantu penjadwalannya.`,
    TEGAS: `Selamat pagi ${nm}. Kami dari Rumah Jok Pontianak perlu menindaklanjuti sisa pembayaran invoice berikut yang sudah melewati ${ageDays(i)} hari. Mohon dapat diselesaikan secepatnya agar pekerjaan kita tidak berlarut.`,
  }[tone];
  const objek =
    i.objectType || i.objectName ? `%0A*Objek:* ${i.objectType || ''}${i.objectName ? ' - ' + i.objectName : ''}` : '';
  return `${head}%0A%0A*Rincian tagihan*%0A*Invoice:* ${i.number}%0A*Tanggal:* ${tanggal(i.date)}${objek}%0A*Total:* ${rupiah(i.total)}%0A*Sudah dibayar:* ${rupiah(i.paid)}%0A*Sisa tagihan:* ${rupiah(remaining)}%0A%0ABila sudah melakukan pembayaran, mohon abaikan pesan ini. Kami lampirkan juga rincian invoice agar mudah diperiksa. Terima kasih atas perhatiannya.`;
}
/* ---------- 5. Render ---------- */
let toastTimer = null;

function renderStats() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const ym = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1);
  const thisMonthKey = ym(now);
  /* Pendapatan & invoice bulan berjalan, dihitung dari pembayaran yang jatuh di bulan ini */
  let monthRevenue = 0;
  invoices.forEach((i) =>
    (i.payments || []).forEach((p) => {
      if (String(p.date).slice(0, 7) === thisMonthKey) monthRevenue += Number(p.amount) || 0;
    })
  );
  const revenue = invoices.reduce((a, i) => a + (Number(i.paid) || 0), 0);
  const outstanding = invoices
    .filter((i) => i.status !== 'CANCELLED' && i.status !== 'DRAFT')
    .reduce((a, i) => a + Math.max(0, i.total - i.paid), 0);
  const thisMonth = invoices.filter((i) => String(i.date).slice(0, 7) === thisMonthKey).length;
  const draftCount = invoices.filter((i) => i.status === 'DRAFT').length;

  statCustomers.textContent = customers.length;
  statInvoices.textContent = thisMonth;
  statInvoicesHint.textContent = draftCount ? `${draftCount} masih draf, belum diterbitkan` : 'semua sudah diterbitkan';
  statRevenue.textContent = rupiah(monthRevenue);
  statRevenueHint.textContent = `${rupiah(revenue)} total sepanjang waktu`;
  statOutstanding.textContent = rupiah(outstanding);

  const openCount = invoices.filter((i) => overdue(i)).length;
  const neverCount = invoices.filter((i) => overdue(i) && !lastCollection(i)).length;
  statOutstandingHint.innerHTML = openCount
    ? `<span class="rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-700">${openCount} invoice</span><span>${neverCount ? neverCount + ' belum pernah ditagih' : 'semua sudah ditagih'}</span>`
    : '<span class="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">Semua lunas</span>';
}

/* Grafik batang pendapatan 12 bulan terakhir (tanpa pustaka luar) */
function renderChart() {
  const now = new Date();
  const bulan = [];
  for (let n = 11; n >= 0; n--) {
    const d = new Date(now.getFullYear(), now.getMonth() - n, 1);
    bulan.push({
      key: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'),
      label: d.toLocaleDateString('id-ID', { month: 'short' }),
      tahun: d.getFullYear(),
      nilai: 0,
    });
  }
  invoices.forEach((i) =>
    (i.payments || []).forEach((p) => {
      const k = String(p.date).slice(0, 7);
      const b = bulan.find((x) => x.key === k);
      if (b) b.nilai += Number(p.amount) || 0;
    })
  );
  const max = Math.max(1, ...bulan.map((b) => b.nilai));
  const total = bulan.reduce((a, b) => a + b.nilai, 0);
  chartTotal.textContent = rupiah(total);
  const terisi = bulan.filter((b) => b.nilai).length;
  const rerata = total / Math.max(1, terisi);
  const terbaik = bulan.reduce((a, b) => (b.nilai > a.nilai ? b : a), bulan[0]);
  chartSummary.innerHTML = [
    `<span><span class="font-semibold text-slate-500">${terisi}</span> dari 12 bulan ada pemasukan</span>`,
    terisi
      ? `<span>Rata-rata <span class="font-semibold text-slate-500">${rupiah(rerata)}</span> per bulan aktif</span>`
      : '',
    terbaik.nilai
      ? `<span>Terbaik <span class="font-semibold text-slate-500">${terbaik.label} ${terbaik.tahun}</span> (${rupiah(terbaik.nilai)})</span>`
      : '',
  ]
    .filter(Boolean)
    .join('');
  chartBars.innerHTML = bulan
    .map((b, n) => {
      const ini = n === bulan.length - 1;
      /* Tandai pergantian tahun pada kolom pertama dan setiap Januari */
      const gantiTahun = n === 0 || b.label === 'Jan';
      const tanda = ini
        ? '<span class="text-[9px] font-bold uppercase tracking-[.1em] text-indigo-500">kini</span>'
        : gantiTahun
          ? `<span class="text-[10px] font-semibold text-slate-300">${b.tahun}</span>`
          : '';
      return `<div class="flex items-center gap-2 sm:gap-2.5 ${b.nilai ? '' : 'opacity-60'}">
    <div class="w-8 shrink-0 text-[11px] font-medium text-slate-400 sm:w-9">${b.label}</div>
    <div class="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-100">
      <div class="h-full rounded-full ${ini && b.nilai ? 'bg-indigo-500' : b.nilai ? 'bg-slate-400' : 'bg-transparent'}" style="width:${Math.round((b.nilai / max) * 100)}%"></div>
    </div>
    <div class="w-[74px] shrink-0 text-right text-[11px] font-semibold tabular-nums sm:w-[86px] ${b.nilai ? 'text-slate-700' : 'text-slate-300'}">${b.nilai ? rupiah(b.nilai) : '&ndash;'}</div>
    <div class="w-8 shrink-0 text-right sm:w-11">${tanda}</div>
  </div>`;
    })
    .join('');
  chartBars.className = 'mt-5 space-y-2';
}

/* Daftar tagihan paling lama untuk dashboard */
function renderDashCollect() {
  const rows = invoices
    .filter((i) => overdue(i))
    .slice()
    .sort(collectSort)
    .slice(0, 4);
  dashCollectList.innerHTML = rows.length
    ? rows
        .map((i) => {
          const c = customer(i.customerId),
            a = AGING(i);
          return `<button onclick="openDetail(${i.id})" class="flex w-full items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3 text-left transition hover:border-slate-200 hover:bg-slate-50">
    <span class="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-xs font-bold text-slate-500 ring-1 ring-slate-200">${ageDays(i)}</span>
    <span class="min-w-0 flex-1">
      <span class="block truncate text-sm font-semibold text-slate-800">${esc(c ? c.name : '-')}</span>
      <span class="block truncate text-xs text-slate-400">${esc(i.number)} · ${esc(i.objectType)}</span>
    </span>
    <span class="shrink-0 text-right">
      <span class="block text-sm font-semibold text-slate-800">${rupiah(Math.max(0, i.total - i.paid))}</span>
      <span class="block text-[10px] font-semibold ${a.bg.split(' ')[1]}">${a.label.split(' - ').pop()}</span>
    </span>
  </button>`;
        })
        .join('')
    : `<div class="rounded-xl border border-dashed border-slate-200 p-6 text-center"><div class="text-sm font-medium text-emerald-700">Semua tagihan lunas</div><div class="mt-1 text-xs text-slate-400">Tidak ada yang perlu ditagih.</div></div>`;
}

/* Sapaan & tanggal mengikuti waktu setempat */
function renderGreeting() {
  const h = new Date().getHours();
  const sapa = h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 19 ? 'Selamat sore' : 'Selamat malam';
  const nama = (auth && (auth.n || auth.u)) || 'Administrator';
  dashGreeting.textContent = `${sapa}, ${nama}.`;
  dashDate.textContent = new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function renderStorageBadge() {
  let kb = '0.0';
  try {
    kb = ((localStorage.getItem(STORAGE_KEY) || '').length / 1024).toFixed(1);
  } catch (err) {}
  storageBadge.textContent = `${customers.length} pelanggan / ${invoices.length} invoice / ${kb} KB`;
}

function renderCollections() {
  const q = collectSearch.value.toLowerCase().trim(),
    f = collectFilter.value;
  let rows = invoices.filter((i) => i.status !== 'CANCELLED' && i.total - i.paid > 0);
  if (f !== 'draft') rows = rows.filter((i) => i.status !== 'DRAFT');
  if (f === 'never') rows = rows.filter((i) => !lastCollection(i));
  if (f === 'tagged') rows = rows.filter((i) => !!lastCollection(i));
  if (f === 'promise') rows = rows.filter((i) => !!openPromise(i));
  if (f === 'overdue') rows = rows.filter((i) => ageDays(i) >= 7);
  if (q)
    rows = rows.filter((i) =>
      (i.number + ' ' + (customer(i.customerId) ? customer(i.customerId).name : '')).toLowerCase().includes(q)
    );
  rows.sort(collectSort);
  colTotal.textContent = rupiah(rows.reduce((a, i) => a + Math.max(0, i.total - i.paid), 0));
  colCount.textContent = rows.length + ' invoice';
  const oldest = rows.length ? Math.max(...rows.map(ageDays)) : 0;
  colOldest.textContent = oldest + ' hari';
  colOldestLabel.textContent = rows.length ? rows.reduce((a, i) => (ageDays(i) > ageDays(a) ? i : a)).number : '-';
  colNever.textContent = rows.filter((i) => !lastCollection(i)).length;
  collectRows.innerHTML = rows.length
    ? rows
        .map((i) => {
          const c = customer(i.customerId),
            a = AGING(i),
            l = lastCollection(i),
            pr = openPromise(i);
          return `<tr class="align-top hover:bg-slate-50"><td data-l="Invoice" class="px-5 py-4"><button onclick="openDetail(${i.id})" class="font-medium text-indigo-600 hover:underline">${esc(i.number)}</button><div class="mt-1">${badge(i.status)}</div></td><td data-l="Pelanggan" class="px-5 py-4">${esc(c ? c.name : '-')}<div class="text-xs text-slate-400">${esc(c ? c.phone : '-')}</div></td><td data-l="Objek" class="px-5 py-4 text-slate-500">${esc(i.objectType)}${i.objectName ? ' - ' + esc(i.objectName) : ''}</td><td data-l="Sisa" class="px-5 py-4 text-right"><div class="font-semibold">${rupiah(Math.max(0, i.total - i.paid))}</div><div class="text-xs text-slate-400">dari ${rupiah(i.total)}</div></td><td data-l="Umur" class="px-5 py-4"><span class="rounded-full px-2.5 py-1 text-[11px] font-semibold ${a.bg}">${a.label}</span>${pr ? `<div class="mt-2 text-xs font-semibold text-emerald-700">Janji bayar ${new Date(pr + 'T00:00:00').toLocaleDateString('id-ID')}</div>` : ''}</td><td data-l="Terakhir ditagih" class="px-5 py-4 text-xs">${l ? `<div class="font-medium text-slate-700">${new Date(l.date + 'T00:00:00').toLocaleDateString('id-ID')}</div><div class="text-slate-400">${esc(label(CONTACT_LABEL, l.method))} - ${esc(label(RESULT_LABEL, l.result))}</div>` : '<span class="text-slate-400">Belum pernah</span>'}</td><td class="px-5 py-4"><div class="flex justify-end gap-2"><button onclick="openCollectModal(${i.id})" class="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white">Tagih</button><button onclick="openDetail(${i.id})" class="rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold">Buka</button></div></td></tr>`;
        })
        .join('')
    : `<tr><td colspan="7" class="px-5 py-10 text-center text-sm text-slate-400">Tidak ada tagihan yang cocok. Semua bersih.</td></tr>`;
}
function renderAll() {
  renderRecent();
  renderCustomers();
  renderInvoices();
  renderStats();
  renderChart();
  renderDashCollect();
  renderGreeting();
  renderStorageBadge();
  renderCollections();
}

function renderRecent() {
  const rows = invoices
    .slice()
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, 5);
  recentRows.innerHTML = rows.length
    ? rows
        .map(
          (i) =>
            `<tr class="cursor-pointer hover:bg-slate-50" onclick="openDetail(${i.id})"><td data-l="Invoice">${esc(i.number)}</td><td data-l="Pelanggan">${esc(customer(i.customerId) ? customer(i.customerId).name : '-')}</td><td data-l="Total" class="font-semibold">${rupiah(i.total)}</td><td data-l="Status">${badge(i.status)}</td></tr>`
        )
        .join('')
    : `<tr><td colspan="4" class="px-5 py-8 text-center text-sm text-slate-400">Belum ada invoice.</td></tr>`;
}
function renderCustomers() {
  const q = customerSearch.value.toLowerCase().trim();
  const rows = customers.filter(
    (c) => !q || (c.name + ' ' + c.phone + ' ' + (c.address || '')).toLowerCase().includes(q)
  );
  customerRows.innerHTML = rows.length
    ? rows
        .map(
          (c) =>
            `<tr><td data-l="Nama" class="px-5 py-4 font-medium">${esc(c.name)}</td><td data-l="Telepon" class="px-5 py-4">${esc(c.phone)}</td><td data-l="Alamat" class="px-5 py-4 text-slate-500">${esc(c.address || '-')}</td><td data-l="Invoice" class="px-5 py-4">${countInvoices(c.id)}</td><td class="px-5 py-4"><div class="flex justify-end gap-2"><button onclick="editCustomer(${c.id})" class="rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold">Edit</button><button onclick="deleteCustomer(${c.id})" class="rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600">Hapus</button></div></td></tr>`
        )
        .join('')
    : `<tr><td colspan="5" class="px-5 py-8 text-center text-sm text-slate-400">Tidak ada pelanggan yang cocok.</td></tr>`;
}
function renderInvoices() {
  const q = invoiceSearch.value.toLowerCase().trim(),
    s = statusFilter.value;
  const rows = invoices.filter(
    (i) =>
      (!q ||
        (i.number + ' ' + (customer(i.customerId) ? customer(i.customerId).name : '')).toLowerCase().includes(q)) &&
      (!s || i.status === s)
  );
  invoiceRows.innerHTML = rows.length
    ? rows
        .map(
          (i) =>
            `<tr class="hover:bg-slate-50"><td data-l="Invoice" class="px-5 py-4 font-medium">${esc(i.number)}</td><td data-l="Pelanggan" class="px-5 py-4">${esc(customer(i.customerId) ? customer(i.customerId).name : '-')}</td><td data-l="Objek" class="px-5 py-4 text-slate-500">${esc(i.objectType)} - ${esc(i.objectName)}</td><td data-l="Total" class="px-5 py-4 font-semibold">${rupiah(i.total)}</td><td data-l="Status" class="px-5 py-4">${badge(i.status)}</td><td class="px-5 py-4"><div class="flex justify-end gap-2"><button onclick="openDetail(${i.id})" class="rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold">Buka</button><button onclick="editInvoice(${i.id})" class="rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold">Edit</button><button onclick="deleteInvoice(${i.id})" class="rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600">Hapus</button></div></td></tr>`
        )
        .join('')
    : `<tr><td colspan="6" class="px-5 py-8 text-center text-sm text-slate-400">Tidak ada invoice yang cocok.</td></tr>`;
}

function openDetail(id) {
  const i = invoices.find((x) => x.id === id);
  if (!i) {
    toast('Invoice tidak ditemukan.');
    navigate('invoices');
    return;
  }
  currentInvoiceId = i.id;
  const c = customer(i.customerId);
  navigate('invoice-detail');
  detailPublishBtn.classList.toggle('hidden', i.status !== 'DRAFT');
  detailNumberTop.textContent = i.number;
  pNumber.textContent = i.number;
  pDate.textContent = new Date(i.date).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
  pStatus.innerHTML = badge(i.status);
  renderStatusButton();
  closeMenu();
  pCustomer.textContent = c ? c.name : '-';
  pPhone.textContent = c ? c.phone : '-';
  pAddress.textContent = c && c.address ? c.address : '-';
  pObject.textContent = `${i.objectType} - ${i.objectName}`;
  pDescription.textContent = i.description || '-';
  pItems.innerHTML = i.items
    .map(
      (x) =>
        `<tr><td class="py-3">${esc(x.description)}</td><td class="py-3 text-right">${x.qty}</td><td class="py-3 text-right">${rupiah(x.price)}</td><td class="py-3 text-right font-medium">${rupiah(x.qty * x.price)}</td></tr>`
    )
    .join('');
  const subtotal = i.items.reduce((a, x) => a + x.qty * x.price, 0),
    remaining = Math.max(0, i.total - i.paid);
  pSubtotal.textContent = rupiah(subtotal);
  pDiscount.textContent = rupiah(i.discount);
  pTotal.textContent = rupiah(i.total);
  pPaid.textContent = rupiah(i.paid);
  pRemaining.textContent = rupiah(remaining);
  pNotes.textContent = i.notes || '-';
  sideStatus.innerHTML = badge(i.status);
  sideTotal.textContent = rupiah(i.total);
  sideRemaining.textContent = rupiah(remaining);
  paymentProgress.style.width = Math.min(100, i.total ? (i.paid / i.total) * 100 : 0) + '%';
  paymentHistory.innerHTML = i.payments.length
    ? i.payments
        .map((p, idx) => ({ p, idx }))
        .reverse()
        .map(
          (o) =>
            `<div class="rounded-xl bg-slate-50 p-3"><div class="flex items-start justify-between gap-2"><div><div class="text-sm font-semibold">${rupiah(o.p.amount)}</div><div class="mt-1 text-xs text-slate-400">${new Date(o.p.date).toLocaleDateString('id-ID')} - ${esc(label(METHOD_LABEL, o.p.method))} - ${esc(o.p.notes || 'Pembayaran')}</div></div><button onclick="deletePayment(${o.idx})" title="Hapus pembayaran" class="rounded-lg px-2 py-1 text-xs font-semibold text-rose-500 hover:bg-rose-50">Hapus</button></div></div>`
        )
        .join('')
    : `<div class="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">Belum ada pembayaran.</div>`;
  renderCollectSummary(i);
}
function deletePayment(idx) {
  const i = current();
  if (!i) return;
  const p = i.payments[idx];
  if (!p) return;
  if (!confirm(`Hapus pembayaran ${rupiah(p.amount)}?`)) return;
  i.payments.splice(idx, 1);
  i.paid = Math.max(0, i.paid - p.amount);
  i.status = syncStatus(i);
  save();
  openDetail(i.id);
  renderAll();
  toast('Pembayaran dihapus.');
}
function openModal(id) {
  document.getElementById(id).classList.add('open');
  document.body.style.overflow = 'hidden';
}
function closeModal(id) {
  document.getElementById(id).classList.remove('open');
  if (!document.querySelector('.modal.open')) document.body.style.overflow = '';
}
function toast(x) {
  toastEl = document.getElementById('toast');
  toastEl.textContent = x;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2300);
}
function closeAllModals() {
  document.querySelectorAll('.modal').forEach((x) => x.classList.remove('open'));
}

/* ---------- 6. Navigasi halaman ---------- */
function navigate(page) {
  document.querySelectorAll('.page').forEach((x) => x.classList.remove('active'));
  document.getElementById('page-' + page).classList.add('active');
  document.querySelectorAll('.nav-btn').forEach((x) => x.classList.toggle('nav-active', x.dataset.page === page));
  document.querySelectorAll('.mob-btn').forEach((x) => {
    const on = x.dataset.mob === page;
    x.classList.toggle('text-indigo-600', on);
    x.classList.toggle('text-slate-500', !on);
  });
  closeDetailMenu();
  const m = {
    dashboard: ['Overview', 'Dashboard'],
    customers: ['Database', 'Pelanggan'],
    invoices: ['Keuangan & pekerjaan', 'Invoice'],
    collections: ['Tindak lanjut tagihan', 'Penagihan'],
    settings: ['System', 'Pengaturan'],
    'invoice-detail': ['Invoice', 'Detail Invoice'],
  }[page];
  pageEyebrow.textContent = m[0];
  pageTitle.textContent = m[1];
  sidebar.classList.remove('open');
  sidebarOverlay.classList.remove('open');
}

document.querySelectorAll('[data-page]').forEach((x) => (x.onclick = () => navigate(x.dataset.page)));
openSidebar.onclick = () => {
  sidebar.classList.add('open');
  sidebarOverlay.classList.add('open');
};
closeSidebar.onclick = () => navigate('dashboard');
sidebarOverlay.onclick = () => navigate('dashboard');
document.getElementById('backInvoices').onclick = () => navigate('invoices');

/* ---------- 7. Pelanggan ---------- */
addCustomer.onclick = () => openCustomerModal();
function openCustomerModal(id) {
  editingCustomerId = id == null ? null : Number(id);
  const c = editingCustomerId == null ? null : customer(editingCustomerId);
  if (editingCustomerId != null && !c) {
    toast('Pelanggan tidak ditemukan.');
    editingCustomerId = null;
    return;
  }
  customerModalTitle.textContent = c ? 'Edit pelanggan' : 'Tambah pelanggan';
  customerModalHint.textContent = c ? 'Perbarui data pelanggan ini.' : 'Data pelanggan untuk invoice.';
  newName.value = c ? c.name : '';
  newPhone.value = c ? c.phone : '';
  newAddress.value = c && c.address ? c.address : '';
  openModal('customerModal');
  setTimeout(() => newName.focus(), 50);
}
function editCustomer(id) {
  openCustomerModal(id);
}
function deleteCustomer(id) {
  const c = customer(id);
  if (!c) return;
  const n = countInvoices(id);
  if (n && !confirm(`${c.name} memiliki ${n} invoice. Hapus pelanggan beserta seluruh invoice-nya?`)) return;
  if (!n && !confirm(`Hapus pelanggan ${c.name}?`)) return;
  const removed = invoices.filter((i) => Number(i.customerId) === Number(id)).map((i) => i.id);
  invoices = invoices.filter((i) => Number(i.customerId) !== Number(id));
  customers = customers.filter((x) => x.id !== id);
  if (removed.indexOf(currentInvoiceId) !== -1) {
    currentInvoiceId = null;
    if (document.getElementById('page-invoice-detail').classList.contains('active')) navigate('invoices');
  }
  save();
  renderAll();
  toast('Pelanggan dihapus.');
}
customerForm.onsubmit = (e) => {
  e.preventDefault();
  const name = newName.value.trim(),
    phone = newPhone.value.trim(),
    address = newAddress.value.trim();
  if (!name || !phone) {
    toast('Nama dan nomor telepon wajib diisi.');
    return;
  }
  if (editingCustomerId == null) {
    customers.push({ id: nextCustomerId++, name, phone, address });
  } else {
    const c = customer(editingCustomerId);
    if (!c) {
      toast('Pelanggan tidak ditemukan.');
      closeModal('customerModal');
      editingCustomerId = null;
      return;
    }
    c.name = name;
    c.phone = phone;
    c.address = address;
  }
  const wasEditing = editingCustomerId != null;
  closeModal('customerModal');
  e.target.reset();
  editingCustomerId = null;
  save();
  renderAll();
  if (currentInvoiceId) {
    const i = current();
    if (i && !customer(i.customerId)) {
      currentInvoiceId = null;
      navigate('invoices');
    }
  }
  if (wasEditing && currentInvoiceId) openDetail(currentInvoiceId);
  toast(wasEditing ? 'Pelanggan diperbarui.' : 'Pelanggan ditambahkan.');
};
customerSearch.oninput = renderCustomers;

/* ---------- 8. Invoice ---------- */
function fillCustomer(selected) {
  iCustomer.innerHTML =
    '<option value="">Pilih pelanggan</option>' +
    customers.map((c) => `<option value="${c.id}">${esc(c.name)} - ${esc(c.phone)}</option>`).join('');
  iCustomer.value = selected == null ? '' : String(selected);
}
function addItemRow(item) {
  const d = document.createElement('div');
  d.className = 'grid gap-2 sm:grid-cols-[1fr_80px_130px_32px]';
  d.innerHTML = `<input required placeholder="Deskripsi pekerjaan" value="${esc(item && item.description)}" class="item-desc rounded-lg border border-slate-200 px-3 py-2.5 text-sm"><input required type="number" min="1" value="${item && item.qty ? item.qty : 1}" class="item-qty rounded-lg border border-slate-200 px-3 py-2.5 text-sm"><input required type="number" min="0" value="${item && item.price ? item.price : 0}" class="item-price rounded-lg border border-slate-200 px-3 py-2.5 text-sm"><button type="button" class="remove rounded-lg text-slate-400">&#10005;</button>`;
  d.querySelectorAll('input').forEach((x) => (x.oninput = previewCreate));
  d.querySelector('.remove').onclick = () => {
    d.remove();
    previewCreate();
  };
  items.appendChild(d);
}
function previewCreate() {
  let s = 0;
  document
    .querySelectorAll('#items>div')
    .forEach((r) => (s += (+r.querySelector('.item-qty').value || 0) * (+r.querySelector('.item-price').value || 0)));
  iSubtotal.textContent = rupiah(s);
  iTotal.textContent = rupiah(Math.max(0, s - (+iDiscount.value || 0)));
}
/* Pakai getElementById: `addItem` bertabrakan dengan nama fungsi sehingga handler tidak pernah terpasang */
document.getElementById('addItem').onclick = () => addItemRow();
iDiscount.oninput = previewCreate;
function newInvoiceModal() {
  editingInvoiceId = null;
  invoiceModalTitle.textContent = 'Invoice baru';
  invoiceSubmitBtn.textContent = 'Buat Invoice';
  fillCustomer();
  iDate.value = today();
  iObjectType.value = '';
  iObjectName.value = '';
  iDescription.value = '';
  iDiscount.value = 0;
  items.innerHTML = '';
  addItemRow();
  previewCreate();
  openModal('invoiceModal');
}
function editInvoice(id) {
  const i = invoices.find((x) => x.id === id);
  if (!i) return;
  editingInvoiceId = i.id;
  invoiceModalTitle.textContent = 'Edit invoice ' + i.number;
  invoiceSubmitBtn.textContent = 'Simpan Perubahan';
  fillCustomer(i.customerId);
  iDate.value = i.date;
  iObjectType.value = i.objectType;
  iObjectName.value = i.objectName;
  iDescription.value = i.description || '';
  iDiscount.value = i.discount || 0;
  items.innerHTML = '';
  (i.items.length ? i.items : [{}]).forEach((it) => addItemRow(it));
  previewCreate();
  openModal('invoiceModal');
}
function deleteInvoice(id) {
  const i = invoices.find((x) => x.id === id);
  if (!i) return;
  if (!confirm(`Hapus invoice ${i.number}? Tindakan ini tidak dapat dibatalkan.`)) return;
  invoices = invoices.filter((x) => x.id !== id);
  if (currentInvoiceId === id) {
    currentInvoiceId = null;
    navigate('invoices');
  }
  save();
  renderAll();
  toast('Invoice dihapus.');
}
addInvoice.onclick = newInvoiceModal;
quickInvoice.onclick = newInvoiceModal;

invoiceForm.onsubmit = (e) => {
  e.preventDefault();
  const its = [...document.querySelectorAll('#items>div')]
    .map((r) => ({
      description: r.querySelector('.item-desc').value.trim(),
      qty: +r.querySelector('.item-qty').value,
      price: +r.querySelector('.item-price').value,
    }))
    .filter((x) => x.description || x.price);
  if (!iCustomer.value) {
    toast('Pilih pelanggan terlebih dahulu.');
    return;
  }
  if (!its.length) {
    toast('Tambahkan minimal satu item pekerjaan.');
    return;
  }
  const sub = its.reduce((a, x) => a + x.qty * x.price, 0),
    disc = +iDiscount.value || 0,
    d = iDate.value || today();
  if (editingInvoiceId != null) {
    const i = invoices.find((x) => x.id === editingInvoiceId);
    if (!i) return;
    i.number = nextNumberEdit(i, d);
    i.customerId = +iCustomer.value;
    i.date = d;
    i.objectType = iObjectType.value.trim();
    i.objectName = iObjectName.value.trim();
    i.description = iDescription.value.trim();
    i.items = its;
    i.discount = disc;
    i.total = Math.max(0, sub - disc);
    i.status = syncStatus(i);
    save();
    closeModal('invoiceModal');
    editingInvoiceId = null;
    renderAll();
    openDetail(i.id);
    toast('Perubahan invoice disimpan.');
    return;
  }
  const id = nextInvoiceId++,
    inv = {
      id,
      number: nextNumber(d),
      customerId: +iCustomer.value,
      date: d,
      objectType: iObjectType.value.trim(),
      objectName: iObjectName.value.trim(),
      description: iDescription.value.trim(),
      items: its,
      discount: disc,
      total: Math.max(0, sub - disc),
      paid: 0,
      status: 'DRAFT',
      notes: '',
      payments: [],
    };
  invoices.unshift(inv);
  save();
  closeModal('invoiceModal');
  renderAll();
  openDetail(id);
  toast('Invoice dibuat.');
  e.target.reset();
};
function nextNumberEdit(inv, date) {
  const pre =
    'RJP-' +
    String(date || '')
      .replace(/\D/g, '')
      .slice(2, 8) +
    '-';
  if (String(inv.number).indexOf(pre) === 0) return inv.number;
  const used = invoices
    .filter((x) => String(x.number).indexOf(pre) === 0)
    .map((x) => Number(String(x.number).slice(pre.length)) || 0);
  return pre + String(Math.max(0, ...used) + 1).padStart(3, '0');
}
function setStatus(next) {
  const i = current();
  if (!i) return;
  if (next === 'CANCELLED' && !confirm('Batalkan invoice ini? Invoice batal tidak masuk perhitungan outstanding.'))
    return;
  if (
    next === 'PAID' &&
    i.paid < i.total &&
    !confirm('Tandai invoice ini sebagai lunas meski pembayaran belum penuh? Riwayat pembayaran tidak berubah.')
  )
    return;
  i.status = next;
  save();
  openDetail(i.id);
  renderAll();
  toast('Status invoice: ' + label(STATUS_LABEL, next) + '.');
}

/* ---------- 9. Pembayaran ---------- */
function openPayment() {
  const i = current();
  if (!i) return;
  if (i.status === 'CANCELLED') {
    toast('Invoice sudah dibatalkan.');
    return;
  }
  const rem = Math.max(0, i.total - i.paid);
  if (rem <= 0) {
    toast('Invoice sudah lunas.');
    return;
  }
  paymentInvoiceLabel.textContent = i.number;
  paymentRemainingLabel.textContent = rupiah(rem);
  paymentAmount.value = rem;
  paymentDate.value = today();
  paymentNotes.value = '';
  openModal('paymentModal');
}
detailPaymentBtn.onclick = openPayment;
sideAddPayment.onclick = openPayment;
paymentForm.onsubmit = (e) => {
  e.preventDefault();
  const i = current();
  if (!i) return;
  const amount = +paymentAmount.value,
    rem = i.total - i.paid;
  if (amount <= 0 || amount > rem) {
    toast('Jumlah pembayaran melebihi sisa invoice.');
    return;
  }
  i.payments.push({ amount, method: paymentMethod.value, date: paymentDate.value, notes: paymentNotes.value });
  i.paid += amount;
  i.status = syncStatus(i);
  save();
  closeModal('paymentModal');
  openDetail(i.id);
  renderAll();
  toast('Pembayaran tersimpan.');
};

function publicInvoiceUrl(i) {
  return `${location.origin}/invoice/${encodeURIComponent(i.number)}`;
}
function waMessage(i, c) {
  const remaining = Math.max(0, i.total - i.paid);
  return `Halo ${c.name}, berikut invoice dari Rumah Jok Pontianak.%0A%0AInvoice: ${i.number}%0ATanggal: ${i.date}%0AObjek: ${i.objectType} - ${i.objectName}%0ATotal: ${rupiah(i.total)}%0ASudah dibayar: ${rupiah(i.paid)}%0ASisa: ${rupiah(remaining)}%0AStatus: ${label(STATUS_LABEL, i.status)}%0A%0ALihat invoice: ${publicInvoiceUrl(i)}%0A%0ATerima kasih.`;
}
function whatsapp() {
  const i = current();
  if (!i) return;
  const c = customer(i.customerId);
  if (!c) {
    toast('Pelanggan invoice ini tidak ditemukan.');
    return;
  }
  window.open(`https://wa.me/${String(c.phone).replace(/[^0-9]/g, '')}?text=${waMessage(i, c)}`, '_blank');
}
detailWaBtn.onclick = () => {
  closeDetailMenu();
  whatsapp();
};
detailShareBtn.onclick = () => {
  closeDetailMenu();
  shareLink();
};
detailPreviewBtn.onclick = () => {
  closeDetailMenu();
  document.getElementById('invoicePreview').scrollIntoView({ behavior: 'smooth', block: 'start' });
};
detailEditBtn.onclick = () => {
  closeDetailMenu();
  const i = current();
  if (i) editInvoice(i.id);
};
detailDeleteBtn.onclick = () => {
  closeDetailMenu();
  if (currentInvoiceId != null) deleteInvoice(currentInvoiceId);
};
/* ---------- 10. Menu tekan (status & aksi invoice) ---------- */
const STATUS_DOT = {
  DRAFT: 'bg-slate-400',
  ISSUED: 'bg-indigo-500',
  PARTIAL: 'bg-amber-500',
  PAID: 'bg-emerald-500',
  CANCELLED: 'bg-rose-500',
};
function renderStatusButton() {
  const i = current();
  if (!i) return;
  statusBtnLabel.textContent = label(STATUS_LABEL, i.status);
  statusDot.className = 'h-2.5 w-2.5 rounded-full ' + (STATUS_DOT[i.status] || 'bg-slate-400');
  statusMenu.querySelectorAll('[data-status]').forEach((b) => {
    const on = b.dataset.status === i.status;
    b.querySelector('.menu-check').classList.toggle('hidden', !on);
    b.classList.toggle('font-semibold', on);
  });
}
function toggleDetailMenu() {
  const open = detailMoreMenu.classList.contains('hidden');
  closeMenu();
  if (open) openMenu(detailMoreMenu, detailMoreBtn);
}
function closeDetailMenu() {
  closeMenu();
}
function toggleStatusMenu() {
  const open = statusMenu.classList.contains('hidden');
  closeMenu();
  if (open) openMenu(statusMenu, statusBtn);
}
/* Tata letak menu: ponsel memakai panel bawah (CSS), desktop dihitung manual. */
function positionMenu(menu, btn) {
  if (window.innerWidth <= 640) return;
  const w = Math.min(Number(menu.dataset.width) || 240, window.innerWidth - 24);
  menu.style.width = w + 'px';
  const r = btn.getBoundingClientRect();
  const h = menu.offsetHeight || 280;
  let left = r.left;
  if (left + w > window.innerWidth - 12) left = r.right - w;
  if (left < 12) left = 12;
  let top = r.bottom + 8;
  if (top + h > window.innerHeight - 12) top = r.top - h - 8; /* tidak muat di bawah: buka ke atas */
  if (top < 12) top = Math.min(12, window.innerHeight - h - 12); /* jepit agar selalu terlihat */
  menu.style.left = left + 'px';
  menu.style.top = top + 'px';
}
function openMenu(menu, btn) {
  if (activeMenu && activeMenu !== menu) closeMenu();
  activeMenu = menu;
  activeMenuBtn = btn;
  menu.classList.remove('hidden');
  positionMenu(menu, btn);
  btn.setAttribute('aria-expanded', 'true');
  document.body.classList.add('menu-open');
  menuScrim.classList.add('open');
}
function closeMenu() {
  if (!activeMenu) return;
  activeMenu.classList.add('hidden');
  if (activeMenuBtn) activeMenuBtn.setAttribute('aria-expanded', 'false');
  activeMenu.style.left = '';
  activeMenu.style.top = '';
  activeMenu = null;
  activeMenuBtn = null;
  document.body.classList.remove('menu-open');
  menuScrim.classList.remove('open');
}
let activeMenu = null,
  activeMenuBtn = null;
statusBtn.onclick = (e) => {
  e.stopPropagation();
  toggleStatusMenu();
};
statusMenu.onclick = (e) => e.stopPropagation();
statusMenu.querySelectorAll('[data-status]').forEach(
  (b) =>
    (b.onclick = () => {
      closeMenu();
      setStatus(b.dataset.status);
    })
);
detailMoreBtn.onclick = (e) => {
  e.stopPropagation();
  toggleDetailMenu();
};
detailMoreMenu.onclick = (e) => e.stopPropagation();
menuScrim.onclick = closeMenu;
window.addEventListener('resize', () => {
  if (activeMenu) positionMenu(activeMenu, activeMenuBtn);
});
window.addEventListener(
  'scroll',
  () => {
    if (activeMenu) positionMenu(activeMenu, activeMenuBtn);
  },
  { passive: true }
);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeMenu();
});
document.addEventListener('click', (e) => {
  if (activeMenu && !activeMenu.contains(e.target) && !(activeMenuBtn && activeMenuBtn.contains(e.target))) closeMenu();
});
searchBtnTop.onclick = () => {
  const on = ['invoices', 'collections'].indexOf(document.querySelector('.page.active').id.replace('page-', '')) !== -1;
  navigate(on ? 'collections' : 'invoices');
  setTimeout(() => {
    (on ? collectSearch : invoiceSearch).focus();
  }, 150);
};
dashNewInvoice.onclick = () => newInvoiceModal();
dashNewCustomer.onclick = () => {
  navigate('customers');
  openCustomerModal();
};
document.querySelectorAll('[data-mob]').forEach((x) => (x.onclick = () => navigate(x.dataset.mob)));
mobNewInvoice.onclick = () => newInvoiceModal();
function shareLink() {
  const i = current();
  if (!i) return;
  const url = publicInvoiceUrl(i);
  if (url.indexOf('file://') === 0) {
    toast('Link publik hanya aktif setelah di-hosting.');
    return;
  }
  navigator.clipboard
    .writeText(url)
    .then(() => toast('Link invoice disalin.'))
    .catch(() => {
      prompt('Salin link invoice:', url);
    });
}
sideWa.onclick = shareLink;

/* ---------- 11. Penagihan ---------- */
collectSearch.oninput = renderCollections;
collectFilter.onchange = renderCollections;

function renderCollectSummary(i) {
  const c = lastCollection(i),
    pr = openPromise(i);
  collectSummary.innerHTML = c
    ? `Terakhir ditagih <strong>${new Date(c.date + 'T00:00:00').toLocaleDateString('id-ID')}</strong> via ${esc(label(CONTACT_LABEL, c.method))} (${esc(label(RESULT_LABEL, c.result))}).`
    : 'Belum pernah ditagih.';
  collectSummary.innerHTML += ' Total sudah ditagih ' + (i.collections || []).length + ' kali.';
  collectPromiseNote.innerHTML = pr
    ? `<span class="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">Janji bayar ${new Date(pr + 'T00:00:00').toLocaleDateString('id-ID')}</span>`
    : '';
  collectionHistory.innerHTML =
    i.collections && i.collections.length
      ? i.collections
          .slice()
          .reverse()
          .map((c2, idx) => ({ c2, idx }))
          .map(
            (o) =>
              `<div class="rounded-xl bg-slate-50 p-3"><div class="flex items-start justify-between gap-2"><div><div class="text-xs font-semibold text-slate-700">${new Date(o.c2.date + 'T00:00:00').toLocaleDateString('id-ID')} - ${esc(label(CONTACT_LABEL, o.c2.method))} - ${esc(label(RESULT_LABEL, o.c2.result))}</div><div class="mt-1 text-xs text-slate-400">${esc(o.c2.note || 'Tidak ada catatan')}</div>${o.c2.promiseDate ? `<div class="mt-1 text-xs font-semibold text-emerald-700">Janji bayar ${new Date(o.c2.promiseDate + 'T00:00:00').toLocaleDateString('id-ID')}</div>` : ''}</div><button onclick="deleteCollection(${i.collections.length - 1 - o.idx})" class="rounded-lg px-2 py-1 text-xs font-semibold text-rose-500 hover:bg-rose-50">Hapus</button></div></div>`
          )
          .join('')
      : `<div class="rounded-xl border border-dashed border-slate-200 p-3 text-center text-xs text-slate-400">Belum ada riwayat penagihan.</div>`;
}
function deleteCollection(idx) {
  const i = current();
  if (!i || !i.collections || !i.collections[idx]) return;
  if (!confirm('Hapus catatan penagihan ini?')) return;
  i.collections.splice(idx, 1);
  save();
  openDetail(i.id);
  renderAll();
  toast('Catatan penagihan dihapus.');
}
let collectingInvoiceId = null;
function openCollectModal(id) {
  const i = id == null ? current() : invoices.find((x) => x.id === id);
  if (!i) {
    toast('Invoice tidak ditemukan.');
    return;
  }
  if (i.total - i.paid <= 0) {
    toast('Invoice sudah lunas.');
    return;
  }
  collectingInvoiceId = i.id;
  collectInvoiceLabel.textContent = `${i.number} - ${customer(i.customerId) ? customer(i.customerId).name : '-'} - sisa ${rupiah(Math.max(0, i.total - i.paid))}`;
  collectTone.value = defaultTone(i);
  collectMethod.value = 'WHATSAPP';
  collectResult.value = 'MENUNGGU';
  collectPromise.value = '';
  collectNote.value = '';
  collectMessage.value = buildCollectMessage(i, collectTone.value);
  openModal('collectModal');
}
collectTone.onchange = () => {
  const i = invoices.find((x) => x.id === collectingInvoiceId);
  if (i) collectMessage.value = buildCollectMessage(i, collectTone.value);
};
function logCollection(i, method, result, note, promiseDate) {
  i.collections = i.collections || [];
  i.collections.push({ date: today(), method, result, note, promiseDate: promiseDate || '' });
  save();
}
function afterCollect(i, msg) {
  closeModal('collectModal');
  openDetail(i.id);
  renderAll();
  toast(msg);
}
collectLogBtn.onclick = () => {
  const i = invoices.find((x) => x.id === collectingInvoiceId);
  if (!i) return;
  logCollection(i, collectMethod.value, collectResult.value, collectNote.value, collectPromise.value);
  afterCollect(i, 'Penagihan dicatat.');
};
collectCopyBtn.onclick = () => {
  const t = collectMessage.value.replace(/%0A/g, '\n');
  navigator.clipboard
    .writeText(t)
    .then(() => toast('Pesan disalin.'))
    .catch(() => prompt('Salin pesan:', t));
};
collectWaBtn.onclick = () => {
  const i = invoices.find((x) => x.id === collectingInvoiceId);
  if (!i) return;
  const c = customer(i.customerId);
  logCollection(i, collectMethod.value || 'WHATSAPP', collectResult.value, collectNote.value, collectPromise.value);
  if (c && String(c.phone).replace(/[^0-9]/g, '')) {
    const phone = String(c.phone).replace(/[^0-9]/g, '');
    window.open(`https://wa.me/${phone}?text=${collectMessage.value}`, '_blank');
    afterCollect(i, 'Penagihan dicatat & WhatsApp dibuka.');
  } else {
    afterCollect(i, 'Nomor telepon pelanggan tidak ada - penagihan tetap dicatat.');
  }
};
function copyCollectList() {
  const rows = invoices
    .filter((i) => overdue(i))
    .slice()
    .sort(collectSort);
  if (!rows.length) {
    toast('Tidak ada tagihan terbuka.');
    return;
  }
  const txt = rows
    .map((i) => {
      const c = customer(i.customerId);
      return `${i.number} | ${c ? c.name : '-'} | ${c ? c.phone : '-'} | sisa ${rupiah(Math.max(0, i.total - i.paid))} | ${ageDays(i)} hari`;
    })
    .join('\n');
  navigator.clipboard
    .writeText(txt)
    .then(() => toast(rows.length + ' tagihan disalin.'))
    .catch(() => prompt('Daftar tagihan:', txt));
}
collectExport.onclick = copyCollectList;
detailCollectBtn.onclick = () => openCollectModal(currentInvoiceId);
sideCollectBtn.onclick = () => openCollectModal(currentInvoiceId);
statOutstandingCard.onclick = () => navigate('collections');

/* ---------- 12. Aksi lain & inisialisasi ---------- */
function publishInvoice(id) {
  const i = id == null ? current() : invoices.find((x) => x.id === id);
  if (!i) {
    toast('Invoice tidak ditemukan.');
    return;
  }
  if (i.status !== 'DRAFT') {
    toast('Invoice sudah berstatus ' + label(STATUS_LABEL, i.status) + '.');
    return;
  }
  i.status = syncStatus({ ...i, status: 'ISSUED' });
  save();
  if (currentInvoiceId === i.id) openDetail(i.id);
  renderAll();
  toast('Invoice ' + i.number + ' diterbitkan dan masuk daftar tagihan.');
}
detailPublishBtn.onclick = () => publishInvoice(currentInvoiceId);
function printPdf() {
  hidePaymentModal();
  setTimeout(() => window.print(), 80);
}
function hidePaymentModal() {
  const m = document.getElementById('paymentModal');
  m.classList.remove('open');
  if (!document.querySelector('.modal.open')) document.body.style.overflow = '';
}
detailPdfBtn.onclick = printPdf;
sidePdf.onclick = printPdf;
detailCollectBtn.onclick = () => openCollectModal(currentInvoiceId);
resetDemo.onclick = () => {
  if (!confirm('Kembalikan semua data ke contoh awal? Perubahan Anda akan hilang.')) return;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (err) {}
  customers = clone(SEED_CUSTOMERS);
  invoices = clone(SEED_INVOICES);
  nextCustomerId = 5;
  nextInvoiceId = 5;
  currentInvoiceId = null;
  save();
  navigate('dashboard');
  renderAll();
  toast('Data demo dikembalikan.');
};
document.querySelectorAll('[data-close]').forEach((x) => (x.onclick = () => closeModal(x.dataset.close)));
document.querySelectorAll('.modal').forEach(
  (x) =>
    (x.onclick = (e) => {
      if (e.target === x) closeModal(x.id);
    })
);
window.addEventListener('beforeprint', hidePaymentModal);
window.addEventListener('storage', (e) => {
  if (e.key === STORAGE_KEY) location.reload();
});
invoiceSearch.oninput = renderInvoices;
statusFilter.onchange = renderInvoices;

/* Mulai dalam keadaan terkunci sampai sesi diperiksa, supaya data tidak sempat terlihat. */
document.body.classList.add('locked');
renderAll();
initAuth();
