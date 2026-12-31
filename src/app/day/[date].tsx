import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { clipsOn } from '@/lib/daily';
import { refresh, useClips, useHasDaily } from '@/lib/data';
import { length, today } from '@/lib/dates';
import { titleOfTrack } from '@/lib/music';
import { drop, send } from '@/lib/outbox';
import { buildDay, postDay } from '@/lib/postDay';
import type { Clip, Music, Post } from '@/lib/types';
import { Flipbook } from '@/ui/Flipbook';
import { Button, Empty, Failed, Field, Header, Icon, IconButton, Loading, OnMedia, Row, T, toast } from '@/ui/kit';
import { MusicSheet } from '@/ui/MusicSheet';
import { goBack } from '@/ui/nav';
import { attempt } from '@/ui/PostMenu';
import { Timer } from '@/ui/PostView';
import { ClipThumb, nameOfDay } from '@/ui/TodayCard';
import { color, radius, space } from '@/ui/theme';
import { setMuted, useMusic, useMuted } from '@/ui/useMusic';

/** One day's clips, put together. Preview it, change it, and post it as one video. */
export default function DayScreen() {
  const { date } = useLocalSearchParams<{ date: string }>();
  const ready = useHasDaily();
  const clips = useClips();
  const before = useQuery({ queryKey: ['posts', 'daily', date], queryFn: () => api.dailyOn(date), enabled: ready });
  const day = clipsOn(clips.data ?? [], date);
  const title = /^\d{4}-\d\d-\d\d$/.test(date) ? nameOfDay(date) : 'Day';
  const error = clips.error ?? before.error;
  return (
    <>
      <Header title={title} left={<IconButton name="back" label="Back" onPress={goBack} />} />
      {error && !day.length ? <Failed error={error} retry={() => {
        clips.refetch();
        before.refetch();
      }} />
        : !clips.data || (ready && before.isPending) ? <Loading />
        : !day.length ? (
          <Empty title="No clips yet" body="Training, recovery, food: anything you film goes into one video for the day.">
            {date === today() && <Button title="Record" icon="camera" onPress={() => router.replace('/record')} />}
          </Empty>
        ) : <Editor key={before.data?.media_path ?? 'new'} date={date} clips={day} before={before.data ?? null} />}
    </>
  );
}

function Editor({ date, clips, before }: { date: string; clips: Clip[]; before: Post | null }) {
  const [order, setOrder] = useState(() => clips.map((c) => c.id));
  const [out, setOut] = useState(() => new Set(clips.filter((c) => c.state === 'left_out').map((c) => c.id)));
  const [picked, setPicked] = useState<string | null>(null);
  const [caption, setCaption] = useState(before?.caption ?? '');
  const [visibility, setVisibility] = useState<Post['visibility']>(before?.visibility ?? 'friends');
  const [music, setMusic] = useState<Music | null>(before?.music ?? null);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const muted = useMuted();
  const timer = useRef<{ show(i: number): void }>(null);

  // Clips that arrive while this is open go to the end.
  const list = useMemo(() => {
    const known = order.flatMap((id) => clips.find((c) => c.id === id) ?? []);
    return [...known, ...clips.filter((c) => !order.includes(c.id))];
  }, [order, clips]);
  const use = list.filter((c) => !out.has(c.id));
  const key = use.map((c) => c.id).join();
  const video = useQuery({ queryKey: ['day', date, key], queryFn: () => buildDay(use), enabled: !!use.length, staleTime: Infinity, gcTime: 0, placeholderData: (old) => old });
  useMusic(music, !muted && !choosing && !!video.data);

  const clip = list.find((c) => c.id === picked);
  const at = clip ? list.indexOf(clip) : -1;
  const waiting = use.filter((c) => c.waiting).length;
  const seconds = use.reduce((n, c) => n + c.duration_s, 0);
  useEffect(() => {
    if (waiting) send();
  }, []);

  const move = (by: number) => {
    const ids = list.map((c) => c.id);
    [ids[at], ids[at + by]] = [ids[at + by], ids[at]];
    setOrder(ids);
  };
  const toggle = (id: string) => {
    const next = new Set(out);
    if (!next.delete(id)) next.add(id);
    setOut(next);
  };
  const remove = (c: Clip) =>
    attempt(async () => {
      if (c.waiting) await drop(c.id);
      else await api.deleteClip(c);
    }, 'Clip deleted.', () => {
      setPicked(null);
      refresh('clips', 'crew', 'streak');
    });
  const post = async () => {
    setBusy(true);
    try {
      if (waiting) {
        await send();
        refresh('clips');
        return toast('Some clips are still uploading. Try again in a moment, or leave them out.');
      }
      if (await postDay(date, use, list.filter((c) => out.has(c.id) && !c.waiting), { caption: caption.trim(), visibility, music, before })) {
        toast(before ? 'Video updated.' : visibility === 'private' ? 'Saved. Only you can see it.' : 'Posted to your friends.');
        goBack();
      } else toast('This day was already posted from somewhere else. Here is the latest version.');
    } catch (e) {
      toast(e as Error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.l, paddingTop: 0, paddingBottom: space.xxl, gap: space.l }}>
      <View style={s.stage}>
        {!use.length ? <OnMedia><View style={s.middle}><T kind="strong">Every clip is left out</T></View></OnMedia>
          : video.error ? <OnMedia><View style={s.middle}><T style={{ textAlign: 'center' }}>{video.error.message}</T><Button small kind="quiet" title="Try again" onPress={() => video.refetch()} /></View></OnMedia>
          : !video.data ? <View style={s.middle}><ActivityIndicator color={color.onMedia} /></View> : (
            <OnMedia>
              <Flipbook frames={video.data} playing={!choosing && !busy} onFrame={(i) => timer.current?.show(i)} fit="contain" />
              <View style={s.time}><Timer ref={timer} frames={video.data} total={seconds} /></View>
              {music && <IconButton name={muted ? 'mute' : 'sound'} label={muted ? 'Turn sound on' : 'Turn sound off'} onPress={() => setMuted(!muted)} style={s.sound} />}
            </OnMedia>
          )}
      </View>

      <View style={{ gap: space.s }}>
        <T kind="small">{list.length === 1 ? '1 clip' : `${list.length} clips. Tap one to move it or leave it out.`}</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.s }}>
          {list.map((c, i) => (
            <ClipThumb key={c.id} clip={c} picked={c.id === picked} faded={out.has(c.id)} onPress={() => setPicked(c.id === picked ? null : c.id)}
              label={`Clip ${i + 1} of ${list.length}${c.focus ? `, ${c.focus}` : ''}${out.has(c.id) ? ', left out' : ''}`} />
          ))}
        </ScrollView>
        {clip && (
          <View style={s.tools}>
            <T kind="small">{clip.focus || (clip.kind === 'photo' ? 'Photo' : 'Clip')}{clip.kind === 'photo' ? '' : `, ${length(clip.duration_s)}`}</T>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
              {at > 0 && <IconButton name="before" label="Move earlier" onPress={() => move(-1)} />}
              {at < list.length - 1 && <IconButton name="after" label="Move later" onPress={() => move(1)} />}
              <Button small kind="quiet" style={{ flex: 1 }} title={out.has(clip.id) ? 'Put back' : 'Leave out'} onPress={() => toggle(clip.id)} />
              {clip.state !== 'posted' && <IconButton name="trash" label="Delete clip" onPress={() => remove(clip)} />}
            </View>
          </View>
        )}
      </View>

      <Pressable accessibilityRole="button" onPress={() => setChoosing(true)} style={s.music}>
        <Icon name="music" />
        <T kind="strong" style={{ flex: 1 }}>{music ? titleOfTrack(music) : 'Add music'}</T>
        <Icon name="next" size={20} />
      </Pressable>
      <Field label="Caption" value={caption} onChangeText={setCaption} maxLength={200} placeholder="How did it go?" />
      <View style={{ flexDirection: 'row', gap: space.s }}>
        {(['friends', 'private'] as const).map((v) => (
          <Pressable key={v} accessibilityRole="radio" accessibilityState={{ checked: visibility === v }} onPress={() => setVisibility(v)} style={[s.who, visibility === v && { backgroundColor: color.accentSoft, borderColor: color.textPrimary }]}>
            <Icon name={v === 'friends' ? 'crew' : 'lock'} size={20} />
            <T kind="strong">{v === 'friends' ? 'Friends' : 'Only me'}</T>
          </Pressable>
        ))}
      </View>
      <View style={{ gap: space.s }}>
        <Button title={before ? 'Update video' : date === today() ? 'Post today\'s video' : 'Post video'} busy={busy} disabled={!use.length || !video.data || video.isPlaceholderData} onPress={post} />
        {date === today() && !before && <T kind="small" style={{ textAlign: 'center' }}>You can post now and add more clips later, or wait until the day is over.</T>}
        {waiting > 0 && <Row icon="cloud" title={waiting === 1 ? '1 clip is still uploading' : `${waiting} clips are still uploading`} note="They are safe on this phone" />}
      </View>
      {choosing && <MusicSheet value={music} onClose={() => setChoosing(false)} onDone={(m) => {
        setMusic(m);
        setChoosing(false);
      }} />}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  stage: { height: 420, borderRadius: radius.card, overflow: 'hidden', backgroundColor: color.media },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.m, padding: space.xl },
  time: { position: 'absolute', left: space.l, bottom: space.m, pointerEvents: 'none' },
  sound: { position: 'absolute', right: space.s, bottom: space.s },
  tools: { gap: space.s, padding: space.m, borderRadius: radius.button, borderWidth: 1, borderColor: color.border, backgroundColor: color.surface },
  music: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 52, paddingHorizontal: space.l, borderRadius: radius.button, borderWidth: 1, borderColor: color.border, backgroundColor: color.surface },
  who: { flex: 1, flexDirection: 'row', gap: space.s, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.button, borderWidth: 1, borderColor: color.border, backgroundColor: color.surface },
});
