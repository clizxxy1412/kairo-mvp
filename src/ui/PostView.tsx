import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { patchPost, refresh, setProp, useClip } from '@/lib/data';
import { ago, clock, length } from '@/lib/dates';
import { buzz } from '@/lib/haptics';
import type { Frame } from '@/lib/pack';
import { useMe } from '@/lib/session';
import type { Post } from '@/lib/types';
import { Comments } from './Comments';
import { Flipbook } from './Flipbook';
import { Avatar, Icon, OnMedia, Pop, Shade, T, toast, WorkoutPill } from './kit';
import { openPerson } from './nav';
import { PostMenu } from './PostMenu';
import { ShareClip } from './ShareClip';
import { useReduceMotion } from './motion';
import { canExport } from '@/lib/exportClip';
import type { IconName } from './icons';
import { color, space } from './theme';

export function PostView({ post, height, active, near }: { post: Post; height: number; active: boolean; near: boolean }) {
  const me = useMe();
  const clip = useClip(post, near);
  const [paused, setPaused] = useState(false);
  const [sheet, setSheet] = useState<'comments' | 'menu' | 'share' | null>(null);
  const timer = useRef<{ show(i: number): void }>(null);
  const burst = useRef(new Animated.Value(0)).current;
  const lastTap = useRef(0);
  const pending = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (!active) setPaused(false);
  }, [active]);

  const prop = (on: boolean) => {
    if (on) buzz();
    setProp(post, on).catch(toast);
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
      <Pressable accessibilityLabel={`${post.workout} by ${post.name}`} style={StyleSheet.absoluteFill} onPress={tap}>
        <Image source={{ uri: post.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
        {clip.data && <Flipbook frames={clip.data} playing={active && !paused && !sheet} onFrame={(i) => timer.current?.show(i)} />}
      </Pressable>
      <Shade style={s.shade} />
      <View pointerEvents="none" style={s.center}>
        {paused && <Icon name="play" size={84} filled />}
        <Animated.View style={{ position: 'absolute', opacity: burst, transform: [{ scale: burst.interpolate({ inputRange: [0, 1], outputRange: [1.8, 1] }) }] }}>
          <Icon name="props" size={120} tint={color.accent} filled />
        </Animated.View>
      </View>

      <View pointerEvents="box-none" style={s.info}>
        {post.kind === 'timelapse' && <Timer ref={timer} frames={clip.data} total={post.duration_s} />}
        <WorkoutPill workout={post.workout}>{post.visibility === 'private' && <Icon name="lock" size={16} />}</WorkoutPill>
        <Pressable accessibilityRole="link" onPress={() => openPerson(post.user_id)}>
          <T kind="strong">{post.name} <T kind="small" dim>{ago(post.created_at)}</T></T>
        </Pressable>
        {!!post.caption && <T numberOfLines={3}>{post.caption}</T>}
      </View>

      <View style={s.rail}>
        <Pressable accessibilityRole="link" accessibilityLabel={`${post.name}'s profile`} onPress={() => openPerson(post.user_id)} style={{ marginBottom: space.xs }}>
          <Avatar person={post} size={48} ring={color.onMedia} />
        </Pressable>
        <Action icon="props" label={post.propped ? 'Take back props' : 'Give props'} count={post.prop_count} tint={post.propped ? color.accent : undefined} lit={post.propped} onPress={() => prop(!post.propped)} />
        <Action icon="comment" label="Comments" count={post.comment_count} onPress={() => setSheet('comments')} />
        {post.user_id === me.id && clip.data && canExport() && <Action icon="share" label="Save or share video" onPress={() => setSheet('share')} />}
        <Action icon="more" label="More" onPress={() => setSheet('menu')} />
      </View>

      <Comments post={post} open={sheet === 'comments'} onClose={() => setSheet(null)} />
      <PostMenu post={post} open={sheet === 'menu'} onClose={() => setSheet(null)} onGone={() => {
        patchPost(post.id, () => null);
        refresh('posts', 'crew');
        if (router.canGoBack()) router.back();
      }} />
      {sheet === 'share' && clip.data && <ShareClip post={post} frames={clip.data} onClose={() => setSheet(null)} />}
    </View>
    </OnMedia>
  );
}

/** The workout clock, running at timelapse speed along with the clip. */
export function Timer({ ref, frames, total }: { ref: Ref<{ show(i: number): void }>; frames?: Frame[]; total: number }) {
  const [t, setT] = useState<number | null>(null);
  useImperativeHandle(ref, () => ({ show: (i) => setT(i === (frames?.length ?? 0) - 1 ? total : (frames?.[i]?.t ?? null)) }), [frames, total]);
  return (
    <View accessible accessibilityLabel={`Workout time, ${length(total)} in total`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
        <Icon name="timelapse" size={15} tint={color.onMediaDim} />
        <T kind="small" dim>Workout time, {length(total)} total</T>
      </View>
      <T kind="timer">{clock(t ?? total)}</T>
    </View>
  );
}

function Action({ icon, label, count, tint, lit, onPress }: { icon: IconName; label: string; count?: number; tint?: string; lit?: boolean; onPress(): void }) {
  // Lighting up gets a bigger pop than a plain press, however it was triggered.
  const reduce = useReduceMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const was = useRef(lit);
  useEffect(() => {
    if (lit && !was.current && !reduce) {
      scale.setValue(0.4);
      Animated.spring(scale, { toValue: 1, stiffness: 380, damping: 9, mass: 1, useNativeDriver: false }).start();
    }
    was.current = lit;
  }, [lit]);
  return (
    <Pop accessibilityRole="button" accessibilityLabel={count === undefined ? label : `${label}, ${count}`} onPress={onPress} style={s.action}>
      <Animated.View style={{ transform: [{ scale }] }}><Icon name={icon} size={30} tint={tint} filled={lit} /></Animated.View>
      {!!count && <T kind="small">{count}</T>}
    </Pop>
  );
}

const s = StyleSheet.create({
  shade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 320 },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  info: { position: 'absolute', left: 16, right: 84, bottom: 18, gap: space.xs },
  rail: { position: 'absolute', right: 8, bottom: 18, width: 60, alignItems: 'center', gap: space.m },
  action: { width: 56, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
