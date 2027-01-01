import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useClip, useKnows } from '@/lib/data';
import { ago, clock, length } from '@/lib/dates';
import type { Frame } from '@/lib/pack';
import type { Post } from '@/lib/types';
import { Flipbook } from './Flipbook';
import { Avatar, FocusPill, Icon, OnMedia, Shade, T } from './kit';
import { openPerson } from './nav';
import { Action, giveProp, PostSheets, titleOf, type PostSheet } from './PostSheets';
import { useCanShare } from './ShareSheet';
import { color, space } from './theme';
import { useFit } from './useFit';
import { Marks, Paid } from './Marks';
import { MusicLine } from './MusicLine';
import { setMuted, useMusic, useMuted } from './useMusic';

export function PostView({ post, height, active, near }: { post: Post; height: number; active: boolean; near: boolean }) {
  const knows = useKnows(post);
  const canShare = useCanShare(post);
  const fit = useFit(height);
  const { bottom } = useSafeAreaInsets();
  const clip = useClip(post, near);
  const [paused, setPaused] = useState(false);
  const [sheet, setSheet] = useState<PostSheet>(null);
  const timer = useRef<{ show(i: number): void }>(null);
  const burst = useRef(new Animated.Value(0)).current;
  const lastTap = useRef(0);
  const pending = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (!active) setPaused(false);
  }, [active]);

  const muted = useMuted();
  useMusic(post.music, active && !paused && !sheet && !muted && !!clip.data);

  const prop = (on: boolean) => {
    giveProp(post, on);
  };
  // One tap pauses, two give props.
  const tap = () => {
    clearTimeout(pending.current);
    if (Date.now() - lastTap.current < 280) {
      lastTap.current = 0;
      prop(true);
      burst.setValue(0);
      Animated.sequence([
        Animated.spring(burst, { toValue: 1, stiffness: 400, damping: 18, mass: 1, useNativeDriver: false }),
        Animated.timing(burst, { toValue: 0, delay: 250, duration: 160, useNativeDriver: false }),
      ]).start();
    } else {
      lastTap.current = Date.now();
      if (post.kind === 'timelapse') pending.current = setTimeout(() => setPaused((p) => !p), 280);
    }
  };

  return (
    <OnMedia>
    <View style={{ height, backgroundColor: color.media, overflow: 'hidden' }}>
      <Pressable accessibilityLabel={`${titleOf(post)} by ${post.name}`} style={StyleSheet.absoluteFill} onPress={tap}>
        {fit === 'contain' && <Image source={{ uri: post.coverUrl }} style={[StyleSheet.absoluteFill, { opacity: 0.5 }]} contentFit="cover" blurRadius={24} />}
        <Image source={{ uri: post.coverUrl }} style={StyleSheet.absoluteFill} contentFit={fit} />
        {clip.data && <Flipbook frames={clip.data} playing={active && !paused && !sheet} onFrame={(i) => timer.current?.show(i)} fit={fit} />}
      </Pressable>
      <Shade style={s.shade} />
      <View pointerEvents="none" style={s.center}>
        {paused && <Icon name="play" size={84} filled />}
        <Animated.View style={{ position: 'absolute', opacity: burst, transform: [{ scale: burst.interpolate({ inputRange: [0, 1], outputRange: [1.8, 1] }) }] }}>
          <Icon name="props" size={120} tint={color.accent} filled />
        </Animated.View>
      </View>

      <View pointerEvents="box-none" style={[s.info, { bottom: bottom + space.l }]}>
        {post.kind === 'timelapse' && post.duration_s > 0 && <Timer ref={timer} frames={clip.data} total={post.duration_s} />}
        <Paid post={post} />
        <FocusPill focus={post.workout}>{post.visibility === 'private' && <Icon name="lock" size={16} />}</FocusPill>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
          <Pressable accessibilityRole="link" onPress={() => openPerson(post.user_id)} style={{ flexShrink: 1 }}><T kind="strong" numberOfLines={1}>{post.name}</T></Pressable>
          <Marks id={post.user_id} />
          <T kind="small" dim>{ago(post.created_at)}</T>
        </View>
        {!!post.caption && <T numberOfLines={3}>{post.caption}</T>}
        {post.held && <T kind="small">Hidden from others while we look at reports about it.</T>}
        {post.music && <MusicLine music={post.music} />}
      </View>

      <View style={[s.rail, { bottom: bottom + space.l }]}>
        <Pressable accessibilityRole="link" accessibilityLabel={`${post.name}'s profile`} onPress={() => openPerson(post.user_id)} style={{ marginBottom: space.xs }}>
          <Avatar id={post.user_id} person={post} size={48} ring={color.onMedia} />
        </Pressable>
        <Action icon="props" label={post.propped ? 'Take back props' : 'Give props'} count={post.prop_count} lit={post.propped} onPress={() => prop(!post.propped)} countLabel={`See who gave props, ${post.prop_count}`} onCount={knows ? () => setSheet('likes') : undefined} />
        {knows && <Action icon="comment" label="Comments" count={post.comment_count} onPress={() => setSheet('comments')} />}
        {canShare && <Action icon="share" label="Share" onPress={() => setSheet('share')} />}
        {post.music && <Action icon={muted ? 'mute' : 'sound'} label={muted ? 'Turn sound on' : 'Turn sound off'} onPress={() => setMuted(!muted)} />}
        <Action icon="more" label="More" onPress={() => setSheet('menu')} />
      </View>

      <PostSheets post={post} sheet={sheet} onClose={() => setSheet(null)} onGone={() => router.canGoBack() && router.back()} />
    </View>
    </OnMedia>
  );
}

/** The clock, running at timelapse speed along with the clip. */
export function Timer({ ref, frames, total }: { ref: Ref<{ show(i: number): void }>; frames?: Frame[]; total: number }) {
  const [t, setT] = useState<number | null>(null);
  useImperativeHandle(ref, () => ({ show: (i) => setT(i === (frames?.length ?? 0) - 1 ? total : (frames?.[i]?.t ?? null)) }), [frames, total]);
  return (
    <View accessible accessibilityLabel={`Time, ${length(total)} in total`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
        <Icon name="timelapse" size={15} tint={color.onMediaDim} />
        <T kind="small" dim>{length(total)} in total</T>
      </View>
      <T kind="timer">{clock(t ?? total)}</T>
    </View>
  );
}

const s = StyleSheet.create({
  shade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 320 },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  info: { position: 'absolute', left: 16, right: 84, gap: space.xs },
  rail: { position: 'absolute', right: 8, width: 60, alignItems: 'center', gap: space.m },
});
