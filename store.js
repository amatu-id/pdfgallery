// store.js — IndexedDB `amatu-pdfgallery` (ikut tersinkron lewat /amatu.js) + `pt-pdfgallery` untuk file besar (hanya di perangkat ini).
// docs  {id,name,size,pages,hash,added,date,cat,star,ord,note,trash,lock,big}   files  id → Blob PDF   thumbs  id → Blob JPEG
// text  {id,p:[teks per halaman]}   cats  {id,name,color,ord}   reads  {id,at,page}
// Catatan kecil dipisah dari isi file: memberi bintang atau memindah urutan tidak mengirim ulang PDF-nya.
export const BIG_MIN = 50e6;
const SYNC = { name: 'amatu-pdfgallery', stores: { docs: { keyPath: 'id' }, cats: { keyPath: 'id' }, text: { keyPath: 'id' }, reads: { keyPath: 'id' }, files: undefined, thumbs: undefined } };
const DEV = { name: 'pt-pdfgallery', stores: { files: undefined } };
const open_ = new Map();

function open(def) {
  if (open_.has(def.name)) return open_.get(def.name);
  // tanpa nomor versi: basis data bisa sudah dibuat oleh sinkron portal dengan versi lain
  const once = version => new Promise((res, rej) => {
    const r = version ? indexedDB.open(def.name, version) : indexedDB.open(def.name);
    r.onupgradeneeded = () => { for (const [n, o] of Object.entries(def.stores)) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n, o); };
    r.onsuccess = () => {
      const d = r.result;
      if (Object.keys(def.stores).some(n => !d.objectStoreNames.contains(n))) { const v = d.version + 1; d.close(); return once(v).then(res, rej); }
      d.onversionchange = () => { d.close(); open_.delete(def.name); };
      res(d);
    };
    r.onerror = () => rej(r.error);
  });
  const p = once();
  open_.set(def.name, p);
  p.catch(() => open_.delete(def.name));
  return p;
}

async function tx(def, stores, mode, fn) {
  const d = await open(def);
  return new Promise((res, rej) => {
    const t = d.transaction(stores, mode), out = {};
    fn(n => t.objectStore(n), (k, q) => { q.onsuccess = () => { out[k] = q.result; }; });
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('Penyimpanan perangkat penuh'));
  });
}

export const all = async st => (await tx(SYNC, [st], 'readonly', (s, q) => q('r', s(st).getAll()))).r || [];
export const keys = async st => (await tx(SYNC, [st], 'readonly', (s, q) => q('r', s(st).getAllKeys()))).r || [];
export const get = async (st, k) => (await tx(SYNC, [st], 'readonly', (s, q) => q('r', s(st).get(k)))).r;
export const put = (st, v, k) => tx(SYNC, [st], 'readwrite', s => { k === undefined ? s(st).put(v) : s(st).put(v, k); });
export const putMany = (st, list) => list.length ? tx(SYNC, [st], 'readwrite', s => { for (const v of list) s(st).put(v); }) : Promise.resolve();
export const del = (st, k) => tx(SYNC, [st], 'readwrite', s => { s(st).delete(k); });

// File dan catatannya ditulis dalam satu transaksi: tidak pernah ada catatan tanpa file bila penyimpanan penuh di tengah jalan.
export async function addDoc(doc, blob) {
  if (doc.big) {
    await tx(DEV, ['files'], 'readwrite', s => { s('files').put(blob, doc.id); });
    try { await put('docs', doc); } catch (e) { await tx(DEV, ['files'], 'readwrite', s => { s('files').delete(doc.id); }).catch(() => { }); throw e; }
  } else await tx(SYNC, ['docs', 'files'], 'readwrite', s => { s('files').put(blob, doc.id); s('docs').put(doc); });
}
export async function getFile(doc) {
  if (doc.big) return (await tx(DEV, ['files'], 'readonly', (s, q) => q('r', s('files').get(doc.id)))).r || null;
  return (await get('files', doc.id)) || null;
}
export async function hereIds() {
  const a = await keys('files'), b = (await tx(DEV, ['files'], 'readonly', (s, q) => q('r', s('files').getAllKeys()))).r || [];
  return new Set(a.concat(b));
}
export async function wipeDocs(docs) {
  await tx(SYNC, ['docs', 'files', 'thumbs', 'text', 'reads'], 'readwrite', s => { for (const d of docs) for (const n of ['docs', 'files', 'thumbs', 'text', 'reads']) s(n).delete(d.id); });
  const big = docs.filter(d => d.big);
  if (big.length) await tx(DEV, ['files'], 'readwrite', s => { for (const d of big) s('files').delete(d.id); });
}
