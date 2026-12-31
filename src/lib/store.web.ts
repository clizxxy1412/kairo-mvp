import type { Waiting } from './outbox';

let opening: Promise<IDBDatabase> | undefined;
const open = () =>
  (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('repeat-clips', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('clips', { keyPath: 'id' });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }));

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const tx = (await open()).transaction('clips', mode);
  const request = work(tx.objectStore('clips'));
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('Storage is full'));
  });
}

export const store = {
  async put(clip: Waiting): Promise<void> {
    // Ask the browser not to clear this when space runs low. It may say no.
    navigator.storage?.persist?.().catch(() => {});
    await run('readwrite', (s) => s.put(clip));
  },
  all: () => run<Waiting[]>('readonly', (s) => s.getAll()),
  async remove(id: string): Promise<void> {
    await run('readwrite', (s) => s.delete(id) as IDBRequest<unknown>);
  },
  async free(): Promise<number | null> {
    const e = await navigator.storage?.estimate?.().catch(() => null);
    return e?.quota ? e.quota - (e.usage ?? 0) : null;
  },
};
