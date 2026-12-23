// The unfinished workout, kept so a reload or a crash does not lose it.
// Only the web version stores it; see draft.web.ts.
import type { Frame } from './pack';

export type Saved = { workout: string; startedAt: string; elapsed: number; interval: number; frames: Frame[] };
type Meta = Omit<Saved, 'frames'>;

export const draft = {
  async save(_meta: Meta, _added?: Frame, _dropped?: Frame[]): Promise<void> {},
  async load(): Promise<Saved | null> {
    return null;
  },
  async clear(): Promise<void> {},
};
