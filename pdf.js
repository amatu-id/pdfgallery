// pdf.js — membuka PDF dengan pdf.js (Mozilla), sampul, dan teks untuk pencarian.
import * as pdfjs from './lib/pdf.min.mjs';
export { pdfjs };
const LIB = new URL('./lib/', import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = LIB + 'pdf.worker.min.mjs';

// askPw(salah) → kata sandi atau null. Tanpa askPw: melempar PasswordException.
export async function openPdf(blob, askPw) {
  for (let pw, n = 0; ;) {
    const task = pdfjs.getDocument({ data: await blob.arrayBuffer(), password: pw, cMapUrl: LIB + 'cmaps/', cMapPacked: true, standardFontDataUrl: LIB + 'standard_fonts/', isEvalSupported: false });
    try { return await task.promise; }
    catch (e) {
      task.destroy().catch(() => { });
      if (!e || e.name !== 'PasswordException' || !askPw) throw e;
      pw = await askPw(n++ > 0);
      if (pw == null) { const x = new Error('Dibatalkan'); x.name = 'Cancelled'; throw x; }
    }
  }
}
export function closePdf(pdf) { if (pdf) pdf.loadingTask.destroy().catch(() => { }); }

export async function cover(pdf, w = 400) {
  const pg = await pdf.getPage(1), v1 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: Math.min(w / v1.width, w * 1.5 / v1.height) });
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(vp.width)); c.height = Math.max(1, Math.round(vp.height));
  const x = c.getContext('2d', { alpha: false }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  await pg.render({ canvasContext: x, viewport: vp, intent: 'print' }).promise;   // 'print': tetap jalan saat tab tidak terlihat
  const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .82)); c.width = c.height = 0;
  return b;
}
export const joinText = tc => tc.items.filter(i => i.str !== undefined).map(i => i.str + (i.hasEOL ? ' ' : '')).join('');
// teks per halaman, dibatasi supaya catatan di akun tetap kecil
export async function texts(pdf, max = 200000) {
  const out = []; let n = 0;
  for (let i = 1; i <= pdf.numPages && n < max; i++) {
    const pg = await pdf.getPage(i), t = joinText(await pg.getTextContent()).replace(/\s+/g, ' ').trim().slice(0, max - n);
    out.push(t); n += t.length; if (i > 1) pg.cleanup();
  }
  return out;
}
