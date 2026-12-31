// Plays a timelapse in the iOS and Android app. The browser version draws to a canvas.
import { Image } from 'expo-image';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import { toBase64 } from '@/lib/bytes';
import { FPS, type Frame } from '@/lib/pack';

export type FlipbookProps = { frames: Frame[]; playing: boolean; onFrame?(index: number): void; fit?: 'cover' | 'contain' };

export function Flipbook({ frames, playing, onFrame, fit = 'cover' }: FlipbookProps) {
  const uris = useMemo(() => frames.map((f) => `data:image/jpeg;base64,${toBase64(f.jpeg)}`), [frames]);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!playing || uris.length < 2) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % uris.length), 1000 / FPS);
    return () => clearInterval(timer);
  }, [playing, uris]);
  useEffect(() => onFrame?.(index), [index]);

  return <Image source={{ uri: uris[index] }} style={StyleSheet.absoluteFill} contentFit={fit} cachePolicy="memory" />;
}
