// app.js — PDF Gallery: rak, cari, bintang, kategori, tanggal, pilih banyak, seret untuk mengurutkan, sampah.
import * as DB from './store.js';
import { zip, ZIP_MAX } from './zip.js';
import { openPdf, closePdf, cover, texts } from './pdf.js';
import * as VW from './viewer.js';
import { $, $$, esc, ic, clamp, uid, num, fmtSize, fmtDate, dayKey, fromDay, monthName, baseName, fileName, saveBlob, toast, dialog, ask, prompt_, menu, closeMenu } from './util.js';

/* ---------- keadaan ---------- */
const COLORS = ['#2f7fd6', '#e5483a', '#e0a526', '#2c9c66', '#8a5bd1', '#e2702a', '#1a9aa5', '#d6488f', '#6d7b74', '#7a4b2a'];
const NAMES = ['Biru', 'Merah', 'Kuning', 'Hijau', 'Ungu', 'Jingga', 'Toska', 'Merah muda', 'Abu-abu', 'Cokelat'];
const SORTS = { manual: 'Urutan saya', new: 'Tanggal terbaru', old: 'Tanggal terlama', name: 'Nama A–Z', size: 'Ukuran terbesar', read: 'Terakhir dibuka' };
const SIZES = { s: ['Kecil', 112, 148], m: ['Sedang', 150, 198], l: ['Besar', 200, 262] };
let docs = new Map(), cats = new Map(), reads = new Map(), text = new Map(), here = new Set();
const thumbs = new Map();       // id → URL sampul
const cfg = Object.assign({ sort: 'manual', view: 'rak', size: 'm', theme: 'auto' }, (() => { try { return JSON.parse(localStorage.getItem('pdfgallery.set')) || {}; } catch { return {}; } })());
if (!SORTS[cfg.sort]) cfg.sort = 'manual'; if (!SIZES[cfg.size]) cfg.size = 'm';
const saveCfg = () => { try { localStorage.setItem('pdfgallery.set', JSON.stringify(cfg)); } catch { } };
let nav = 'all', date = null, q = '', sel = new Set(), picking = false, last = null, shown = [], hits = new Map();
const isPhone = () => innerWidth < 760;
const live = () => [...docs.values()].filter(d => !d.trash);
const catList = () => [...cats.values()].sort((a, b) => a.ord - b.ord);
const chan = 'BroadcastChannel' in self ? new BroadcastChannel('pdfgallery') : null;
const tell = () => chan && chan.postMessage(1);

async function load() {
  const [d, c, r, t, h] = await Promise.all([DB.all('docs'), DB.all('cats'), DB.all('reads'), DB.all('text'), DB.hereIds()]);
  docs = new Map(d.map(x => [x.id, x])); cats = new Map(c.map(x => [x.id, x])); reads = new Map(r.map(x => [x.id, x])); here = h;
  text = new Map(t.map(x => [x.id, x.p.map(s => s.toLowerCase())]));
  for (const id of sel) if (!docs.has(id)) sel.delete(id);
  const need = d.filter(x => !thumbs.has(x.id));
  await Promise.all(need.map(async x => { const b = await DB.get('thumbs', x.id); if (b) thumbs.set(x.id, URL.createObjectURL(b)); }));
  for (const [id, u] of thumbs) if (!docs.has(id)) { URL.revokeObjectURL(u); thumbs.delete(id); }
}
let reT = 0;
const reload = () => { clearTimeout(reT); reT = setTimeout(async () => { if (drag) return reload(); try { await load(); render(); const v = VW.viewing(); if (v) docs.has(v) ? VW.refreshDoc(docs.get(v)) : closeDoc(); } catch (e) { console.warn(e); } }, 250); };

async function save(list) {
  list = [].concat(list);
  try { await DB.putMany('docs', list); } catch (e) { console.warn(e); toast('Perubahan gagal disimpan. ' + (full(e) ? 'Penyimpanan perangkat penuh.' : 'Coba lagi.')); await load(); render(); return false; }
  for (const d of list) { docs.set(d.id, d); VW.refreshDoc(d); }
  tell(); render(); return true;
}
const patch = (ids, f) => save([].concat(ids).map(id => docs.get(id)).filter(Boolean).map(d => Object.assign({}, d, typeof f === 'function' ? f(d) : f)));
const full = e => /quota/i.test((e && e.name || '') + (e && e.message || '')) || /penuh/.test(e && e.message || '');

/* ---------- saring dan urut ---------- */
const DATES = { today: 'Hari ini', d7: '7 hari terakhir', d30: '30 hari terakhir', year: 'Tahun ini' };
function inDate(d) {
  if (!date) return true;
  const k = dayKey(d.date), now = new Date();
  if (date.m) return k.startsWith(date.m);
  if (date.p === 'today') return k === dayKey(now);
  if (date.p === 'year') return k.startsWith(now.getFullYear() + '-');
  if (date.p) return k >= dayKey(Date.now() - (date.p === 'd7' ? 6 : 29) * 864e5) && k <= dayKey(now);
  return (!date.a || k >= date.a) && (!date.b || k <= date.b);
}
const dateLabel = () => !date ? 'Tanggal' : date.m ? monthName(date.m) : date.p ? DATES[date.p] : (date.a ? fmtDate(fromDay(date.a)) : 'Awal') + ' – ' + (date.b ? fmtDate(fromDay(date.b)) : 'sekarang');
const readAt = d => (reads.get(d.id) || {}).at || 0;
const CMP = { manual: (a, b) => a.ord - b.ord || b.added - a.added, new: (a, b) => b.date - a.date || b.added - a.added, old: (a, b) => a.date - b.date || a.added - b.added, name: (a, b) => a.name.localeCompare(b.name, 'id', { numeric: true, sensitivity: 'base' }), size: (a, b) => b.size - a.size, read: (a, b) => readAt(b) - readAt(a) };
const sortNow = () => nav === 'trash' ? (a, b) => b.trash - a.trash : nav === 'recent' ? CMP.read : CMP[cfg.sort];
const canOrder = () => cfg.sort === 'manual' && nav !== 'trash' && nav !== 'recent';
function inNav(d) {
  if (nav === 'trash') return !!d.trash;
  if (d.trash) return false;
  if (nav === 'star') return !!d.star; if (nav === 'recent') return !!readAt(d); if (nav === 'nocat') return !cats.has(d.cat);
  return nav.startsWith('c:') ? d.cat === nav.slice(2) : true;
}
function compute() {
  hits = new Map();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), phrase = q.trim().toLowerCase();
  shown = [...docs.values()].filter(d => {
    if (!inNav(d) || !inDate(d)) return false;
    if (!words.length) return true;
    const meta = (d.name + ' ' + (d.note || '') + ' ' + ((cats.get(d.cat) || {}).name || '')).toLowerCase();
    if (words.every(w => meta.includes(w))) return true;
    const p = text.get(d.id) || [];
    let n = p.findIndex(t => t.includes(phrase)), w = phrase;
    if (n < 0) { n = p.findIndex(t => words.every(x => t.includes(x))); w = words[0]; }
    if (n < 0) return false;
    const t = p[n], at = t.indexOf(w), a = at < 16 ? 0 : t.indexOf(' ', at - 16) + 1;
    hits.set(d.id, { page: n + 1, w, pre: (a ? '…' : '') + t.slice(a, at), post: t.slice(at + w.length, at + w.length + 40) + '…' });
    return true;
  }).sort(sortNow());
}

/* ---------- tampilan ---------- */
const navTitle = () => nav === 'all' ? 'Semua dokumen' : nav === 'star' ? 'Berbintang' : nav === 'recent' ? 'Terakhir dibuka' : nav === 'nocat' ? 'Tanpa kategori' : nav === 'trash' ? 'Sampah' : (cats.get(nav.slice(2)) || { name: 'Kategori' }).name;
function render() {
  if (nav.startsWith('c:') && !cats.has(nav.slice(2))) nav = 'all';
  compute(); renderNav(); renderBar(); renderHead(); renderGrid(); renderPicks(); renderFoot();
}
function renderNav() {
  const L = live(), n = { all: L.length, star: L.filter(d => d.star).length, trash: docs.size - L.length, nocat: L.filter(d => !cats.has(d.cat)).length };
  const item = (id, icon, t, c, extra = '') => `<button type="button" class="nv${nav === id ? ' on' : ''}" data-nav="${esc(id)}"${nav === id ? ' aria-current="page"' : ''}>${icon}<span>${esc(t)}</span><small>${c ? num(c) : ''}</small></button>${extra}`;
  const months = new Map(); for (const d of L) { const k = dayKey(d.date).slice(0, 7); months.set(k, (months.get(k) || 0) + 1); }
  const ms = [...months].sort((a, b) => a[0] < b[0] ? 1 : -1), few = ms.slice(0, 6);
  if (date && date.m && months.has(date.m) && !few.some(m => m[0] === date.m)) few.push([date.m, months.get(date.m)]);
  $('#nav').innerHTML = item('all', ic('shelf'), 'Semua', n.all) + item('star', ic('star'), 'Berbintang', n.star) + item('recent', ic('clock'), 'Terakhir dibuka', 0) +
    `<h3>Kategori<button type="button" class="ib sm" data-newcat aria-label="Tambah kategori" title="Tambah kategori">${ic('plus')}</button></h3>` +
    catList().map(c => `<div class="nvw">${item('c:' + c.id, `<i class="dot" style="--c:${esc(c.color)}"></i>`, c.name, L.filter(d => d.cat === c.id).length)}<button type="button" class="ib sm" data-cat="${esc(c.id)}" aria-label="Atur kategori ${esc(c.name)}">${ic('more')}</button></div>`).join('') +
    (cats.size ? item('nocat', '<i class="dot none"></i>', 'Tanpa kategori', n.nocat) : '<p class="hint">Buat kategori, lalu seret dokumen ke sini.</p>') +
    (ms.length ? '<h3>Tanggal</h3>' + few.map(([k, c]) => `<button type="button" class="nv${date && date.m === k ? ' on' : ''}" data-month="${k}"><span>${esc(monthName(k))}</span><small>${num(c)}</small></button>`).join('') + (ms.length > few.length ? `<button type="button" class="nv dim" data-moredate><span>Tanggal lain</span><small></small></button>` : '') : '') +
    '<hr>' + item('trash', ic('trash'), 'Sampah', n.trash);
}
function renderBar() {
  const set = (id, icon, t, on) => { const b = $(id); b.innerHTML = ic(icon) + `<span>${esc(t)}</span>`; b.title = t; b.setAttribute('aria-label', t); b.classList.toggle('on', !!on); };
  set('#bdate', 'cal', dateLabel(), date); set('#bsort', 'sort', SORTS[cfg.sort], cfg.sort !== 'manual'); set('#bview', cfg.view === 'daftar' ? 'list' : 'grid', 'Tampilan');
  set('#bpick', 'pick', picking ? 'Selesai' : 'Pilih', picking);
}
function renderHead() {
  const size = shown.reduce((a, d) => a + d.size, 0);
  const chip = (t, k) => `<button type="button" class="chip" data-clear="${k}" aria-label="Hapus saringan ${esc(t)}">${esc(t)}${ic('x')}</button>`;
  $('#head').innerHTML = `<h1>${esc(navTitle())}</h1><p>${shown.length ? num(shown.length) + ' dokumen, ' + fmtSize(size) : ''}</p>${q ? chip('“' + q + '”', 'q') : ''}${date ? chip(dateLabel(), 'date') : ''}` +
    (nav === 'trash' && shown.length ? `<span class="sp"></span><button type="button" class="btn sm bad" data-purge>Kosongkan Sampah</button>` : '');
}
const els = new Map();
function cardHtml(d) {
  const c = cats.get(d.cat), t = thumbs.get(d.id), h = hits.get(d.id), away = !here.has(d.id);
  const meta = [d.pages ? num(d.pages) + ' hal' : '', fmtSize(d.size), fmtDate(nav === 'trash' ? d.trash : d.date)].filter(Boolean);
  return `<div class="stand"><div class="cover${t ? '' : ' none'}" style="--c:${c ? esc(c.color) : 'transparent'}">${t ? `<img src="${t}" alt="" draggable="false">` : `<span>${ic(d.lock ? 'lock' : 'pages')}PDF</span>`}</div>
    <button type="button" class="chk" data-a="check" role="checkbox" aria-checked="${sel.has(d.id)}" aria-label="Pilih ${esc(d.name)}">${ic('check')}</button>
    ${away ? `<i class="away" title="${d.big ? 'File besar, hanya ada di perangkat tempat diunggah' : 'Belum diunduh ke perangkat ini'}">${ic(d.big ? 'device' : 'cloud')}</i>` : ''}</div>
    <div class="lab"><b title="${esc(d.name)}">${esc(d.name)}</b><small${h ? ' class="hit2"' : ''}>${h ? `Hal. ${h.page}: ${esc(h.pre)}<mark>${esc(h.w)}</mark>${esc(h.post)}` : meta.map(m => `<span>${esc(m)}</span>`).join('')}</small>${c ? `<em style="--c:${esc(c.color)}"><i class="dot" style="--c:${esc(c.color)}"></i>${esc(c.name)}</em>` : '<em></em>'}</div>
    ${nav === 'trash' ? '' : `<button type="button" class="str${d.star ? ' on' : ''}" data-a="star" aria-pressed="${!!d.star}" aria-label="${d.star ? 'Hapus bintang' : 'Beri bintang'}">${ic('star')}</button>`}
    <button type="button" class="mor" data-a="more" aria-label="Menu ${esc(d.name)}">${ic('more')}</button>`;
}
function renderGrid() {
  const g = $('#grid'), [, w, h] = SIZES[cfg.size]; g.className = cfg.view === 'daftar' ? 'daftar' : 'rak'; g.style.setProperty('--w', (isPhone() ? Math.min(w, cfg.size === 'l' ? 160 : cfg.size === 'm' ? 106 : 84) : w) + 'px'); g.style.setProperty('--h', (isPhone() ? ({ s: 112, m: 142, l: 210 })[cfg.size] : h) + 'px');
  g.classList.toggle('picking', picking || sel.size > 0); g.classList.toggle('order', canOrder());
  const keep = new Set(shown.map(d => d.id));
  for (const [id, e] of els) if (!keep.has(id)) { e.remove(); els.delete(id); }
  shown.forEach((d, i) => {
    let e = els.get(d.id); const html = cardHtml(d);
    if (!e) { e = document.createElement('div'); e.className = 'card'; e.dataset.id = d.id; e.tabIndex = 0; e.setAttribute('role', 'group'); els.set(d.id, e); }
    if (e._h !== html) { const f = e.contains(document.activeElement) && document.activeElement.dataset.a; e.innerHTML = html; e._h = html; if (f) $(`[data-a=${f}]`, e)?.focus({ preventScroll: true }); }
    e.setAttribute('aria-label', d.name); e.classList.toggle('sel', sel.has(d.id));
    if (g.children[i] !== e) g.insertBefore(e, g.children[i] || null);
  });
  const em = $('#empty'); em.hidden = shown.length > 0;
  if (!shown.length) em.innerHTML = !live().length && nav !== 'trash'
    ? `<div class="hero"><svg viewBox="0 0 320 130" aria-hidden="true"><path class="l" d="M10 112h300v9H10z"/><path class="a" d="M40 40h52v72H40z"/><path class="b" d="M104 24h52v88h-52z"/><path class="d" d="M176 112V32h52v80" /><path class="c" d="m243 36 49-9 13 76-49 9z"/></svg><h2>Rak masih kosong</h2><p>Seret file PDF ke mana saja di layar ini, atau pilih dari perangkat. File langsung tersimpan di rak.</p><button type="button" class="btn main" data-add>${ic('plus')}Tambah PDF</button></div>`
    : `<p>${q || date ? 'Tidak ada dokumen yang cocok.' : nav === 'trash' ? 'Sampah kosong.' : nav === 'star' ? 'Belum ada yang berbintang. Tekan ikon bintang di dokumen mana pun.' : nav === 'recent' ? 'Dokumen yang Anda buka akan muncul di sini.' : 'Belum ada dokumen di sini. Seret dokumen dari rak ke nama kategori ini.'}</p>${q || date ? '<button type="button" class="btn" data-clear="all">Hapus saringan</button>' : ''}`;
}
function renderPicks() {
  const p = $('#picks'), on = picking || sel.size > 0; p.hidden = !on; document.body.classList.toggle('has-picks', on); if (!on) return;
  const n = sel.size, size = [...sel].reduce((a, id) => a + docs.get(id).size, 0), dis = n ? '' : ' disabled';
  const b = (a, i, t, c = '') => `<button type="button" class="pk ${c}" data-p="${a}" title="${t}"${dis}>${ic(i)}<span>${t}</span></button>`;
  p.innerHTML = `<div class="cnt"><b>${num(n)} dipilih</b><small>${n ? fmtSize(size) : 'Ketuk dokumen'}</small></div><button type="button" class="pk" data-p="all" title="Pilih semua">${ic('pick')}<span>${n && n === shown.length ? 'Batal semua' : 'Pilih semua'}</span></button><i class="sep"></i>` +
    (nav === 'trash' ? b('restore', 'undo', 'Pulihkan') + b('purge', 'trash', 'Hapus permanen', 'bad') : b('down', 'down', 'Unduh') + b('star', 'star', 'Bintang') + b('cat', 'tag', 'Kategori') + b('trash', 'trash', 'Hapus', 'bad')) +
    `<button type="button" class="ib" data-p="done" aria-label="Selesai memilih" title="Selesai (Esc)">${ic('x')}</button>`;
}
function renderFoot() {
  const A = window.AMATU, n = docs.size, size = [...docs.values()].reduce((a, d) => a + d.size, 0);
  let s = 'Tersimpan di perangkat ini';
  try { if (A && A.direct && !A.direct() && A.pending) s = A.pending() ? (navigator.onLine ? 'Mengirim ke akun…' : 'Menunggu internet untuk dikirim') : 'Tersimpan di akun Anda'; } catch { }
  const h = `<b>${n ? fmtSize(size) : ''}</b><span>${s}</span>`; const f = $('#foot'); if (f._h !== h) f.innerHTML = f._h = h;
}
setInterval(() => { if (!document.hidden) renderFoot(); }, 3000);

/* ---------- menyimpan file baru ---------- */
const isPdf = async f => { const s = new TextDecoder('latin1').decode(await f.slice(0, 1024).arrayBuffer()); return s.includes('%PDF-'); };
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function finger(f) {       // sidik isi, untuk mengenali file yang sama
  if (!crypto.subtle) return '';
  if (f.size <= DB.BIG_MIN) return hex(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()));
  const m = Math.floor(f.size / 2);
  return 'b' + f.size + '-' + hex(await crypto.subtle.digest('SHA-256', await new Blob([f.slice(0, 4e6), f.slice(m, m + 4e6), f.slice(-4e6)]).arrayBuffer()));
}
let queue = [], running = false, stat = null;
// Semua file disimpan dulu, sampul dan teksnya menyusul. Yang belum selesai saat halaman ditutup dilanjutkan pada kunjungan berikutnya.
const toLearn = []; let learning = false;
async function learnAll() {
  if (learning) return; learning = true;
  while (toLearn.length) {
    const d = docs.get(toLearn.shift()); if (!d) continue;
    try { const b = await DB.getFile(d); if (b) await learn(d, b); } catch (e) { console.warn('sampul', d.name, e); if (full(e)) { toast('Penyimpanan perangkat hampir penuh. Sebagian sampul belum dibuat.'); break; } }
  }
  learning = false;
}
const resume = () => { for (const d of docs.values()) if (here.has(d.id) && !d.lock && !d.bad && (!thumbs.has(d.id) || !text.has(d.id)) && Date.now() - d.added > 20000 && !toLearn.includes(d.id)) toLearn.push(d.id); if (!running) learnAll(); };
function addFiles(list, force) {
  list = [...list]; if (!list.length) return;
  const cat = nav.startsWith('c:') ? nav.slice(2) : '', star = nav === 'star';
  queue.push(...list.map(f => ({ f, cat, star, force })));
  if (!running) work();
  else stat.total += list.length;
}
async function work() {
  running = true; stat = { n: 0, total: queue.length, ok: 0, bad: [], dup: [], fail: [], base: Math.min(0, ...[...docs.values()].map(d => d.ord || 0)) - 2 };
  const box = $('#imp');
  if (nav === 'trash' || nav === 'recent') nav = 'all';
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
  let stop = false;
  while (queue.length) {
    const it = queue.shift(), f = it.f; stat.n++;
    box.hidden = false; box.innerHTML = `<i class="spin"></i><div><b>Menyimpan ${num(stat.n)} dari ${num(stat.total)}</b><span>${esc(f.name)}</span><i class="pb"><i style="width:${(stat.n - .5) / stat.total * 100}%"></i></i></div>`;
    try {
      if (!f.size || !await isPdf(f)) { stat.bad.push(f.name); continue; }
      const hash = await finger(f);
      if (!it.force && hash && live().some(d => d.hash === hash)) { stat.dup.push(it); continue; }
      const now = Date.now();   // kiriman baru di depan rak, sesuai urutan filenya
      const d = { id: uid(), name: baseName(f.name), size: f.size, pages: 0, hash, added: now, date: now, cat: cats.has(it.cat) ? it.cat : '', star: it.star ? 1 : 0, ord: stat.base + stat.n * .001, note: '', trash: 0 };
      if (f.size >= DB.BIG_MIN) d.big = 1;
      const blob = new Blob([f], { type: 'application/pdf' });
      await DB.addDoc(d, blob); docs.set(d.id, d); here.add(d.id); stat.ok++; tell(); render();
      toLearn.push(d.id);
    } catch (e) {
      console.warn(f.name, e); stat.fail.push(f.name);
      if (full(e)) { stop = true; stat.fail.push(...queue.map(x => x.f.name)); queue = []; }
    }
  }
  running = false; box.hidden = true; const s = stat; learnAll();
  const names = l => l.slice(0, 2).join(', ') + (l.length > 2 ? ` dan ${l.length - 2} lainnya` : '');
  const m = [];
  if (s.ok) m.push(`${num(s.ok)} dokumen tersimpan di rak.`);
  if (s.bad.length) m.push(`Dilewati karena bukan PDF: ${names(s.bad)}.`);
  if (s.fail.length) m.push(stop ? `Penyimpanan perangkat penuh, belum tersimpan: ${names(s.fail)}.` : `Gagal disimpan: ${names(s.fail)}.`);
  if (s.dup.length) m.push(`Sudah ada di rak: ${names(s.dup.map(x => x.f.name))}.`);
  if ([...docs.values()].some(d => d.big && d.added > Date.now() - 60000)) m.push('File di atas 50 MB hanya tersimpan di perangkat ini.');
  if (s.dup.length) toast(m.join(' '), ['Tetap simpan', () => { for (const x of s.dup) { queue.push(Object.assign(x, { force: true })); } if (!running) work(); }], 10000);
  else toast(m.join(' '), null, m.length > 1 || s.bad.length ? 7000 : 3200);
}
// sampul, jumlah halaman, dan teks untuk pencarian. Gagal di sini tidak membatalkan penyimpanan filenya.
async function learn(d, blob, open) {
  let pdf = open;
  try {
    pdf = pdf || await openPdf(blob);
    const up = { pages: pdf.numPages }; if (d.lock && !open) up.lock = 0;
    const b = await cover(pdf).catch(() => null);
    if (b) { await DB.put('thumbs', b, d.id); const old = thumbs.get(d.id); thumbs.set(d.id, URL.createObjectURL(b)); if (old) URL.revokeObjectURL(old); }
    if (docs.has(d.id)) await patch(d.id, up);
    const p = await texts(pdf).catch(() => []);
    if (docs.has(d.id)) { await DB.put('text', { id: d.id, p }); text.set(d.id, p.map(s => s.toLowerCase())); tell(); }
  } catch (e) {
    if (full(e)) throw e;
    if (docs.has(d.id)) await patch(d.id, e && e.name === 'PasswordException' ? { lock: 1 } : { bad: 1 });
  } finally { if (pdf && !open) closePdf(pdf); }
}

/* ---------- tindakan ---------- */
const star = ids => { ids = [].concat(ids); const on = !ids.every(id => docs.get(id).star); return patch(ids, { star: on ? 1 : 0 }); };
async function setCat(ids, cat) { ids = [].concat(ids); if (await patch(ids, { cat })) toast(`${ids.length > 1 ? num(ids.length) + ' dokumen' : '“' + docs.get(ids[0]).name + '”'} ${cat ? 'masuk kategori ' + cats.get(cat).name : 'dikeluarkan dari kategori'}.`); }
async function trash(ids) {
  ids = [].concat(ids); if (!ids.length) return;
  if (!await patch(ids, { trash: Date.now() })) return;
  ids.forEach(i => sel.delete(i)); if (!sel.size) picking = false; render();
  toast(`${ids.length > 1 ? num(ids.length) + ' dokumen' : '“' + docs.get(ids[0]).name + '”'} dipindah ke Sampah.`, ['Urungkan', () => patch(ids, { trash: 0 })]);
}
async function purge(ids) {
  const l = [].concat(ids).map(i => docs.get(i)).filter(Boolean); if (!l.length) return false;
  if (!await ask(l.length > 1 ? `Hapus permanen ${num(l.length)} dokumen?` : 'Hapus permanen dokumen ini?', `${l.length > 1 ? 'Semua file ini' : '“' + l[0].name + '”'} (${fmtSize(l.reduce((a, d) => a + d.size, 0))}) akan hilang dari semua perangkat dan tidak bisa dikembalikan.`, 'Hapus permanen', true)) return false;
  try { await DB.wipeDocs(l); } catch (e) { toast('Gagal menghapus. Coba lagi.'); return false; }
  l.forEach(d => { docs.delete(d.id); sel.delete(d.id); text.delete(d.id); }); if (!sel.size) picking = false; tell(); await load(); render(); toast(`${num(l.length)} dokumen dihapus permanen.`); return true;
}
function uniqueNames(list) { const used = new Set(); return list.map(d => { const f = fileName(d.name); let n = f, i = 2; while (used.has(n.toLowerCase())) n = f.replace(/\.pdf$/, ` (${i++}).pdf`); used.add(n.toLowerCase()); return n; }); }
async function filesOf(list) { const out = [], miss = []; for (const d of list) { const b = await DB.getFile(d); b ? out.push([d, b]) : miss.push(d); } return { out, miss }; }
async function download(ids, single) {
  const { out, miss } = await filesOf([].concat(ids).map(i => docs.get(i)).filter(Boolean));
  const lost = miss.length ? ` ${num(miss.length)} file belum ada di perangkat ini.` : '';
  if (!out.length) return toast('File belum ada di perangkat ini.' + (miss.some(d => !d.big) ? ' Tunggu sampai selesai diunduh dari akun.' : ''));
  const names = uniqueNames(out.map(x => x[0]));
  if (out.length === 1 || single) {
    for (const [i, [, b]] of out.entries()) { saveBlob(b, names[i]); if (out.length > 1) await new Promise(r => setTimeout(r, 450)); }
    return toast((out.length > 1 ? `${num(out.length)} file diunduh.` : `“${names[0]}” diunduh.`) + lost);
  }
  if (out.reduce((a, x) => a + x[1].size, 0) > ZIP_MAX) return toast('Pilihan ini lebih dari 4 GB. Unduh dalam beberapa bagian.');
  const box = $('#imp'); box.hidden = false;
  try {
    const z = await zip(out.map(([d, b], i) => ({ name: names[i], blob: b, date: d.date })), (i, n) => { box.innerHTML = `<i class="spin"></i><div><b>Menyiapkan ZIP</b><span>${num(i)} dari ${num(n)} file</span><i class="pb"><i style="width:${i / n * 100}%"></i></i></div>`; });
    saveBlob(z, `PDF Gallery ${dayKey(Date.now())} (${out.length} file).zip`); toast(`${num(out.length)} dokumen diunduh dalam satu ZIP.` + lost);
  } catch (e) { console.warn(e); toast('ZIP gagal dibuat. Coba pilih lebih sedikit file.'); }
  box.hidden = true;
}
const canShare = (() => { try { return !!navigator.canShare && navigator.canShare({ files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] }); } catch { return false; } })();
async function share(list) {
  const { out } = await filesOf(list); if (!out.length) return toast('File belum ada di perangkat ini.');
  const n = uniqueNames(out.map(x => x[0]));
  try { await navigator.share({ files: out.map(([, b], i) => new File([b], n[i], { type: 'application/pdf' })) }); } catch (e) { if (e && e.name !== 'AbortError') toast('Browser menolak membagikan file ini. Unduh dulu, lalu bagikan dari perangkat.'); }
}
async function print(d) {
  const w = /Safari\//.test(navigator.userAgent) && !/Chrom/.test(navigator.userAgent) || matchMedia('(hover: none)').matches ? open('', '_blank') : null;
  const b = await DB.getFile(d); if (!b) { w && w.close(); return toast('File belum ada di perangkat ini.'); }
  const u = URL.createObjectURL(new Blob([b], { type: 'application/pdf' }));
  if (w) { w.location = u; return; }
  $('#prn')?.remove(); const f = document.createElement('iframe'); f.id = 'prn'; f.style.cssText = 'position:fixed;width:1px;height:1px;right:0;bottom:0;border:0;opacity:0'; f.src = u;
  f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch { window.open(u, '_blank'); } }; document.body.append(f);
}
function info(d) {
  const opts = c => `<option value="">Tanpa kategori</option>${catList().map(x => `<option value="${esc(x.id)}"${x.id === c ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}<option value="+">Kategori baru…</option>`;
  const r = reads.get(d.id), D = dialog(`<form method="dialog"><h2>Info dokumen</h2>
    <label class="fld"><span>Nama</span><input name="name" value="${esc(d.name)}" maxlength="200" autocomplete="off" required></label>
    <div class="two"><label class="fld"><span>Kategori</span><select name="cat">${opts(d.cat)}</select></label><label class="fld"><span>Tanggal dokumen</span><input name="date" type="date" value="${dayKey(d.date)}" required></label></div>
    <label class="fld"><span>Catatan</span><textarea name="note" rows="3" maxlength="2000" placeholder="Ikut dicari di kolom pencarian">${esc(d.note || '')}</textarea></label>
    <dl><dt>Ukuran</dt><dd>${fmtSize(d.size)}</dd><dt>Halaman</dt><dd>${d.pages ? num(d.pages) : d.lock ? 'Dikunci kata sandi' : 'Tidak terbaca'}</dd><dt>Disimpan</dt><dd>${fmtDate(d.added)}</dd><dt>Terakhir dibuka</dt><dd>${r ? fmtDate(r.at) + (r.page > 1 ? ', halaman ' + r.page : '') : 'Belum pernah'}</dd>${d.big ? '<dt>Lokasi</dt><dd>Hanya di perangkat tempat diunggah (lebih dari 50 MB)</dd>' : ''}</dl>
    <div class="row end"><button type="button" class="btn" data-x>Batal</button><button class="btn main" value="ok">Simpan</button></div></form>`);
  const s = $('select', D); s.onchange = async () => { if (s.value !== '+') return; s.value = d.cat || ''; const c = await newCat(); if (c) { s.innerHTML = opts(c.id); } };
  D.addEventListener('close', () => { if (D.returnValue !== 'ok') return; const f = new FormData($('form', D)), day = f.get('date'); patch(d.id, x => ({ name: baseName(f.get('name')), cat: cats.has(f.get('cat')) ? f.get('cat') : '', note: f.get('note').trim(), date: day && day !== dayKey(x.date) ? fromDay(day) : x.date })); });
}

/* ---------- kategori ---------- */
const swatches = on => `<fieldset class="sw"><legend>Warna</legend>${COLORS.map((c, i) => `<label title="${NAMES[i]}"><input type="radio" name="color" value="${c}"${c === on ? ' checked' : ''} aria-label="${NAMES[i]}"><i style="--c:${c}"></i></label>`).join('')}</fieldset>`;
async function newCat() {
  const used = new Set([...cats.values()].map(c => c.color)), r = await prompt_('Kategori baru', { label: 'Nama kategori', ok: 'Buat', extra: swatches(COLORS.find(c => !used.has(c)) || COLORS[cats.size % COLORS.length]) });
  if (!r || !r.v) return null;
  const same = [...cats.values()].find(c => c.name.toLowerCase() === r.v.toLowerCase()); if (same) { toast(`Kategori ${same.name} sudah ada.`); return same; }
  const c = { id: uid(), name: r.v, color: r.form.get('color') || COLORS[0], ord: Math.max(0, ...[...cats.values()].map(x => x.ord)) + 1 };
  await DB.put('cats', c); cats.set(c.id, c); tell(); render(); return c;
}
async function editCat(c) {
  const r = await prompt_('Ubah kategori', { value: c.name, label: 'Nama kategori', extra: swatches(c.color) }); if (!r || !r.v) return;
  const n = { ...c, name: r.v, color: r.form.get('color') || c.color }; await DB.put('cats', n); cats.set(n.id, n); tell(); render();
}
async function delCat(c) {
  const l = [...docs.values()].filter(d => d.cat === c.id);
  if (!await ask(`Hapus kategori ${c.name}?`, l.length ? `${num(l.length)} dokumen di dalamnya tetap ada di rak, hanya tanpa kategori.` : 'Kategori ini kosong.', 'Hapus kategori', true)) return;
  if (l.length && !await save(l.map(d => ({ ...d, cat: '' })))) return;
  await DB.del('cats', c.id); cats.delete(c.id); if (nav === 'c:' + c.id) nav = 'all'; tell(); render();
}
async function moveCat(c, by) {
  const l = catList(), i = l.indexOf(c), o = l[i + by]; if (!o) return;
  l.splice(i, 1); l.splice(i + by, 0, c); const up = l.map((x, k) => ({ ...x, ord: k + 1 })); await DB.putMany('cats', up); up.forEach(x => cats.set(x.id, x)); tell(); render();
}
const catItems = ids => [{ h: 'Pindahkan ke kategori' }, ...catList().map(c => ({ t: c.name, dot: c.color, on: ids.every(i => docs.get(i).cat === c.id), f: () => setCat(ids, c.id) })), cats.size && '-', { t: 'Tanpa kategori', i: 'x', f: () => setCat(ids, '') }, { t: 'Kategori baru…', i: 'plus', f: async () => { const c = await newCat(); if (c) setCat(ids, c.id); } }].filter(Boolean);

/* ---------- pratinjau ---------- */
VW.setHooks({
  file: d => DB.getFile(d), sub: d => [(cats.get(d.cat) || {}).name, fmtSize(d.size), fmtDate(d.date)].filter(Boolean).join(', '),
  close: () => { history.state && history.state.v ? history.back() : closeDoc(); }, star: d => star(d.id), down: d => download(d.id), share, print, info, canShare,
  trash: async d => { if (d.trash) { if (await purge(d.id)) closeDoc(); } else { closeDoc(); trash(d.id); } },
  around: d => { const i = shown.findIndex(x => x.id === d.id); return i < 0 ? {} : { prev: shown[i - 1], next: shown[i + 1] }; }, open: d => openDoc(d.id),
  read: (d, page) => { if (!docs.has(d.id)) return; const r = { id: d.id, at: Date.now(), page }; const o = reads.get(d.id); if (o && o.page === page && r.at - o.at < 60000) return; reads.set(d.id, r); DB.put('reads', r).catch(() => { }); },
  opened: async (d, pdf) => { if (!d.lock && !toLearn.includes(d.id) && (!thumbs.has(d.id) || !text.has(d.id))) { toLearn.push(d.id); learnAll(); } }
});
function openDoc(id, push = true) {
  const d = docs.get(id); if (!d) return;
  closeMenu(); const r = reads.get(id), h = hits.get(id);
  if (push) history[VW.viewing() ? 'replaceState' : 'pushState']({ v: id }, '', '#' + id);
  document.title = d.name + ' · PDF Gallery';
  VW.openViewer(d, h ? { page: h.page, find: h.w } : { page: r ? r.page : 1 });
}
function closeDoc() {
  const id = VW.viewing(); VW.closeViewer(); document.title = 'PDF Gallery';
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  if (nav === 'recent' || cfg.sort === 'read') render();
  const e = id && els.get(id); if (e) e.focus({ preventScroll: true });
}
addEventListener('popstate', () => { const id = location.hash.slice(1); if (docs.has(id)) openDoc(id, false); else if (VW.viewing()) closeDoc(); });

/* ---------- pilih ---------- */
function toggle(id, range) {
  if (range && last && shown.some(d => d.id === last)) { const a = shown.findIndex(d => d.id === last), b = shown.findIndex(d => d.id === id); for (let i = Math.min(a, b); i <= Math.max(a, b); i++) sel.add(shown[i].id); }
  else sel.has(id) ? sel.delete(id) : sel.add(id);
  last = id; refreshSel();
}
function refreshSel() { for (const [id, e] of els) { const on = sel.has(id); e.classList.toggle('sel', on); $('.chk', e)?.setAttribute('aria-checked', on); if (e._h) e._h = cardHtml(docs.get(id)); } $('#grid').classList.toggle('picking', picking || sel.size > 0); renderPicks(); renderBar(); }
function donePick() { sel.clear(); picking = false; refreshSel(); }
const selIds = () => [...docs.values()].filter(d => sel.has(d.id)).sort(sortNow()).map(d => d.id);
$('#picks').onclick = async e => {
  const b = e.target.closest('[data-p]'); if (!b) return; const a = b.dataset.p, ids = selIds();
  if (a === 'done') donePick();
  else if (a === 'all') { const every = sel.size === shown.length; sel = new Set(every ? [] : shown.map(d => d.id)); picking = true; refreshSel(); }
  else if (a === 'down') ids.length > 1 ? menu(b, [{ t: 'Satu file ZIP', i: 'down', f: () => download(ids) }, { t: 'Satu per satu', i: 'pages', f: () => download(ids, true) }, canShare && { t: 'Bagikan', i: 'share', f: () => share(ids.map(i => docs.get(i))) }]) : download(ids);
  else if (a === 'star') star(ids); else if (a === 'cat') menu(b, catItems(ids)); else if (a === 'trash') trash(ids);
  else if (a === 'restore') { if (await patch(ids, { trash: 0 })) { donePick(); toast(`${num(ids.length)} dokumen kembali ke rak.`); } } else if (a === 'purge') purge(ids);
};

/* ---------- klik ---------- */
function docMenu(d, at) {
  const ids = [d.id];
  if (nav === 'trash') return menu(at, [{ t: 'Lihat isi', i: 'pages', f: () => openDoc(d.id) }, { t: 'Pulihkan', i: 'undo', f: () => patch(ids, { trash: 0 }) }, '-', { t: 'Hapus permanen', i: 'trash', bad: 1, f: () => purge(ids) }], { right: 1 });
  menu(at, [{ t: 'Buka', i: 'pages', f: () => openDoc(d.id) }, { t: 'Unduh', i: 'down', f: () => download(d.id) }, canShare && { t: 'Bagikan', i: 'share', f: () => share([d]) }, { t: 'Cetak', i: 'print', f: () => print(d) }, '-',
    { t: 'Ubah nama, tanggal, catatan', i: 'edit', f: () => info(d) }, { t: 'Kategori…', i: 'tag', f: () => setTimeout(() => menu(at, catItems(ids), { right: 1 })) }, { t: 'Pilih', i: 'pick', f: () => { picking = true; toggle(d.id); } }, '-',
    canOrder() && { t: 'Taruh paling awal', i: 'first', f: () => reorder(ids, 0) }, canOrder() && { t: 'Taruh paling akhir', i: 'last', f: () => reorder(ids, shown.length) }, canOrder() && '-',
    { t: 'Hapus', i: 'trash', bad: 1, f: () => trash(ids) }], { right: 1 });
}
const grid = $('#grid'); let justDragged = 0;
grid.addEventListener('click', e => {
  const c = e.target.closest('.card'); if (!c || Date.now() - justDragged < 350) return; const id = c.dataset.id, a = (e.target.closest('[data-a]') || {}).dataset?.a;
  if (a === 'check') return toggle(id, e.shiftKey); if (a === 'more') return docMenu(docs.get(id), e.target.closest('[data-a]')); if (a === 'star') return star(id);
  if (picking || sel.size || e.metaKey || e.ctrlKey || e.shiftKey) return toggle(id, e.shiftKey);
  last = id; openDoc(id);
});
grid.addEventListener('contextmenu', e => { const c = e.target.closest('.card'); if (!c) return; e.preventDefault(); if (e.pointerType === 'touch' || drag || lp) return; docMenu(docs.get(c.dataset.id), { x: e.clientX, y: e.clientY }); });
grid.addEventListener('keydown', e => {
  const c = e.target; if (!c.classList.contains('card')) return; const i = shown.findIndex(d => d.id === c.dataset.id), k = e.key;
  if (k === 'Enter') { e.preventDefault(); openDoc(c.dataset.id); } else if (k === ' ') { e.preventDefault(); toggle(c.dataset.id, e.shiftKey); }
  else if (/^Arrow/.test(k) && !e.metaKey && !e.ctrlKey) {
    e.preventDefault(); const cols = cfg.view === 'daftar' ? 1 : Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(' ').length), n = i + ({ ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols })[k], t = shown[clamp(n, 0, shown.length - 1)];
    if (e.altKey && canOrder()) reorder([c.dataset.id], clamp(n > i ? n + 1 : n, 0, shown.length)).then(() => els.get(c.dataset.id)?.focus()); else els.get(t.id).focus();
  }
});
const side = on => document.body.classList.toggle('side', on);
$('#menu').innerHTML = ic('menu'); $('#menu').onclick = () => side(true); $('#scrim').onclick = () => side(false);
$('#add').innerHTML = ic('plus') + '<span>Tambah PDF</span>'; $('#sico').innerHTML = ic('search');
const pickFile = () => $('#file').click(); $('#add').onclick = () => { side(false); pickFile(); }; $('#file').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
$('#empty').onclick = e => { if (e.target.closest('[data-add]')) pickFile(); else if (e.target.closest('[data-clear]')) clearF('all'); };
function clearF(k) { if (k !== 'date') { q = ''; $('#q').value = ''; } if (k !== 'q') date = null; render(); }
$('#head').onclick = e => { const c = e.target.closest('[data-clear]'); if (c) clearF(c.dataset.clear); else if (e.target.closest('[data-purge]')) purge([...docs.values()].filter(d => d.trash).map(d => d.id)); };
function goNav(n) { nav = n; sel.clear(); picking = false; side(false); render(); $('#scroll').scrollTop = 0; }
$('#nav').onclick = e => {
  const c = e.target.closest('[data-cat]'), n = e.target.closest('[data-nav]'), m = e.target.closest('[data-month]');
  if (e.target.closest('[data-newcat]')) newCat();
  else if (c) { const x = cats.get(c.dataset.cat), l = catList(), i = l.indexOf(x); menu(c, [{ t: 'Ubah nama dan warna', i: 'edit', f: () => editCat(x) }, i > 0 && { t: 'Naikkan', i: 'share', f: () => moveCat(x, -1) }, i < l.length - 1 && { t: 'Turunkan', i: 'down', f: () => moveCat(x, 1) }, '-', { t: 'Hapus kategori', i: 'trash', bad: 1, f: () => delCat(x) }]); }
  else if (e.target.closest('[data-moredate]')) { side(false); dateMenu($('#bdate')); }
  else if (m) { date = date && date.m === m.dataset.month ? null : { m: m.dataset.month }; if (nav === 'trash') nav = 'all'; side(false); render(); $('#scroll').scrollTop = 0; }
  else if (n) goNav(n.dataset.nav);
};
let qT = 0; $('#q').oninput = e => { clearTimeout(qT); qT = setTimeout(() => { q = e.target.value.trim(); render(); $('#scroll').scrollTop = 0; }, 120); };
$('#q').onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); clearF('q'); e.target.blur(); } else if (e.key === 'Enter' && shown.length === 1) { e.preventDefault(); openDoc(shown[0].id); } };
function dateMenu(at) {
  const f = document.createElement('form'); f.className = 'rng';
  f.innerHTML = `<h4>Rentang sendiri</h4><div><label>Dari<input type="date" name="a" value="${(date && date.a) || ''}"></label><label>Sampai<input type="date" name="b" value="${(date && date.b) || ''}"></label></div><button class="btn main sm">Terapkan</button>`;
  f.onsubmit = e => { e.preventDefault(); let a = f.a.value, b = f.b.value; if (a && b && a > b) [a, b] = [b, a]; date = a || b ? { a, b } : null; closeMenu(); render(); };
  const ms = [...new Set(live().map(d => dayKey(d.date).slice(0, 7)))].sort().reverse(), box = document.createElement('div'); box.className = 'mons';
  for (const k of ms) { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip' + (date && date.m === k ? ' on' : ''); b.textContent = monthName(k); b.onclick = () => { date = { m: k }; closeMenu(); render(); }; box.append(b); }
  menu(at, [{ t: 'Semua tanggal', i: 'cal', on: !date, f: () => { date = null; render(); } }, ...Object.entries(DATES).map(([p, t]) => ({ t, on: date && date.p === p, f: () => { date = { p }; render(); } })), '-', ms.length && { h: 'Bulan' }, ms.length && { el: box }, { el: f }]);
}
$('#bdate').onclick = e => dateMenu(e.currentTarget);
$('#bsort').onclick = e => menu(e.currentTarget, Object.entries(SORTS).map(([k, t]) => ({ t, on: cfg.sort === k, hint: k === 'manual' ? 'bisa diseret' : '', f: () => { cfg.sort = k; saveCfg(); render(); } })), { right: 1 });
const theme = () => { const r = document.documentElement; cfg.theme === 'auto' ? delete r.dataset.theme : r.dataset.theme = cfg.theme; };
$('#bview').onclick = e => menu(e.currentTarget, [{ t: 'Rak', i: 'grid', on: cfg.view !== 'daftar', f: () => setView('rak') }, { t: 'Daftar', i: 'list', on: cfg.view === 'daftar', f: () => setView('daftar') }, '-', { h: 'Ukuran sampul' }, ...Object.entries(SIZES).map(([k, v]) => ({ t: v[0], on: cfg.size === k, f: () => { cfg.size = k; saveCfg(); render(); } })), '-', { h: 'Tema' }, ...[['auto', 'Ikuti perangkat'], ['light', 'Terang'], ['dark', 'Gelap']].map(([k, t]) => ({ t, on: cfg.theme === k, f: () => { cfg.theme = k; saveCfg(); theme(); } }))], { right: 1 });
const setView = v => { cfg.view = v; saveCfg(); render(); };
$('#bpick').onclick = () => { if (picking || sel.size) donePick(); else { picking = true; refreshSel(); } };
addEventListener('keydown', e => {
  if (VW.viewing() || $('dialog[open]') || $('.pop')) return;
  const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName), mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'f' || !typing && e.key === '/') { e.preventDefault(); $('#q').focus(); $('#q').select(); return; }
  if (typing) return;
  if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); sel = new Set(shown.map(d => d.id)); refreshSel(); }
  else if (e.key === 'Escape') { if (drag) cancelDrag(); else if (document.body.classList.contains('side')) side(false); else if (picking || sel.size) donePick(); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && sel.size) { e.preventDefault(); nav === 'trash' ? purge(selIds()) : trash(selIds()); }
});

/* ---------- seret file dari komputer ---------- */
const hasFiles = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
let depth = 0; const veil = on => { $('#veil').hidden = !on; if (on) $('#veilT').textContent = nav.startsWith('c:') ? 'Masuk ke kategori ' + navTitle() : 'Khusus file PDF, boleh banyak sekaligus atau satu folder'; };
addEventListener('dragenter', e => { if (hasFiles(e)) { e.preventDefault(); depth++; veil(true); } });
addEventListener('dragover', e => { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
addEventListener('dragleave', e => { if (hasFiles(e) && --depth <= 0) { depth = 0; veil(false); } });
addEventListener('drop', async e => {
  if (!hasFiles(e)) return; e.preventDefault(); depth = 0; veil(false);
  const ents = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean), plain = [...e.dataTransfer.files];
  if (VW.viewing()) history.back();
  if (!ents.some(x => x.isDirectory)) return addFiles(plain);
  const out = [], walk = async x => {
    if (x.isFile) { const f = await new Promise((r, j) => x.file(r, j)).catch(() => null); if (f && (/\.pdf$/i.test(f.name) || f.type === 'application/pdf')) out.push(f); }
    else { const rd = x.createReader(); for (;;) { const l = await new Promise((r, j) => rd.readEntries(r, j)).catch(() => []); if (!l.length) break; for (const y of l) await walk(y); } }
  };
  for (const x of ents) await walk(x);
  out.length ? addFiles(out) : toast('Tidak ada file PDF di folder itu.');
});
addEventListener('paste', e => { if (/INPUT|TEXTAREA/.test(e.target.tagName)) return; const f = e.clipboardData && e.clipboardData.files; if (f && f.length) { e.preventDefault(); addFiles(f); } });

/* ---------- seret dokumen: urutan, kategori, bintang, sampah ---------- */
// at = posisi sisip di daftar yang tampil. Urutan disimpan sebagai angka di antara dua tetangga: hanya dokumen yang dipindah yang ditulis ulang.
async function reorder(ids, at) {
  const set = new Set(ids), rest = shown.filter(d => !set.has(d.id)), next = shown.slice(at).find(d => !set.has(d.id)), prev = shown.slice(0, at).reverse().find(d => !set.has(d.id));
  const allD = live().filter(d => !set.has(d.id)).sort(CMP.manual); if (!rest.length) return;
  // tetangga sebenarnya di seluruh rak, juga saat sebagian dokumen sedang tersaring
  const i = next ? allD.findIndex(d => d.id === next.id) : allD.findIndex(d => d.id === prev.id) + 1;
  const a = i > 0 ? allD[i - 1].ord : null, b = i < allD.length ? allD[i].ord : null, n = ids.length;
  const step = a == null ? 1 : b == null ? 1 : (b - a) / (n + 1), from = a == null ? b - n - 1 : a;
  const old = positions(); let ok;
  if (a != null && b != null && step < 1e-7) { const l = allD.map(d => d.id); l.splice(i, 0, ...ids); ok = await save(l.map((id, k) => ({ ...docs.get(id), ord: k }))); }
  else ok = await save(ids.map((id, k) => ({ ...docs.get(id), ord: from + step * (k + 1) })));
  if (ok) flip(old);
}
const positions = () => new Map([...els].map(([id, e]) => { const r = e.getBoundingClientRect(); return [id, [r.left, r.top]]; }));
function flip(old) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const [id, e] of els) { const o = old.get(id); if (!o) continue; const r = e.getBoundingClientRect(), x = o[0] - r.left, y = o[1] - r.top; if ((x || y) && r.bottom > -300 && r.top < innerHeight + 300) e.animate([{ transform: `translate(${x}px,${y}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
}
let drag = null, lp = null;
grid.addEventListener('pointerdown', e => {
  const c = e.target.closest('.card'); if (!c || e.button || !e.isPrimary || e.target.closest('[data-a]')) return;
  const s = { id: c.dataset.id, x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse', pid: e.pointerId, on: false };
  const move = ev => {
    if (ev.pointerId !== s.pid) return; const far = Math.hypot(ev.clientX - s.x, ev.clientY - s.y);
    if (!drag) { if (s.touch ? s.on && far > 8 : far > 6) { if (s.touch && nav === 'trash' || nav === 'trash') return; startDrag(s, ev); } else if (s.touch && !s.on && far > 10) stop(); }
    if (drag) { drag.x = ev.clientX; drag.y = ev.clientY; moveDrag(); }
  };
  const stop = () => { clearTimeout(s.t); lp = null; removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', can); document.removeEventListener('touchmove', hold); c.classList.remove('press'); };
  const up = ev => { if (ev.pointerId !== s.pid) return; const was = drag, on = s.on; stop(); if (was) drop(); else if (on) { justDragged = Date.now(); picking = true; toggle(s.id); } };
  const can = ev => { if (ev.pointerId !== s.pid) return; stop(); cancelDrag(); };
  const hold = ev => { if (s.on || drag) ev.preventDefault(); };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', can);
  if (s.touch) { document.addEventListener('touchmove', hold, { passive: false }); lp = s; s.t = setTimeout(() => { s.on = true; c.classList.add('press'); navigator.vibrate && navigator.vibrate(12); }, 380); }
  s.stop = stop;
});
grid.addEventListener('dragstart', e => e.preventDefault());
function startDrag(s, e) {
  const ids = sel.has(s.id) ? selIds() : [s.id], c = els.get(s.id), im = $('.cover', c), g = document.createElement('div');
  g.className = 'ghost'; g.innerHTML = im.outerHTML + (ids.length > 1 ? `<b>${num(ids.length)}</b>` : ''); document.body.append(g);
  const line = document.createElement('div'); line.className = 'line'; line.hidden = true; $('#scroll').append(line);
  ids.forEach(i => els.get(i)?.classList.add('moving')); document.body.classList.add('dragging');
  closeMenu(); drag = { ids, g, line, at: -1, zone: null, x: e.clientX, y: e.clientY, s, raf: 0 };
  const tick = () => { if (!drag) return; const r = $('#scroll').getBoundingClientRect(), k = 70, d = drag; if (d.x > r.left) { const v = d.y < r.top + k ? (d.y - r.top - k) / 5 : d.y > r.bottom - k ? (d.y - r.bottom + k) / 5 : 0; if (v) { $('#scroll').scrollTop += clamp(v, -18, 18); moveDrag(); } } d.raf = requestAnimationFrame(tick); }; tick();
}
function moveDrag() {
  const d = drag; d.g.style.transform = `translate(${d.x + 10}px,${d.y + 12}px)`;
  const z = document.elementFromPoint(d.x, d.y), t = z && z.closest('[data-nav]'), ok = t && /^(c:|star|nocat|trash|all)/.test(t.dataset.nav) && t.dataset.nav !== 'all' ? t : null;
  if (d.zone !== ok) { d.zone && d.zone.classList.remove('hot'); ok && ok.classList.add('hot'); d.zone = ok; }
  d.at = -1; d.line.hidden = true; if (ok || !z || !z.closest('#scroll')) return;
  if (!canOrder()) return;
  const rowView = cfg.view === 'daftar', sc = $('#scroll'), sr = sc.getBoundingClientRect(); let best = null;
  shown.forEach((x, i) => {
    const r = els.get(x.id).getBoundingClientRect(); if (r.bottom < sr.top - 200 || r.top > sr.bottom + 200) return;
    const dy = d.y < r.top ? r.top - d.y : d.y > r.bottom ? d.y - r.bottom : 0, dx = rowView ? 0 : d.x < r.left ? r.left - d.x : d.x > r.right ? d.x - r.right : 0, k = dy * 4 + dx;
    if (!best || k < best.k) best = { k, i, r };
  });
  if (!best) return;
  const after = rowView ? d.y > best.r.top + best.r.height / 2 : d.x > best.r.left + best.r.width / 2; d.at = best.i + (after ? 1 : 0);
  const L = d.line.style, oy = sc.scrollTop - sr.top, ox = -sr.left; d.line.hidden = false;
  if (rowView) { L.left = best.r.left + ox + 'px'; L.width = best.r.width + 'px'; L.height = '3px'; L.top = (after ? best.r.bottom : best.r.top) + oy - 1.5 + 'px'; }
  else { L.left = (after ? best.r.right : best.r.left) + ox - 1.5 + 'px'; L.width = '3px'; L.top = best.r.top + oy + 14 + 'px'; L.height = $('.stand', els.get(shown[best.i].id)).offsetHeight - 14 + 'px'; }
}
function endDrag() { const d = drag; if (!d) return null; drag = null; justDragged = Date.now(); cancelAnimationFrame(d.raf); d.g.remove(); d.line.remove(); d.zone && d.zone.classList.remove('hot'); $$('.moving').forEach(e => e.classList.remove('moving')); document.body.classList.remove('dragging'); d.s.stop(); return d; }
const cancelDrag = () => { endDrag(); };
async function drop() {
  const overGrid = drag && document.elementFromPoint(drag.x, drag.y)?.closest('#scroll'), d = endDrag(); if (!d) return;
  if (d.zone) { const z = d.zone.dataset.nav; if (z === 'trash') trash(d.ids); else if (z === 'star') patch(d.ids, { star: 1 }).then(ok => ok && toast(d.ids.length > 1 ? num(d.ids.length) + ' dokumen diberi bintang.' : 'Dokumen diberi bintang.')); else setCat(d.ids, z === 'nocat' ? '' : z.slice(2)); }
  else if (d.at >= 0) reorder(d.ids, d.at);
  else if (overGrid && !canOrder()) toast('Urutan hanya bisa diseret di “Urutan saya”.', ['Pakai Urutan saya', () => { if (nav === 'recent') nav = 'all'; cfg.sort = 'manual'; saveCfg(); render(); }]);
}

/* ---------- mulai ---------- */
if (chan) chan.onmessage = reload;
addEventListener('amatu:change', e => { if (((e.detail || {}).keys || []).includes('db:amatu-pdfgallery')) reload(); });
try { window.AMATU && window.AMATU.on && window.AMATU.on((t, d) => { if (t === 'tab' && d && d.keys && d.keys.includes('db:amatu-pdfgallery')) reload(); }); } catch { }
const hint = () => { $('#q').placeholder = isPhone() ? 'Cari' : 'Cari nama, isi, atau catatan'; }; hint();
addEventListener('resize', () => { clearTimeout(addFiles.t); addFiles.t = setTimeout(() => { renderGrid(); hint(); }, 120); });
theme(); $('#foot').textContent = '';
load().then(() => { render(); document.body.classList.add('ready'); const id = location.hash.slice(1); if (docs.has(id)) { history.replaceState(null, '', location.pathname + location.search); openDoc(id); } setTimeout(resume, 1500); })
  .catch(e => { console.error(e); $('#empty').hidden = false; $('#empty').innerHTML = '<p>Rak tidak bisa dibuka karena browser menolak penyimpanan di perangkat ini. Matikan mode penyamaran, lalu muat ulang.</p><button type="button" class="btn" onclick="location.reload()">Muat ulang</button>'; });
