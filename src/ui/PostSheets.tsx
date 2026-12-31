import { useEffect, useRef } from 'react';
import { Animated } from 'react-native';
import { patchPost, refresh, setProp } from '@/lib/data';
import { buzz } from '@/lib/haptics';
import type { Post } from '@/lib/types';
import { Comments } from './Comments';
import type { IconName } from './icons';
import { Icon, Pop, T, toast } from './kit';
import { useReduceMotion } from './motion';
import { PostMenu } from './PostMenu';
import { ShareSheet } from './ShareSheet';
import { color, space } from './theme';

export type PostSheet = 'comments' | 'menu' | 'share' | null;

/** What a post is called when it is read out. The focus text is optional. */
export const titleOf = (post: Post) => post.workout || (post.daily ? 'Daily video' : post.kind === 'photo' ? 'Photo' : 'Video');

export const giveProp = (post: Post, on: boolean) => {
  if (on) buzz();
  setProp(post, on).catch(toast);
};

/** The sheets a post opens, the same from a card and from full screen. */
export const PostSheets = ({ post, sheet, onClose, onGone }: { post: Post; sheet: PostSheet; onClose(): void; onGone?(): void }) => (
  <>
    <Comments post={post} open={sheet === 'comments'} onClose={onClose} />
    <ShareSheet post={post} open={sheet === 'share'} onClose={onClose} />
    <PostMenu post={post} open={sheet === 'menu'} onClose={onClose} onGone={() => {
      patchPost(post.id, () => null);
      refresh('posts', 'crew', 'clips', 'streak');
      onGone?.();
    }} />
  </>
);

export function Action({ icon, label, count, lit, row, onPress }: { icon: IconName; label: string; count?: number; lit?: boolean; row?: boolean; onPress(): void }) {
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
    <Pop accessibilityRole="button" accessibilityLabel={count === undefined ? label : `${label}, ${count}`} onPress={onPress}
      style={{ flexDirection: row ? 'row' : 'column', gap: row ? space.s : 0, flex: row ? 1 : undefined, minWidth: 56, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{ transform: [{ scale }] }}><Icon name={icon} size={row ? 22 : 30} tint={lit ? color.accent : undefined} filled={lit} /></Animated.View>
      {!!count && <T kind="small">{count}</T>}
    </Pop>
  );
}
