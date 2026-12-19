// viewer.js — pratinjau: gulir halaman, zoom, layar penuh, cari di dalam dokumen, panel halaman.
import { $, $$, esc, ic, clamp, toast, prompt_, menu, closeMenu, num } from './util.js';
import { pdfjs, openPdf, closePdf, joinText } from './pdf.js';

const el = $('#viewer');
let V = null;      // dokumen yang sedang dibuka
let hooks = {};
export const setHooks = h => { hooks = h; };
export const viewing = () => V && V.doc.id;
const DPR = () => Math.min(devicePixelRatio || 1, 2.5);
const MAXPX = /iP(hone|ad|od)|Android/.test(navigator.userAgent) ? 5e6 : 14e6;

export async function openViewer(doc, { page = 1, find = '' } = {}) {
  closeViewer(true);
  const me = V = { doc, pdf: null, dims: [], els: [], rot: 0, zoom: 1, mode: 'fit', cur: 1, tasks: new Map(), find: null, texts: [], dead: false };
  el.hidden = false; document.body.classList.add('viewing');
  el.innerHTML = `<header class="vbar">
    <button class="ib" data-a="close" aria-label="Tutup pratinjau" title="Tutup (Esc)">${ic('back')}</button>
    <div class="vname"><b></b><small></small></div>
    <div class="vgrp pgs"><button class="ib wide" data-a="panel" aria-label="Panel halaman" title="Panel halaman">${ic('pages')}</button><input id="vpg" inputmode="numeric" aria-label="Nomor halaman" value="1"><span id="vtot"></span></div>
    <div class="vgrp zms wide"><button class="ib" data-a="out" aria-label="Perkecil" title="Perkecil">${ic('minus')}</button><button class="zt" data-a="zoom" id="vz" aria-label="Pilihan zoom">100%</button><button class="ib" data-a="in" aria-label="Perbesar" title="Perbesar">${ic('plus')}</button></div>
    <div class="vgrp">
      <button class="ib" data-a="find" aria-label="Cari di dokumen" title="Cari di dokumen">${ic('search')}</button>
      <button class="ib wide" data-a="star" aria-label="Beri bintang">${ic('star')}</button>
      <button class="ib" data-a="down" aria-label="Unduh" title="Unduh">${ic('down')}</button>
      <button class="ib" data-a="full" aria-label="Layar penuh" title="Layar penuh (F)">${ic('full')}</button>
      <button class="ib" data-a="more" aria-label="Menu lainnya">${ic('more')}</button>
    </div></header>
    <div class="vfind" hidden><input type="search" placeholder="Cari di dokumen ini" aria-label="Cari di dokumen ini" enterkeyhint="search"><span></span><button class="ib" data-a="fprev" aria-label="Hasil sebelumnya">${ic('back')}</button><button class="ib" data-a="fnext" aria-label="Hasil berikutnya">${ic('next')}</button><button class="ib" data-a="fclose" aria-label="Tutup pencarian">${ic('x')}</button></div>
    <div class="vbody"><div class="vthumbs" hidden></div><div class="vscroll" tabindex="0"><div class="vpages"></div></div></div>
    <div class="vpill" aria-hidden="true"></div><div class="vwait"><i class="spin"></i><p>Membuka dokumen…</p></div>`;
  refreshDoc(doc);
  me.scroll = $('.vscroll', el); me.pages = $('.vpages', el);
  bind(me);
  try {
    let blob = await hooks.file(doc);
    if (!blob) {
      $('.vwait', el).innerHTML = doc.big
        ? `${ic('device')}<p>File ini lebih dari 50 MB, jadi hanya tersimpan di perangkat tempat file ini diunggah.</p><button class="btn" data-a="close">Kembali ke rak</button>`
        : `<i class="spin"></i><p>File ini sedang diunduh dari akun Anda. Pratinjau terbuka sendiri begitu selesai.</p><button class="btn" data-a="close">Kembali ke rak</button>`;
      if (doc.big) return;
      while (!blob) { await new Promise(r => setTimeout(r, 1500)); if (me.dead) return; blob = await hooks.file(doc).catch(() => null); }
    }
    if (me.dead) return;
    const pdf = await openPdf(blob, async wrong => {
      const r = await prompt_('Dokumen ini dikunci', { label: 'Kata sandi', type: 'password', ok: 'Buka', note: wrong ? 'Kata sandi belum cocok. Coba lagi.' : 'Masukkan kata sandi untuk membacanya. Kata sandi tidak disimpan.' });
      return r ? r.v : null;
    });
    if (me.dead) return closePdf(pdf);
    me.pdf = pdf; hooks.opened && hooks.opened(doc, pdf);
    const first = await pdf.getPage(1);
    if (me.dead) return;
    me.base = first.rotate; me.dims = Array(pdf.numPages).fill(dimOf(first));
    $('#vtot').textContent = '/ ' + num(pdf.numPages);
    $('.vwait', el).hidden = true;
    build(me); layout(me);
    page = clamp(page, 1, pdf.numPages);
    if (page > 1) go(page, true);
    me.scroll.focus({ preventScroll: true });
    if (find) { openFind(find, page); }
    measure(me);
  } catch (e) {
    if (me.dead) return;
    if (e && e.name === 'Cancelled') return hooks.close();
    console.warn(e);
    $('.vwait', el).hidden = false;
    $('.vwait', el).innerHTML = `${ic('info')}<p>Dokumen ini tidak bisa ditampilkan, kemungkinan filenya rusak. File aslinya tetap bisa diunduh.</p><button class="btn" data-a="down">Unduh file asli</button>`;
  }
}

export function closeViewer(quiet) {
  if (!V) return;
  const me = V; V = null; me.dead = true;
  remember(me); clearTimeout(me.idleT); clearTimeout(me.zt); clearTimeout(me.rt);
  me.io && me.io.disconnect(); me.tio && me.tio.disconnect(); me.ro && me.ro.disconnect();
  for (const t of me.tasks.values()) t.cancel();
  closePdf(me.pdf); closeMenu();
  if (!quiet) {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => { });
    el.hidden = true; el.innerHTML = ''; el.className = ''; document.body.classList.remove('viewing');
  }
}
export function refreshDoc(doc) {
  if (!V || V.doc.id !== doc.id) return;
  V.doc = doc; $('.vname b', el).textContent = doc.name; $('.vname small', el).textContent = hooks.sub(doc);
  const s = $('[data-a=star]', el); s.classList.toggle('on', !!doc.star); s.title = doc.star ? 'Hapus bintang' : 'Beri bintang'; s.setAttribute('aria-pressed', !!doc.star);
}
const remember = me => { if (me.pdf) hooks.read(me.doc, me.cur); };

const dimOf = pg => { const v = pg.getViewport({ scale: 1, rotation: 0 }); return { w: v.width, h: v.height, r: pg.rotate }; };
const size = (me, i) => { const d = me.dims[i], s = (d.r + me.rot) % 180; return s ? [d.h, d.w] : [d.w, d.h]; };
// ukuran tiap halaman bisa berbeda; dibaca bertahap tanpa menggeser halaman yang sedang dilihat
async function measure(me) {
  for (let i = 1; i < me.pdf.numPages; i += 25) {
    const part = await Promise.all(Array.from({ length: Math.min(25, me.pdf.numPages - i) }, (_, k) => me.pdf.getPage(i + k + 1).then(dimOf))).catch(() => null);
    if (!part || me.dead) return;
    let ch = false; part.forEach((d, k) => { const o = me.dims[i + k]; if (o.w !== d.w || o.h !== d.h || o.r !== d.r) { me.dims[i + k] = d; ch = true; } });
    if (ch) layout(me, true);
  }
}

function build(me) {
  me.pages.innerHTML = '';
  me.els = me.dims.map((_, i) => { const p = document.createElement('div'); p.className = 'vp'; p.dataset.n = i + 1; me.pages.append(p); return p; });
  me.io = new IntersectionObserver(es => { for (const e of es) { e.target._near = e.isIntersecting; e.isIntersecting ? paint(me, e.target) : drop(me, e.target); } }, { root: me.scroll, rootMargin: '900px 0px' });
  me.els.forEach(p => me.io.observe(p));
  me.ro = new ResizeObserver(() => { clearTimeout(me.rt); me.rt = setTimeout(() => layout(me, true), 60); }); me.ro.observe(me.scroll);
}
function fitZoom(me, mode) {
  const i = me.cur - 1, [w, h] = size(me, i), W = me.scroll.clientWidth - (innerWidth < 700 ? 12 : 48), H = me.scroll.clientHeight - 24;
  return mode === 'page' ? Math.min(W / w, H / h) : Math.min(W / w, el.classList.contains('imm') || innerWidth < 900 ? 9 : 1100 / w);
}
function layout(me, keep) {
  if (!me.els.length || !me.scroll.clientWidth) return;
  const a = keep && anchor(me);
  if (me.mode !== 'free') me.zoom = clamp(fitZoom(me, me.mode), .1, 8);
  me.els.forEach((p, i) => { const [w, h] = size(me, i); p.style.width = Math.round(w * me.zoom) + 'px'; p.style.height = Math.round(h * me.zoom) + 'px'; p.style.setProperty('--scale-factor', me.zoom); });
  $('#vz').textContent = Math.round(me.zoom * 100) + '%';
  if (a) restore(me, a);
  clearTimeout(me.zt); me.zt = setTimeout(() => me.els.forEach(p => p._near && paint(me, p)), 140);
  marks(me);
}
function anchor(me, cx, cy) {
  const r = me.scroll.getBoundingClientRect(); cx = cx ?? r.left + r.width / 2; cy = cy ?? r.top + Math.min(120, r.height / 3);
  let p = me.els[me.cur - 1]; for (const q of me.els) { if (!q._near) continue; const b = q.getBoundingClientRect(); if (b.top <= cy && b.bottom >= cy) { p = q; break; } }
  const b = p.getBoundingClientRect(); return { p, fx: (cx - b.left) / b.width, fy: (cy - b.top) / b.height, cx, cy };
}
function restore(me, a) { const b = a.p.getBoundingClientRect(); me.scroll.scrollTop += b.top + a.fy * b.height - a.cy; me.scroll.scrollLeft += b.left + a.fx * b.width - a.cx; }
export function setZoom(z, cx, cy) { const me = V; if (!me || !me.pdf) return; const a = anchor(me, cx, cy); me.mode = 'free'; me.zoom = clamp(z, .15, 8); layout(me); restore(me, a); }
function setMode(m) { V.mode = m; layout(V, true); if (m === 'page') go(V.cur, true); }

async function paint(me, p) {
  const n = +p.dataset.n, key = me.zoom.toFixed(3) + ':' + me.rot;
  if (me.dead || p._key === key) return;
  p._key = key;
  const old = me.tasks.get(n); if (old) old.cancel();
  let task = null;
  try {
    const pg = await me.pdf.getPage(n); if (me.dead || p._key !== key || !p._near) { if (p._key === key) p._key = ''; return; }
    const rotation = (pg.rotate + me.rot) % 360, v1 = pg.getViewport({ scale: 1, rotation });
    const k = Math.min(me.zoom * DPR(), Math.sqrt(MAXPX / (v1.width * v1.height))), vp = pg.getViewport({ scale: k, rotation });
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(vp.width)); c.height = Math.max(1, Math.round(vp.height));
    task = pg.render({ canvasContext: c.getContext('2d', { alpha: false }), viewport: vp, background: '#fff' }); me.tasks.set(n, task);
    await task.promise; if (me.tasks.get(n) === task) me.tasks.delete(n);
    if (me.dead || p._key !== key || !p._near) { c.width = 0; return; }
    const was = $('canvas', p); was ? was.replaceWith(c) : p.prepend(c); if (was) was.width = 0;
    if (p._rot !== me.rot || !p._tl) {
      p._rot = me.rot; p._tl && p._tl.remove();
      const tl = p._tl = document.createElement('div'); tl.className = 'textLayer'; p.append(tl);
      const tc = await pg.getTextContent(); if (me.dead || p._tl !== tl) return;
      const t = new pdfjs.TextLayer({ textContentSource: tc, container: tl, viewport: v1 }); await t.render();
      p._divs = t.textDivs; p._items = tc.items.filter(i => i.str !== undefined);
    }
    mark(me, p);
  } catch (e) { if (p._key === key) p._key = ''; if (task && me.tasks.get(n) === task) me.tasks.delete(n); if (!e || e.name !== 'RenderingCancelledException') console.warn('halaman', n, e); }
}
function drop(me, p) {
  const t = me.tasks.get(+p.dataset.n); if (t) t.cancel();
  const c = $('canvas', p); if (c) { c.width = 0; c.remove(); }
  p._tl && p._tl.remove(); p._tl = p._divs = null; p._key = ''; $$('.hit', p).forEach(h => h.remove());
}

/* ---------- halaman ---------- */
export function go(n, instant, y = 0) {
  const me = V; if (!me || !me.els.length) return;
  n = clamp(n, 1, me.els.length); const p = me.els[n - 1];
  me.scroll.scrollTo({ top: p.offsetTop + y - 12, behavior: instant || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  if (instant) onScroll(me);
}
function onScroll(me) {
  if (!me.els.length) return;
  const y = me.scroll.scrollTop + me.scroll.clientHeight * .4;
  let a = 0, b = me.els.length - 1; while (a < b) { const m = (a + b + 1) >> 1; me.els[m].offsetTop <= y ? a = m : b = m - 1; }
  if (a + 1 !== me.cur) {
    me.cur = a + 1; const i = $('#vpg'); if (document.activeElement !== i) i.value = me.cur;
    $$('.vt.on', el).forEach(t => t.classList.remove('on')); const t = $(`.vt[data-n="${me.cur}"]`, el); if (t) { t.classList.add('on'); t.scrollIntoView({ block: 'nearest' }); }
    clearTimeout(me.rdT); me.rdT = setTimeout(() => !me.dead && remember(me), 2500);
  }
  $('.vpill', el).textContent = me.cur + ' / ' + me.els.length;
}
function togglePanel() {
  const me = V, box = $('.vthumbs', el); if (!me.pdf) return;
  box.hidden = !box.hidden;
  if (!box.hidden && !box.children.length) {
    me.dims.forEach((_, i) => { const [w, h] = size(me, i), b = document.createElement('button'); b.type = 'button'; b.className = 'vt' + (i + 1 === me.cur ? ' on' : ''); b.dataset.n = i + 1; b.setAttribute('aria-label', 'Halaman ' + (i + 1)); b.innerHTML = `<i style="aspect-ratio:${w}/${h}"></i><span>${i + 1}</span>`; box.append(b); });
    me.tio = new IntersectionObserver(es => es.forEach(async e => {
      const t = e.target; if (!e.isIntersecting || t._ok) return; t._ok = true;
      try { const pg = await me.pdf.getPage(+t.dataset.n), v = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: 220 / Math.max(v.width, v.height * .7) }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; await pg.render({ canvasContext: c.getContext('2d', { alpha: false }), viewport: vp, background: '#fff' }).promise; $('i', t).append(c); } catch { t._ok = false; }
    }), { root: box, rootMargin: '300px' });
    $$('.vt', box).forEach(t => me.tio.observe(t));
    box.onclick = e => { const t = e.target.closest('.vt'); if (t) { go(+t.dataset.n, true); if (innerWidth < 700) box.hidden = true; } };
  }
  const on = $('.vt.on', box); if (on) on.scrollIntoView({ block: 'center' });
}

/* ---------- cari di dokumen ---------- */
export function openFind(q = '', near) {
  const b = $('.vfind', el), i = $('input', b); b.hidden = false; if (q) i.value = q; i.focus(); i.select();
  if (i.value) runFind(i.value, near || V.cur);
}
function closeFind() { $('.vfind', el).hidden = true; V.find = null; $$('.hit', el).forEach(h => h.remove()); V.scroll.focus({ preventScroll: true }); }
async function runFind(q, near) {
  const me = V, info = $('.vfind span', el); q = q.trim().toLowerCase();
  const f = me.find = { q, hits: [], at: -1 }; $$('.hit', el).forEach(h => h.remove());
  if (!q || !me.pdf) { info.textContent = ''; return; }
  for (let n = 1; n <= me.pdf.numPages; n++) {
    if (me.texts[n] == null) { me.texts[n] = joinText(await (await me.pdf.getPage(n)).getTextContent()).toLowerCase(); }
    if (me.dead || me.find !== f) return;
    let at = -1; while ((at = me.texts[n].indexOf(q, at + 1)) >= 0) f.hits.push({ n, a: at, b: at + q.length });
    if (f.at < 0) { const k = f.hits.findIndex(h => h.n >= near); if (k >= 0) { f.at = k; showHit(me); } }
    if (n % 20 === 0) info.textContent = f.hits.length ? `${f.at + 1} dari ${f.hits.length}` : 'Mencari…';
  }
  if (f.at < 0 && f.hits.length) { f.at = 0; showHit(me); }
  info.textContent = f.hits.length ? `${f.at + 1} dari ${f.hits.length}` : me.texts.some(t => t && t.trim()) ? 'Tidak ada' : 'Hasil scan, tanpa teks';
  marks(me);
}
function step(d) { const f = V.find; if (!f || !f.hits.length) return; f.at = (f.at + d + f.hits.length) % f.hits.length; $('.vfind span', el).textContent = `${f.at + 1} dari ${f.hits.length}`; showHit(V); }
function showHit(me) {
  const h = me.find.hits[me.find.at], p = me.els[h.n - 1]; me.find.jump = true;
  const b = p.getBoundingClientRect(), r = me.scroll.getBoundingClientRect(); if (b.bottom < r.top + 40 || b.top > r.bottom - 40 || !p._divs) go(h.n, true);
  marks(me);
}
function marks(me) { if (me.find) me.els.forEach(p => p._near && p._divs && mark(me, p)); }
function mark(me, p) {
  $$('.hit', p).forEach(h => h.remove());
  const f = me.find, n = +p.dataset.n; if (!f || !f.q || !p._divs) return;
  const hits = f.hits.filter(h => h.n === n); if (!hits.length) return;
  const pos = []; let at = 0; p._items.forEach((it, i) => { pos.push(at); at += it.str.length + (it.hasEOL ? 1 : 0); });
  const pr = p.getBoundingClientRect(), box = document.createDocumentFragment(); let cur = null;
  for (const h of hits) for (let i = 0; i < pos.length; i++) {
    const a = Math.max(h.a, pos[i]) - pos[i], b = Math.min(h.b, pos[i] + p._items[i].str.length) - pos[i], t = p._divs[i] && p._divs[i].firstChild;
    if (a >= b || !t || t.nodeType !== 3) continue;
    const r = document.createRange(); r.setStart(t, Math.min(a, t.length)); r.setEnd(t, Math.min(b, t.length));
    for (const q of r.getClientRects()) {
      const m = document.createElement('i'); m.className = 'hit' + (h === f.hits[f.at] ? ' cur' : '');
      m.style.cssText = `left:${(q.left - pr.left) / pr.width * 100}%;top:${(q.top - pr.top) / pr.height * 100}%;width:${q.width / pr.width * 100}%;height:${q.height / pr.height * 100}%`;
      box.append(m); if (h === f.hits[f.at] && !cur) cur = m;
    }
  }
  p.append(box);
  if (cur && f.jump) { f.jump = false; const c = cur.getBoundingClientRect(), r = me.scroll.getBoundingClientRect(); if (c.top < r.top + 60 || c.bottom > r.bottom - 60) me.scroll.scrollTop += c.top - r.top - r.height / 3; }
}

/* ---------- layar penuh ---------- */
export function toggleFull() {
  if (!V) return;
  const on = !el.classList.contains('imm');
  if (on) {
    el.classList.add('imm');
    if (el.requestFullscreen) el.requestFullscreen({ navigationUI: 'hide' }).catch(() => { });
    else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();       // iPhone: tidak ada; bilah disembunyikan saja
    awake();
  } else leaveFull();
  fullIcon();
}
function leaveFull() { if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); else if (document.webkitFullscreenElement) document.webkitExitFullscreen(); el.classList.remove('imm', 'idle'); fullIcon(); }
function fullIcon() { const b = $('[data-a=full]', el); if (b) { const on = el.classList.contains('imm'); b.innerHTML = ic(on ? 'small' : 'full'); b.title = on ? 'Keluar layar penuh (F)' : 'Layar penuh (F)'; b.setAttribute('aria-label', b.title); } }
for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => { if (!document.fullscreenElement && !document.webkitFullscreenElement) { el.classList.remove('imm', 'idle'); fullIcon(); } });
function awake() { const me = V; if (!me) return; el.classList.remove('idle'); clearTimeout(me.idleT); if (el.classList.contains('imm')) me.idleT = setTimeout(() => { if (V === me && $('.vfind', el).hidden && !$('.pop')) el.classList.add('idle'); }, 2400); }

function act(a, b) {
  const me = V, d = me.doc;
  if (a === 'close') hooks.close();
  else if (a === 'panel') togglePanel();
  else if (a === 'in') setZoom(me.zoom * 1.2); else if (a === 'out') setZoom(me.zoom / 1.2);
  else if (a === 'zoom') menu(b, [{ t: 'Pas lebar', i: 'fitw', on: me.mode === 'fit', f: () => setMode('fit') }, { t: 'Satu halaman penuh', i: 'pages', on: me.mode === 'page', f: () => setMode('page') }, '-', ...[50, 100, 150, 200, 300].map(z => ({ t: z + '%', f: () => setZoom(z / 100) }))]);
  else if (a === 'find') $('.vfind', el).hidden ? openFind() : closeFind();
  else if (a === 'fclose') closeFind(); else if (a === 'fnext') step(1); else if (a === 'fprev') step(-1);
  else if (a === 'star') hooks.star(d); else if (a === 'down') hooks.down(d); else if (a === 'full') toggleFull();
  else if (a === 'more') {
    const nb = hooks.around(d);
    menu(b, [
      nb.prev && { t: 'Dokumen sebelumnya', i: 'back', f: () => hooks.open(nb.prev) }, nb.next && { t: 'Dokumen berikutnya', i: 'next', f: () => hooks.open(nb.next) }, (nb.prev || nb.next) && '-',
      { t: 'Panel halaman', i: 'pages', f: togglePanel }, { t: 'Pas lebar', i: 'fitw', f: () => setMode('fit') }, { t: 'Satu halaman penuh', i: 'pages', f: () => setMode('page') },
      { t: 'Putar tampilan', i: 'rot', f: () => { me.rot = (me.rot + 90) % 360; layout(me, true); } }, '-',
      { t: d.star ? 'Hapus bintang' : 'Beri bintang', i: 'star', f: () => hooks.star(d) }, hooks.canShare && { t: 'Bagikan', i: 'share', f: () => hooks.share([d]) }, { t: 'Cetak', i: 'print', f: () => hooks.print(d) },
      { t: 'Info dan ubah nama', i: 'info', f: () => hooks.info(d) }, '-', { t: d.trash ? 'Hapus permanen' : 'Pindah ke Sampah', i: 'trash', bad: 1, f: () => hooks.trash(d) }
    ], { right: 1 });
  }
}
el.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && V) act(b.dataset.a, b); });

function bind(me) {
  const s = me.scroll;
  s.addEventListener('scroll', () => { if (V === me) onScroll(me); }, { passive: true });
  s.addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(me.zoom * Math.exp(-clamp(e.deltaY, -60, 60) / 180), e.clientX, e.clientY); } }, { passive: false });
  el.onpointermove = e => { if (e.pointerType === 'mouse') awake(); };
  let dn = null; s.addEventListener('pointerdown', e => { dn = { x: e.clientX, y: e.clientY, t: Date.now() }; });
  s.addEventListener('click', e => { if (!dn || !el.classList.contains('imm') || Math.hypot(e.clientX - dn.x, e.clientY - dn.y) > 8 || Date.now() - dn.t > 400) return; el.classList.contains('idle') ? awake() : el.classList.add('idle'); });
  s.addEventListener('dblclick', e => { if (matchMedia('(hover: none)').matches) me.mode === 'free' ? setMode('fit') : setZoom(me.zoom * 2, e.clientX, e.clientY); });
  // cubit untuk zoom
  let pz = null; const two = t => [Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY), (t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2];
  s.addEventListener('touchstart', e => { if (e.touches.length === 2 && me.pdf) { const [d, x, y] = two(e.touches), r = me.pages.getBoundingClientRect(); pz = { d, x, y, k: 1 }; me.pages.style.transformOrigin = `${x - r.left}px ${y - r.top}px`; e.preventDefault(); } }, { passive: false });
  s.addEventListener('touchmove', e => { if (pz && e.touches.length === 2) { e.preventDefault(); pz.k = clamp(two(e.touches)[0] / pz.d, .15 / me.zoom, 8 / me.zoom); me.pages.style.transform = `scale(${pz.k})`; } }, { passive: false });
  const end = e => { if (pz && e.touches.length < 2) { const z = pz; pz = null; me.pages.style.transform = ''; if (Math.abs(z.k - 1) > .03) setZoom(me.zoom * z.k, z.x, z.y); } };
  s.addEventListener('touchend', end); s.addEventListener('touchcancel', end);
  const pg = $('#vpg'); pg.onfocus = () => pg.select(); pg.onkeydown = e => { if (e.key === 'Enter') { const n = parseInt(pg.value); if (n) go(n, true); pg.blur(); } }; pg.onblur = () => { pg.value = me.cur; };
  const fi = $('.vfind input', el); let ft = 0; fi.oninput = () => { clearTimeout(ft); ft = setTimeout(() => V === me && runFind(fi.value, me.cur), 220); };
  fi.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); } else if (e.key === 'Escape') { e.stopPropagation(); closeFind(); } };
}
addEventListener('keydown', e => {
  if (!V || $('dialog[open]') || $('.pop')) return;
  const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName), mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'f') { e.preventDefault(); openFind(); return; }
  if (mod && (e.key === '=' || e.key === '+')) { e.preventDefault(); return setZoom(V.zoom * 1.2); }
  if (mod && e.key === '-') { e.preventDefault(); return setZoom(V.zoom / 1.2); }
  if (mod && e.key === '0') { e.preventDefault(); return setMode('fit'); }
  if (typing || mod || e.altKey) return;
  const s = V.scroll, k = e.key; awake();
  if (k === 'Escape') { e.preventDefault(); el.classList.contains('imm') ? leaveFull() : !$('.vfind', el).hidden ? closeFind() : hooks.close(); }
  else if (k === 'f' || k === 'F') { e.preventDefault(); toggleFull(); }
  else if (k === 'ArrowRight' || k === 'PageDown') { e.preventDefault(); go(V.cur + 1, true); }
  else if (k === 'ArrowLeft' || k === 'PageUp') { e.preventDefault(); go(V.cur - 1, true); }
  else if (k === 'Home') { e.preventDefault(); go(1, true); } else if (k === 'End') { e.preventDefault(); go(V.els.length, true); }
  else if (k === ' ') { e.preventDefault(); s.scrollBy({ top: (e.shiftKey ? -1 : 1) * s.clientHeight * .88, behavior: 'smooth' }); }
  else if (k === 'ArrowDown') { e.preventDefault(); s.scrollBy({ top: 90 }); } else if (k === 'ArrowUp') { e.preventDefault(); s.scrollBy({ top: -90 }); }
});
addEventListener('pagehide', () => { if (V) remember(V); });
