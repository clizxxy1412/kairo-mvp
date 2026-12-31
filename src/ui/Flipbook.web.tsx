import { useEffect, useRef } from 'react';
import { FPS } from '@/lib/pack';
import type { FlipbookProps } from './Flipbook';

export function Flipbook({ frames, playing, onFrame, fit = 'cover' }: FlipbookProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const state = useRef({ index: 0, playing });
  state.current.playing = playing;

  useEffect(() => {
    const urls = frames.map((f) => URL.createObjectURL(new Blob([f.jpeg as BlobPart], { type: 'image/jpeg' })));
    const images = urls.map((u) => Object.assign(new Image(), { src: u }));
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
      onFrame?.(next);
    });
    return () => {
      cancelAnimationFrame(raf);
      urls.forEach(URL.revokeObjectURL);
    };
  }, [frames]);

  return <canvas ref={canvas} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: fit }} />;
}
