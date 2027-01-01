// Plays a timelapse in the iOS and Android app. The browser version draws to a canvas.
import { Image } from 'expo-image';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import { toBase64 } from '@/lib/bytes';
import { FPS, type Frame } from '@/lib/pack';
import { ClipText } from './ClipText';

export type FlipbookProps = { frames: Frame[]; playing: boolean; onFrame?(index: number): void; fit?: 'cover' | 'contain' };

export function Flipbook({ frames, playing, onFrame, fit = 'cover' }: FlipbookProps) {
  // A photo that is held is the same picture many times over.
  const uris = useMemo(() => {
    const made = new Map<Uint8Array, string>();
    return frames.map(({ jpeg }) => {
      if (!made.has(jpeg)) made.set(jpeg, `data:image/jpeg;base64,${toBase64(jpeg)}`);
      return made.get(jpeg)!;
    });
  }, [frames]);
  const [index, setIndex] = useState(0);
  const at = index % uris.length;

  useEffect(() => {
    if (!playing || uris.length < 2) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % uris.length), 1000 / FPS);
    return () => clearInterval(timer);
  }, [playing, uris]);
  useEffect(() => onFrame?.(at), [at]);

  return (
    <>
      <Image source={{ uri: uris[at] }} style={StyleSheet.absoluteFill} contentFit={fit} cachePolicy="memory" />
      <ClipText say={frames[at]?.say} />
    </>
  );
}
