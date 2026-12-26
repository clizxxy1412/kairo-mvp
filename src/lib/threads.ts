import type { Comment } from './types';

/** Comments oldest first with the pinned one on top, each followed by its replies. */
export function threads(all: Comment[]): { top: Comment; replies: Comment[] }[] {
  const ids = new Set(all.map((c) => c.id));
  return all
    // A reply whose start is hidden, because you blocked that person, stands alone.
    .filter((c) => !c.parent_id || !ids.has(c.parent_id))
    .map((top) => ({ top, replies: all.filter((c) => c.parent_id === top.id) }))
    .sort((a, b) => Number(b.top.pinned) - Number(a.top.pinned));
}
