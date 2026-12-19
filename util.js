// util.js — ikon, format, dialog, menu, dan pemberitahuan.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const touchy = () => matchMedia('(hover: none)').matches;

const I = {
  plus: 'M12 5v14M5 12h14', menu: 'M4 7h16M4 12h16M4 17h16', search: 'M10.500 4a6.500 6.500 0 1 1 0 13 6.500 6.500 0 0 1 0-13zM15.300 15.300 20 20', x: 'M6 6l12 12M18 6 6 18',
  shelf: 'M4 19.500h16M6 19.500v-13h4v13M10 19.500V4.500h4v15M14.500 8l3.400-.8 2.100 12.300', star: 'm12 4 2.500 5.100 5.500.8-4 3.900.9 5.500-4.900-2.600-4.900 2.600.9-5.500-4-3.900 5.500-.8z',
  clock: 'M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16zM12 8v4.500l3 1.800', trash: 'M5 7h14M9.500 7V4.500h5V7M7 7l.8 12.500h8.400L17 7M10.300 10.500v6M13.700 10.500v6', tag: 'M4 5v6.500l8.500 8.500 7-7L11 4.500H4.500zM8 8.500h.01',
  cal: 'M5 6h14v13.500H5zM5 10h14M8.500 4v3.500M15.500 4v3.500', sort: 'M7.500 5v14M4.500 16l3 3 3-3M13 7h7M13 12h5M13 17h3', grid: 'M5 5h5.500v5.500H5zM13.500 5H19v5.500h-5.500zM5 13.500h5.500V19H5zM13.500 13.500H19V19h-5.500z',
  list: 'M9 6.500h11M9 12h11M9 17.500h11M4.500 6.500h.01M4.500 12h.01M4.500 17.500h.01', check: 'm5 12.500 4.500 4.500L19 7.500', pick: 'M4 6h8M4 12h6M4 18h6M13 15.500l2.800 2.800L21 12.500', more: 'M6 12h.01M12 12h.01M18 12h.01',
  down: 'M12 4v11M7.500 10.500 12 15l4.500-4.500M5 19.500h14', edit: 'm5 19 .8-3.800L16 5l3 3L8.800 18.200zM14 7l3 3', info: 'M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16zM12 11v5M12 8h.01', back: 'm14.500 5-7 7 7 7', next: 'm9.500 5 7 7-7 7',
  full: 'M4.500 9V4.500H9M15 4.500h4.500V9M19.500 15v4.500H15M9 19.500H4.500V15', small: 'M9 4.500V9H4.500M19.500 9H15V4.500M15 19.500V15h4.500M4.500 15H9v4.500', minus: 'M5 12h14', share: 'M12 14.500V4M8 7.500 12 4l4 3.500M6.500 11.500H5v8.500h14v-8.500h-1.500',
  print: 'M7 9V4.500h10V9M7 16H4.500V9h15v7H17M7 13.500h10v6H7z', rot: 'M19 12a7 7 0 1 1-2.200-5.100L19 9M19 4.500V9h-4.500', undo: 'M8.500 5 4.500 9l4 4M4.500 9H14a5 5 0 0 1 0 10h-3', lock: 'M6.500 11h11v8.500h-11zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
  cloud: 'M7 18.500a4 4 0 0 1-.4-8 5.500 5.500 0 0 1 10.600-.9A4.300 4.300 0 0 1 17 18.500M12 12v7M9.500 16.500 12 19l2.500-2.500', device: 'M5 5h14v10H5zM3 19h18', pages: 'M8 4h11v13H8zM8 8H5v12h11v-3', first: 'M6 5v14M18 12H10M13.500 8.500 10 12l3.500 3.500', last: 'M18 5v14M6 12h8M10.500 8.500 14 12l-3.500 3.500',
  fitw: 'M4 5v14M20 5v14M7 12h10M9.500 9.500 7 12l2.500 2.500M14.500 9.500 17 12l-2.500 2.500', sun: 'M12 8.500a3.500 3.500 0 1 1 0 7 3.500 3.500 0 0 1 0-7zM12 3.500v2M12 18.500v2M3.500 12h2M18.500 12h2M6 6l1.400 1.400M16.600 16.600 18 18M18 6l-1.400 1.400M7.400 16.600 6 18'
};
export const ic = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${I[n]}"/></svg>`;

const nf = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
export const num = n => nf.format(n);
export const fmtSize = b => b < 1e3 ? b + ' B' : b < 1e6 ? nf.format(Math.round(b / 1e3)) + ' KB' : b < 1e9 ? nf.format(b / 1e6) + ' MB' : nf.format(b / 1e9) + ' GB';
export const fmtDate = t => new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
export const dayKey = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
export const fromDay = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12).getTime(); };
export const monthName = k => { const [y, m] = k.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }); };
export const baseName = n => String(n).replace(/\.pdf$/i, '').trim() || 'Tanpa nama';
export const fileName = n => (String(n).replace(/[\/\\:*?"<>|\u0000-\u001f]+/g, '-').replace(/^\.+/, '').trim().slice(0, 180) || 'dokumen') + '.pdf';

export function saveBlob(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

let toastT = 0;
export function toast(msg, action, ms) {
  const el = $('#toast'); clearTimeout(toastT);
  el.innerHTML = `<span>${esc(msg)}</span>`;
  if (action) { const b = document.createElement('button'); b.type = 'button'; b.textContent = action[0]; b.onclick = () => { el.hidden = true; action[1](); }; el.append(b); }
  // dalam layar penuh browser hanya elemen itu yang tampil
  (document.fullscreenElement || document.body).append(el);
  el.hidden = false; toastT = setTimeout(() => { el.hidden = true; }, ms || (action ? 7000 : 3200));
}

export function dialog(html, cls = '') {
  const d = document.createElement('dialog'); d.className = 'dlg ' + cls; d.innerHTML = html;
  (document.fullscreenElement || document.body).append(d); d.showModal();
  d.addEventListener('close', () => d.remove());
  d.addEventListener('pointerdown', e => { if (e.target === d) d.close(); });
  d.addEventListener('click', e => { if (e.target.closest('[data-x]')) d.close(); });
  return d;
}
export function ask(title, body, ok, danger) {
  return new Promise(res => {
    const d = dialog(`<h2>${esc(title)}</h2><p>${esc(body)}</p><div class="row end"><button type="button" class="btn" data-x>Batal</button><button type="button" class="btn ${danger ? 'bad' : 'main'}" data-ok>${esc(ok)}</button></div>`);
    let yes = false; $('[data-ok]', d).onclick = () => { yes = true; d.close(); };
    d.addEventListener('close', () => res(yes));
  });
}
export function prompt_(title, { value = '', label = '', ok = 'Simpan', type = 'text', note = '', extra = '' } = {}) {
  return new Promise(res => {
    const d = dialog(`<form method="dialog"><h2>${esc(title)}</h2>${note ? `<p>${esc(note)}</p>` : ''}<label class="fld"><span>${esc(label)}</span><input name="v" type="${type}" value="${esc(value)}" maxlength="200" autocomplete="off"></label>${extra}
      <div class="row end"><button type="button" class="btn" data-x>Batal</button><button class="btn main" value="ok">${esc(ok)}</button></div></form>`);
    const i = $('input[name=v]', d); i.focus(); i.select();
    d.addEventListener('close', () => res(d.returnValue === 'ok' ? { v: type === 'password' ? i.value : i.value.trim(), form: new FormData($('form', d)) } : null));
  });
}

// items: {t, i, f, on, bad, dot, hint} | '-' | {h:'judul'} | {el: HTMLElement}
let pop = null;
export function closeMenu() { if (pop) { const p = pop; pop = null; p.el.remove(); removeEventListener('pointerdown', p.out, true); removeEventListener('keydown', p.key, true); p.from && p.from.isConnected && p.from.setAttribute('aria-expanded', 'false'); } }
export function menu(anchor, items, opt = {}) {
  const same = pop && pop.from === anchor && anchor instanceof Element; closeMenu(); if (same) return;
  const el = document.createElement('div'); el.className = 'pop'; el.setAttribute('role', 'menu');
  for (const it of items.filter(Boolean)) {
    if (it === '-') { el.append(document.createElement('hr')); continue; }
    if (it.h) { const h = document.createElement('h4'); h.textContent = it.h; el.append(h); continue; }
    if (it.el) { el.append(it.el); continue; }
    const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem'); if (it.bad) b.className = 'bad';
    b.innerHTML = (it.dot ? `<i class="dot" style="--c:${it.dot}"></i>` : it.i ? ic(it.i) : '<i class="gap"></i>') + `<span>${esc(it.t)}</span>` + (it.hint ? `<small>${esc(it.hint)}</small>` : '') + (it.on ? ic('check', 'on') : '');
    b.onclick = () => { closeMenu(); it.f(); };
    el.append(b);
  }
  (document.fullscreenElement || document.body).append(el);
  const r = anchor instanceof Element ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y };
  const w = el.offsetWidth, h = el.offsetHeight, m = 8;
  let x = opt.right || r.left + w > innerWidth - m ? r.right - w : r.left, y = r.bottom + 6;
  if (y + h > innerHeight - m) y = r.top - h - 6 >= m ? r.top - h - 6 : Math.max(m, innerHeight - h - m);
  el.style.left = clamp(x, m, Math.max(m, innerWidth - w - m)) + 'px'; el.style.top = y + 'px';
  const btns = () => $$('button', el);
  const p = { el, from: anchor, out: e => { if (!el.contains(e.target) && !(anchor instanceof Element && anchor.contains(e.target))) closeMenu(); }, key: e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeMenu(); anchor instanceof Element && anchor.focus(); }
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !/INPUT|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); e.stopImmediatePropagation(); const l = btns(), i = l.indexOf(document.activeElement); (l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length] || l[0])?.focus(); }
  } };
  pop = p; addEventListener('pointerdown', p.out, true); addEventListener('keydown', p.key, true);
  if (anchor instanceof Element) anchor.setAttribute('aria-expanded', 'true');
  if (!touchy() && btns()[0]) btns()[0].focus({ preventScroll: true });
  return el;
}
