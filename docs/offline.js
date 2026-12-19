// Offline-Kopien von Dokumenten im Browser-Speicher (IndexedDB) – nur auf diesem Gerät.
const DB = 'familie-dokumente', STORE = 'files';
let dbp;
function db() {
  dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode); const s = t.objectStore(STORE);
    const r = fn(s); t.oncomplete = () => res(r?.result); t.onerror = () => rej(t.error);
  });
}
export const getCopy = (id) => tx('readonly', s => s.get(id));
export const putCopy = (rec) => tx('readwrite', s => s.put({ ...rec, savedAt: Date.now() }));
export const deleteCopy = (id) => tx('readwrite', s => s.delete(id));
export const clearCopies = () => tx('readwrite', s => s.clear());
export async function listCopies() {
  const all = await tx('readonly', s => s.getAll());
  return (all || []).map(({ blob, ...rest }) => ({ ...rest, bytes: blob?.size || 0 }));
}
