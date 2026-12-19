// zip.js — ZIP tanpa kompresi (PDF sudah terkompres). Isi file tetap berupa Blob, jadi ratusan MB tidak dimuat ke memori sekaligus.
const T = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
async function crc(blob) {
  let c = 0xffffffff;
  for (let a = 0; a < blob.size; a += 8e6) { const b = new Uint8Array(await blob.slice(a, a + 8e6).arrayBuffer()); for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); }
  return (c ^ 0xffffffff) >>> 0;
}
export const ZIP_MAX = 4e9;
// files: [{name, blob, date}]
export async function zip(files, onStep) {
  const enc = new TextEncoder(), parts = [], dir = [];
  let at = 0, dirSize = 0;
  for (const [i, f] of files.entries()) {
    const n = enc.encode(f.name), d = new Date(f.date || Date.now()), sum = await crc(f.blob);
    const time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, day = Math.max(0, d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate();
    const head = (sig, len) => { const v = new DataView(new ArrayBuffer(len)); v.setUint32(0, sig, true); return v; };
    const common = (v, o) => {
      v.setUint16(o, 20, true); v.setUint16(o + 2, 0x0800, true); v.setUint16(o + 4, 0, true); v.setUint16(o + 6, time, true); v.setUint16(o + 8, day, true);
      v.setUint32(o + 10, sum, true); v.setUint32(o + 14, f.blob.size, true); v.setUint32(o + 18, f.blob.size, true); v.setUint16(o + 22, n.length, true);
    };
    const l = head(0x04034b50, 30); common(l, 4);
    const c = head(0x02014b50, 46); c.setUint16(4, 20, true); common(c, 6); c.setUint32(42, at, true);
    parts.push(l, n, f.blob); dir.push(c, n);
    at += 30 + n.length + f.blob.size; dirSize += 46 + n.length;
    onStep && onStep(i + 1, files.length);
  }
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, dirSize, true); e.setUint32(16, at, true);
  return new Blob([...parts, ...dir, e], { type: 'application/zip' });
}
