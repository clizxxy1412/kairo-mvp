import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useClip, useKnows } from '@/lib/data';
import { ago, length } from '@/lib/dates';
import type { Post } from '@/lib/types';
import { Flipbook } from './Flipbook';
import { Avatar, Icon, IconButton, OnMedia, Shade, T } from './kit';
import { Marks, Paid } from './Marks';
import { MusicLine } from './MusicLine';
import { useReduceMotion } from './motion';
import { openPerson } from './nav';
import { Action, giveProp, PostSheets, titleOf, type PostSheet } from './PostSheets';
import { useCanShare } from './ShareSheet';
import { card, color, radius, space } from './theme';
import { SHAPE } from './useFit';
import { setFeedSound, useFeedSound, useMusic } from './useMusic';

/** A post in the home feed. The card has the same shape as the video, so all of it shows and nothing is left empty at the sides. */
export function PostCard({ post, active, near, from = 'feed' }: { post: Post; active: boolean; near: boolean; from?: 'feed' | 'discover' }) {
  const still = useReduceMotion();
  const clip = useClip(post, near && !still);
  const knows = useKnows(post);
  const canShare = useCanShare(post);
  const [sheet, setSheet] = useState<PostSheet>(null);
  const playing = active && !still && !sheet;
  // Videos in the feed start silent. Turning one on turns on the rest as you scroll.
  const sound = useFeedSound();
  useMusic(post.music, playing && sound && !!clip.data);
  const cover = { uri: post.coverUrl };

  return (
    <View style={[card, s.card]}>
      <View style={s.head}>
        <Pressable accessibilityRole="link" accessibilityLabel={`${post.name}'s profile`} onPress={() => openPerson(post.user_id)} style={s.who}>
          <Avatar id={post.user_id} person={post} size={44} />
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}><T kind="strong" numberOfLines={1} style={{ flexShrink: 1 }}>{post.name}</T><Marks id={post.user_id} /></View>
            <T kind="small" dim>{ago(post.created_at)}</T>
          </View>
        </Pressable>
        <IconButton name="more" label="More" onPress={() => setSheet('menu')} size={24} />
      </View>

      {post.paid && <View style={{ paddingHorizontal: space.l, paddingBottom: space.s }}><Paid post={post} /></View>}
      <View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Open ${titleOf(post)} by ${post.name}`} onPress={() => router.push({ pathname: '/post/[id]', params: { id: post.id, from } })} style={s.media}>
        <Image source={cover} style={StyleSheet.absoluteFill} contentFit="cover" />
        {clip.data && <Flipbook frames={clip.data} playing={playing} />}
        <Shade style={s.shade} />
        <OnMedia>
          {post.kind === 'timelapse' && !playing && <View style={s.middle}><View style={s.play}><Icon name="play" size={24} filled /></View></View>}
          <View style={s.info}>
            {!!post.workout && <T kind="strong" numberOfLines={1}>{post.workout}</T>}
            {post.kind === 'timelapse' && post.duration_s > 0 && <T kind="title">{length(post.duration_s)}</T>}
            {post.music && <MusicLine music={post.music} />}
          </View>
        </OnMedia>
      </Pressable>
      {post.music && (
        <OnMedia>
          <IconButton name={sound ? 'sound' : 'mute'} label={sound ? 'Turn sound off' : 'Turn sound on'} onPress={() => setFeedSound(!sound)} size={20} style={s.sound} />
        </OnMedia>
      )}
      </View>

      {!!post.caption && <T numberOfLines={3} style={{ paddingHorizontal: space.l, paddingTop: space.m }}>{post.caption}</T>}
      <View style={s.actions}>
        <Action row icon="props" label={post.propped ? 'Take back props' : 'Give props'} count={post.prop_count} lit={post.propped} onPress={() => giveProp(post, !post.propped)} countLabel={`See who gave props, ${post.prop_count}`} onCount={knows ? () => setSheet('likes') : undefined} />
        {knows && <><View style={s.line} /><Action row icon="comment" label="Comments" count={post.comment_count} onPress={() => setSheet('comments')} /></>}
        {canShare && <><View style={s.line} /><Action row icon="share" label="Share" onPress={() => setSheet('share')} /></>}
      </View>
      <PostSheets post={post} sheet={sheet} onClose={() => setSheet(null)} />
    </View>
  );
}

const s = StyleSheet.create({
  card: { marginHorizontal: space.l, paddingTop: space.s },
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: space.m, paddingRight: space.xs, paddingBottom: space.s },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.m },
  media: { marginHorizontal: space.s, aspectRatio: SHAPE, borderRadius: radius.button, overflow: 'hidden', backgroundColor: color.media },
  sound: { position: 'absolute', right: space.l, bottom: space.s, borderRadius: radius.round, backgroundColor: color.onMediaFill },
  shade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 120 },
  middle: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  play: { width: 56, height: 56, borderRadius: radius.round, backgroundColor: color.onMediaFill, alignItems: 'center', justifyContent: 'center' },
  info: { position: 'absolute', left: space.l, right: 64, bottom: space.m },
  actions: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.xs },
  line: { width: 1, height: 20, backgroundColor: color.border },
});
