import { useWindowDimensions } from 'react-native';
import { MAX_WIDTH } from './kit';

/** Everything filmed here has this shape. */
export const SHAPE = 9 / 16;
/** How much of a picture may be lost off the edges before showing all of it is better. */
const MOST = 1.35;

/** Fills a full-screen space with a video, unless that would cut off a lot of it. */
export function useFit(height: number): 'cover' | 'contain' {
  const { width } = useWindowDimensions();
  const ratio = Math.min(width, MAX_WIDTH) / Math.max(1, height) / SHAPE;
  return Math.max(ratio, 1 / ratio) <= MOST ? 'cover' : 'contain';
}
