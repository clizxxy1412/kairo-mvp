// Clips waiting to be uploaded, on this phone's own storage. The browser keeps them
// in IndexedDB; see store.web.ts.
import { Directory, File, Paths } from 'expo-file-system';
import type { Waiting } from './outbox';

const root = () => {
  const dir = new Directory(Paths.document, 'clips');
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
};

export const store = {
  async put({ media, cover, ...meta }: Waiting): Promise<void> {
    const dir = new Directory(root(), meta.id);
    if (!dir.exists) dir.create();
    await new File(dir, 'media').write(media);
    await new File(dir, 'cover').write(cover);
    // Written last: a folder without it is a clip that was cut off, and is skipped.
    await new File(dir, 'meta.json').write(JSON.stringify(meta));
  },
  async all(): Promise<Waiting[]> {
    const found: Waiting[] = [];
    for (const dir of root().list()) {
      if (!(dir instanceof Directory)) continue;
      const meta = new File(dir, 'meta.json');
      if (!meta.exists) continue;
      found.push({ ...JSON.parse(await meta.text()), media: await new File(dir, 'media').bytes(), cover: await new File(dir, 'cover').bytes() });
    }
    return found;
  },
  async remove(id: string): Promise<void> {
    const dir = new Directory(root(), id);
    if (dir.exists) dir.delete();
  },
  /** Bytes left on the phone, or null when it will not say. */
  free: async (): Promise<number | null> => Paths.availableDiskSpace,
};
