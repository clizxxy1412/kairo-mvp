import type { Frame } from './pack';
import type { Saved } from './draft';

type Meta = Omit<Saved, 'frames'>;

let opening: Promise<IDBDatabase> | undefined;
const open = () =>
  (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('kairo-draft', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('frames', { keyPath: 't' });
      r.result.createObjectStore('meta');
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }));

async function run<T>(mode: IDBTransactionMode, work: (tx: IDBTransaction) => T): Promise<T> {
  const tx = (await open()).transaction(['frames', 'meta'], mode);
  const result = work(tx);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
  return result;
}

// A draft is a safety net: if storage is full or blocked, recording carries on.
const quiet = <A extends unknown[]>(f: (...a: A) => Promise<unknown>) => async (...a: A): Promise<void> => {
  try {
    await f(...a);
  } catch (e) {
    console.warn('Draft not saved', e);
  }
};

export const draft = {
  save: quiet((meta: Meta, added?: Frame, dropped: Frame[] = []) =>
    run('readwrite', (tx) => {
      tx.objectStore('meta').put(meta, 'meta');
      if (added) tx.objectStore('frames').put(added);
      for (const f of dropped) tx.objectStore('frames').delete(f.t);
    }),
  ),
  async load(): Promise<Saved | null> {
    try {
      const [meta, frames] = await run('readonly', (tx) => [
        tx.objectStore('meta').get('meta') as IDBRequest<Meta | undefined>,
        tx.objectStore('frames').getAll() as IDBRequest<Frame[]>,
      ] as const);
      if (!meta.result || !frames.result.length) return null;
      return { ...meta.result, frames: frames.result };
    } catch {
      return null;
    }
  },
  clear: quiet(() =>
    run('readwrite', (tx) => {
      tx.objectStore('meta').clear();
      tx.objectStore('frames').clear();
    }),
  ),
};
