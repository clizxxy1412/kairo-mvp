import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';
import { length } from '@/lib/dates';
import type { Post } from '@/lib/types';
import { Icon, Shade, T, FocusPill } from './kit';
import { Paid } from './Marks';
import { titleOf } from './PostSheets';
import { color, space } from './theme';

/** One workout in a three-column grid. */
export function PostThumb({ post, onPress }: { post: Post; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${titleOf(post)} by ${post.name}, ${post.local_date}${post.paid ? ', paid partnership' : ''}`} onPress={onPress} style={s.cell}>
      <View style={s.picture}>
        <Image source={{ uri: post.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
        <Shade style={s.shade} />
        {post.visibility === 'private' && <View style={s.lock}><Icon name="lock" size={15} tint={color.onMedia} /></View>}
        {post.visibility === 'public' && <View style={s.lock}><Icon name="discover" size={15} tint={color.onMedia} /></View>}
        {post.paid && <View style={s.paid}><Paid short post={post} /></View>}
        <View style={s.info}>
          {post.kind === 'timelapse' && post.duration_s > 0 && <T kind="small" style={{ marginLeft: space.xs }} tint={color.onMedia}>{length(post.duration_s)}</T>}
          <FocusPill small focus={post.workout} />
        </View>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  cell: { width: '33.3333%', padding: space.hair },
  picture: { width: '100%', aspectRatio: 3 / 4, backgroundColor: color.accentSoft, overflow: 'hidden' },
  shade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 80 },
  lock: { position: 'absolute', right: 6, top: 6 },
  paid: { position: 'absolute', left: 5, top: 5 },
  info: { position: 'absolute', left: 5, right: 5, bottom: 5, gap: space.hair },
});
