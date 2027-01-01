import { useEffect, useRef, useState } from 'react';
import { FPS, type Say } from '@/lib/pack';
import { ClipText } from './ClipText';
import type { FlipbookProps } from './Flipbook';

export function Flipbook({ frames, playing, onFrame, fit = 'cover' }: FlipbookProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const state = useRef({ index: 0, playing });
  state.current.playing = playing;
  const [say, setSay] = useState<Say>();

  useEffect(() => {
    // A photo that is held is the same picture many times over, so load each one once.
    const made = new Map<Uint8Array, HTMLImageElement>();
    const images = frames.map(({ jpeg }) => {
      if (!made.has(jpeg)) made.set(jpeg, Object.assign(new Image(), { src: URL.createObjectURL(new Blob([jpeg as BlobPart], { type: 'image/jpeg' })) }));
      return made.get(jpeg)!;
    });
    state.current.index = 0;
    let drawn = -1;
    let last = 0;
    let raf = requestAnimationFrame(function tick(now) {
      raf = requestAnimationFrame(tick);
      const s = state.current;
      const c = canvas.current;
      if (!c || (drawn >= 0 && (!s.playing || now - last < 1000 / FPS))) return;
      const next = drawn < 0 ? 0 : (drawn + 1) % images.length;
      const img = images[next];
      if (!img?.complete || !img.naturalWidth) return;
      if (c.width !== img.naturalWidth) c.width = img.naturalWidth;
      if (c.height !== img.naturalHeight) c.height = img.naturalHeight;
      c.getContext('2d')!.drawImage(img, 0, 0);
      drawn = s.index = next;
      last = now;
      const words = frames[next].say;
      setSay((old) => (old?.text === words?.text && old?.y === words?.y ? old : words));
      onFrame?.(next);
    });
    return () => {
      cancelAnimationFrame(raf);
      made.forEach((img) => URL.revokeObjectURL(img.src));
    };
  }, [frames]);

  return (
    <>
      <canvas ref={canvas} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: fit }} />
      <ClipText say={say} />
    </>
  );
}
