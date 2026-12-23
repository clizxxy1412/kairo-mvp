import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { patchPost, refresh, useClip } from '@/lib/data';
import { ago, clock } from '@/lib/dates';
import type { Frame } from '@/lib/pack';
import { useMe } from '@/lib/session';
import type { Post } from '@/lib/types';
import { colorOf } from '@/lib/workouts';
import { Comments } from './Comments';
import { Flipbook } from './Flipbook';
import { Avatar, Icon, Shade, T, toast } from './kit';
import { openPerson } from './nav';
import { PostMenu } from './PostMenu';
import { ShareClip } from './ShareClip';
import { canExport } from '@/lib/exportClip';
import type { IconName } from './icons';
import { color, plate } from './theme';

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

  const setProp = async (on: boolean) => {
    if (post.propped === on) return;
    const flip = (to: boolean) => patchPost(post.id, (p) => ({ ...p, propped: to, prop_count: p.prop_count + (to ? 1 : -1) }));
    flip(on);
    try {
      await api.setProp(post.id, on);
    } catch (e) {
      flip(!on);
      toast(e as Error);
    }
  };
  // One tap pauses, two give props.
  const tap = () => {
    clearTimeout(pending.current);
    if (Date.now() - lastTap.current < 280) {
      lastTap.current = 0;
      setProp(true);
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
    <View style={{ height, backgroundColor: color.black, overflow: 'hidden' }}>
      <Pressable accessibilityLabel={`${post.workout} by ${post.name}`} style={StyleSheet.absoluteFill} onPress={tap}>
        <Image source={{ uri: post.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
        {clip.data && <Flipbook frames={clip.data} playing={active && !paused && !sheet} onFrame={(i) => timer.current?.show(i)} />}
      </Pressable>
      <Shade style={s.shade} />
      <View pointerEvents="none" style={s.center}>
        {paused && <Icon name="play" size={84} tint="#F4F3EFB0" />}
        <Animated.View style={{ position: 'absolute', opacity: burst, transform: [{ scale: burst.interpolate({ inputRange: [0, 1], outputRange: [1.8, 1] }) }] }}>
          <Icon name="props" size={120} tint={plate.yellow} />
        </Animated.View>
      </View>

      <View pointerEvents="box-none" style={s.info}>
        {post.kind === 'timelapse' && <Timer ref={timer} frames={clip.data} total={post.duration_s} />}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ width: 13, height: 13, borderRadius: 7, backgroundColor: colorOf(post.workout) }} />
          <T kind="heading">{post.workout}</T>
          {post.visibility === 'private' && <Icon name="lock" size={16} tint={color.steel} />}
        </View>
        <Pressable accessibilityRole="link" onPress={() => openPerson(post.user_id)}>
          <T kind="strong">{post.name} <T kind="small" tint="#D3D5D3">{ago(post.created_at)}</T></T>
        </Pressable>
        {!!post.caption && <T numberOfLines={3}>{post.caption}</T>}
      </View>

      <View style={s.rail}>
        <Pressable accessibilityRole="link" accessibilityLabel={`${post.name}'s profile`} onPress={() => openPerson(post.user_id)} style={{ marginBottom: 6 }}>
          <Avatar person={post} size={48} ring={color.chalk} />
        </Pressable>
        <Action icon="props" label={post.propped ? 'Take back props' : 'Give props'} count={post.prop_count} tint={post.propped ? plate.yellow : color.chalk} onPress={() => setProp(!post.propped)} />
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
  );
}

/** The workout clock, running at timelapse speed along with the clip. */
export function Timer({ ref, frames, total }: { ref: Ref<{ show(i: number): void }>; frames?: Frame[]; total: number }) {
  const [t, setT] = useState<number | null>(null);
  useImperativeHandle(ref, () => ({ show: (i) => setT(i === (frames?.length ?? 0) - 1 ? total : (frames?.[i]?.t ?? null)) }), [frames, total]);
  return (
    <T kind="display" accessibilityLabel={`${Math.round(total / 60)} minute workout`} style={{ fontSize: 64, lineHeight: 64, fontVariant: ['tabular-nums'] }}>
      {clock(t ?? total)}
    </T>
  );
}

function Action({ icon, label, count, tint, onPress }: { icon: IconName; label: string; count?: number; tint?: string; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={count === undefined ? label : `${label}, ${count}`} onPress={onPress} style={({ pressed }) => [s.action, pressed && { transform: [{ scale: 0.88 }] }]}>
      <Icon name={icon} size={34} tint={tint} />
      {!!count && <T kind="small">{count}</T>}
    </Pressable>
  );
}

const s = StyleSheet.create({
  shade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 320 },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  info: { position: 'absolute', left: 16, right: 84, bottom: 18, gap: 4 },
  rail: { position: 'absolute', right: 8, bottom: 18, width: 60, alignItems: 'center', gap: 12 },
  action: { width: 56, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
