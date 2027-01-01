// Every clip is written to the phone the moment filming stops, then uploaded. It
// leaves the phone only once the server has it, so a crash, a lost connection or a
// closed app cannot lose it. Sending twice is safe: the clip's id is made here.
import { api } from './api';
import { queries, refresh } from './data';
import { store } from './store';
import type { ClipLook, NewClip } from './types';

export type Waiting = NewClip & { user_id: string };

const KEY = ['waiting'];
let list: Waiting[] | null = null;
let sending: Promise<void> | null = null;

const publish = () => queries.setQueryData(KEY, [...(list ?? [])]);

export async function waiting(): Promise<Waiting[]> {
  if (!list) {
    const found = await store.all().catch((e) => {
      console.warn('Saved clips could not be read', e);
      return [] as Waiting[];
    });
    // Clips kept while the phone was being read are already in the list.
    const kept: Waiting[] = list ?? [];
    list = [...found.filter((f) => !kept.some((k) => k.id === f.id)), ...kept];
  }
  return [...list];
}

/** Resolves once the clip is safe somewhere. If it is not, it throws and the caller still has it. */
export async function keep(clip: Waiting) {
  await waiting();
  const without = () => list!.filter((c) => c.id !== clip.id);
  try {
    await store.put(clip);
  } catch (e) {
    console.warn('No room on the phone, uploading straight away', e);
    try {
      await api.saveClip(clip);
      refresh('clips', 'crew', 'streak');
      return;
    } catch {
      throw new Error('Your phone is full and the upload did not go through. Free some space or find a connection, then try again.');
    }
  }
  list = [...without(), clip];
  publish();
  send();
}

/** Uploads what is waiting for this person, oldest first. One run at a time. */
export const send = (): Promise<void> =>
  (sending ??= (async () => {
    let sent = 0;
    try {
      const me = api.userId();
      for (const clip of await waiting()) {
        if (clip.user_id !== me) continue;
        // It may have been edited or thrown away while the others uploaded.
        const now = list!.find((c) => c.id === clip.id);
        if (!now) continue;
        try {
          await api.saveClip(now);
        } catch (e) {
          // One clip that cannot go must not hold back the rest.
          console.log('A clip is still waiting to upload', e);
          continue;
        }
        await drop(clip.id);
        sent++;
      }
    } catch (e) {
      console.warn('Uploads stopped', e);
    } finally {
      sending = null;
      if (sent) refresh('clips', 'crew', 'streak');
    }
  })());

export async function drop(id: string) {
  list = (list ?? []).filter((c) => c.id !== id);
  await store.remove(id).catch((e) => console.warn('Could not clear a clip from the phone', e));
  publish();
}

/** Returns false when the clip has already been uploaded. */
export async function editWaiting(id: string, change: { focus: string } | ClipLook): Promise<boolean> {
  const clip = list?.find((c) => c.id === id);
  if (!clip) return false;
  const next = { ...clip, ...change };
  list = list!.map((c) => (c.id === id ? next : c));
  await store.put(next).catch(() => {});
  publish();
  return true;
}
