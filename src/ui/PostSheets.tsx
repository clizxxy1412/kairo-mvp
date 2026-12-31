import { useEffect, useRef } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { patchPost, refresh, setProp } from '@/lib/data';
import { buzz } from '@/lib/haptics';
import type { Post } from '@/lib/types';
import { Comments } from './Comments';
import { Likes } from './Likes';
import type { IconName } from './icons';
import { Icon, Pop, T, toast } from './kit';
import { useReduceMotion } from './motion';
import { PostMenu } from './PostMenu';
import { ShareSheet } from './ShareSheet';
import { color, space } from './theme';

export type PostSheet = 'comments' | 'likes' | 'menu' | 'share' | null;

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
    <Likes post={post} open={sheet === 'likes'} onClose={onClose} />
    <ShareSheet post={post} open={sheet === 'share'} onClose={onClose} />
    <PostMenu post={post} open={sheet === 'menu'} onClose={onClose} onGone={() => {
      patchPost(post.id, () => null);
      refresh('posts', 'crew', 'clips', 'streak');
      onGone?.();
    }} />
  </>
);

/** With onCount the number is its own button, separate from the icon. */
export function Action({ icon, label, count, countLabel, lit, row, onPress, onCount }: {
  icon: IconName; label: string; count?: number; countLabel?: string; lit?: boolean; row?: boolean; onPress(): void; onCount?(): void;
}) {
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
  const apart = !!onCount && !!count;
  const layout = { flexDirection: row ? 'row' : 'column', flex: row ? 1 : undefined, minWidth: 56, minHeight: 48, alignItems: 'center', justifyContent: 'center' } as const;
  const button = (
    <Pop accessibilityRole="button" accessibilityLabel={count === undefined || apart ? label : `${label}, ${count}`} onPress={onPress}
      style={apart ? { minWidth: 44, minHeight: row ? 48 : 40, alignItems: 'center', justifyContent: 'center' } : [layout, { gap: row ? space.s : 0 }]}>
      <Animated.View style={{ transform: [{ scale }] }}><Icon name={icon} size={row ? 22 : 30} tint={lit ? color.accent : undefined} filled={lit} /></Animated.View>
      {!!count && !apart && <T kind="small">{count}</T>}
    </Pop>
  );
  return !apart ? button : (
    <View style={layout}>
      {button}
      <Pressable accessibilityRole="button" accessibilityLabel={countLabel} onPress={onCount} hitSlop={row ? { top: 0, bottom: 0, right: space.s } : { left: space.s, right: space.s, bottom: space.xs }}
        style={{ minWidth: 36, minHeight: row ? 48 : 28, alignItems: row ? 'flex-start' : 'center', justifyContent: 'center' }}>
        <T kind="small" style={{ textDecorationLine: 'underline' }}>{count}</T>
      </Pressable>
    </View>
  );
}
