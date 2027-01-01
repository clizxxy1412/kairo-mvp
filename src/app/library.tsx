import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { clipFrames, useLibrary, usePremium } from '@/lib/data';
import { dateOf, length } from '@/lib/dates';
import { canExport } from '@/lib/exportClip';
import { held } from '@/lib/pack';
import type { Clip } from '@/lib/types';
import { Flipbook } from '@/ui/Flipbook';
import { Button, Empty, Failed, Header, IconButton, Loading, OnMedia, Sheet, T } from '@/ui/kit';
import { goBack } from '@/ui/nav';
import { openPremium } from '@/ui/premium';
import { ShareClip } from '@/ui/ShareClip';
import { ClipThumb } from '@/ui/TodayCard';
import { color, radius, space } from '@/ui/theme';
import { SHAPE } from '@/ui/useFit';

const FREE_DAYS = 30;

/** The clips as they were filmed, newest first. Everyone can go back 30 days, and Premium members all the way. */
export default function Library() {
  const clips = useLibrary();
  const premium = usePremium();
  const [open, setOpen] = useState<Clip | null>(null);
  const all = clips.data?.pages.flat() ?? [];
  const since = new Date(Date.now() - FREE_DAYS * 86400e3).toISOString();
  const shown = premium?.active ? all : all.filter((c) => c.recorded_at > since);
  const locked = !premium?.active && shown.length < all.length;
  return (
    <>
      <Header title="Clip library" left={<IconButton name="back" label="Back" onPress={goBack} />} />
      {clips.isPending || !premium ? <Loading /> : clips.error && !clips.data ? <Failed error={clips.error} retry={clips.refetch} /> : (
        <FlatList
          data={shown}
          numColumns={4}
          keyExtractor={(c) => c.id}
          columnWrapperStyle={{ gap: space.s }}
          contentContainerStyle={{ flexGrow: 1, padding: space.l, paddingTop: 0, gap: space.m }}
          renderItem={({ item }) => (
            <View style={s.cell}>
              <ClipThumb wide clip={item} label={`${item.focus || (item.kind === 'photo' ? 'Photo' : 'Clip')}, ${dateOf(item.recorded_at)}`} onPress={() => setOpen(item)} />
              <T kind="tiny" numberOfLines={1}>{dateOf(item.recorded_at, true)}</T>
            </View>
          )}
          onEndReached={() => !locked && clips.hasNextPage && !clips.isFetchingNextPage && clips.fetchNextPage()}
          ListEmptyComponent={locked ? undefined : <Empty title="No clips yet" body="Everything you film is kept here, just as you filmed it." />}
          ListFooterComponent={locked ? (
            <View style={s.more}>
              <T kind="strong">You have older clips too</T>
              <T kind="small">They are safe. {premium.on ? `Everyone can go back ${FREE_DAYS} days here, and Premium opens the rest.` : `For now this page goes back ${FREE_DAYS} days.`} Your posted daily videos always stay on your profile.</T>
              {premium.on && <Button small title="See Premium" icon="crown" onPress={() => openPremium('library')} />}
            </View>
          ) : clips.isFetchingNextPage ? <Loading /> : undefined}
        />
      )}
      {open && <OneClip key={open.id} clip={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function OneClip({ clip, onClose }: { clip: Clip; onClose(): void }) {
  const frames = useQuery({ queryKey: ['libraryClip', clip.id], queryFn: () => clipFrames(clip), staleTime: Infinity, gcTime: 60_000 });
  const [saving, setSaving] = useState(false);
  if (saving && frames.data) return <ShareClip info={{ workout: clip.focus }} frames={held(frames.data)} onClose={onClose} />;
  return (
    <Sheet open onClose={onClose} title={dateOf(clip.recorded_at)}>
      <View style={{ padding: space.l, gap: space.m }}>
        <View style={s.stage}>
          {frames.error ? <OnMedia><T style={{ padding: space.l }}>{frames.error.message}</T></OnMedia>
            : !frames.data ? <Loading /> : <View style={s.video}><Flipbook frames={frames.data} playing fit="contain" /></View>}
        </View>
        {(!!clip.focus || clip.duration_s > 0) && <T>{[clip.focus, clip.duration_s > 0 && length(clip.duration_s)].filter(Boolean).join(', ')}</T>}
        {clip.kind === 'timelapse' && canExport() && <Button title="Save or share video" icon="download" disabled={!frames.data} onPress={() => setSaving(true)} />}
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  cell: { flex: 1, maxWidth: '24%', gap: space.xs },
  more: { padding: space.l, gap: space.s, borderRadius: radius.button, backgroundColor: color.accentSoft, alignItems: 'flex-start' },
  stage: { height: 360, borderRadius: radius.button, overflow: 'hidden', backgroundColor: color.media, justifyContent: 'center' },
  video: { height: '100%', aspectRatio: SHAPE, alignSelf: 'center' },
});
