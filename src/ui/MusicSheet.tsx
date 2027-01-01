import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { clock } from '@/lib/dates';
import { library } from '@/lib/music';
import { usePremium } from '@/lib/data';
import type { Music } from '@/lib/types';
import { Button, Icon, Row, Sheet, T } from './kit';
import { openPremium } from './premium';
import { Slider } from './Slider';
import { color, space } from './theme';
import { useMusic } from './useMusic';

/** Pick a track, hear it, and set where it starts and how loud it is. */
export function MusicSheet({ value, onDone, onClose }: { value: Music | null; onDone(m: Music | null): void; onClose(): void }) {
  const premium = usePremium();
  const all = useQuery({ queryKey: ['tracks'], queryFn: library.tracks, staleTime: Infinity }).data ?? [];
  // A track that is already on the video stays, even after Premium ended.
  const mayUse = (id: string) => !!premium?.active || id === value?.track;
  const tracks = all.filter((t) => !t.premium || premium?.on || mayUse(t.id));
  const [music, setMusic] = useState(value);
  // The sound follows the finger only once it lifts, so dragging does not restart the track over and over.
  const [heard, setHeard] = useState(value);
  useMusic(heard && music && { ...heard, volume: music.volume }, true);
  const track = tracks.find((t) => t.id === music?.track);
  const pick = (m: Music | null) => {
    setMusic(m);
    setHeard(m);
  };

  return (
    <Sheet open onClose={onClose} title="Music">
      <ScrollView style={{ flexGrow: 0, flexShrink: 1 }}>
        <Row title="No music" onPress={() => pick(null)} right={!music && <Icon name="check" size={20} />} />
        {tracks.map((t) => (
          <Row key={t.id} icon="music" title={t.title} note={`${t.mood}, ${clock(t.seconds)}${t.premium ? '. Premium' : ''}`}
            onPress={() => {
              if (!t.premium || mayUse(t.id)) return pick({ track: t.id, start: 0, volume: music?.volume ?? 0.8 });
              onClose();
              openPremium('track');
            }}
            right={music?.track === t.id ? <Icon name="check" size={20} /> : t.premium && !mayUse(t.id) && <Icon name="lock" size={18} />} />
        ))}
      </ScrollView>
      <View style={{ padding: space.l, gap: space.m, borderTopWidth: 1, borderTopColor: color.border }}>
        {music && track && (
          <>
            <Slider label="Start at" value={music.start} max={track.seconds - 5} step={1} text={clock(music.start)} onChange={(start) => setMusic({ ...music, start })} onDone={(start) => setHeard({ ...music, start })} />
            <Slider label="Volume" value={music.volume} max={1} step={0.05} text={`${Math.round(music.volume * 100)}%`} onChange={(volume) => setMusic({ ...music, volume: Math.round(volume * 100) / 100 })} />
          </>
        )}
        {!music && <T kind="small">Tap a track to hear it. You can use them in videos you save or share too.</T>}
        <Button title="Done" onPress={() => onDone(music)} />
      </View>
    </Sheet>
  );
}
