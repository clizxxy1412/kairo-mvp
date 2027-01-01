import { View } from 'react-native';
import { APP_NAME } from '@/lib/brand';
import { useMark } from '@/lib/data';
import type { Post } from '@/lib/types';
import { Icon, Pop, Tag, toast } from './kit';
import { color, radius, space } from './theme';

/** Says that a post was paid for. Goes wherever the post does. */
export const Paid = ({ post, short }: { post: Post; short?: boolean }) => !post.paid ? null : (
  <View style={{ alignSelf: 'flex-start', maxWidth: '100%' }}><Tag title={short ? 'Paid' : post.partner ? `Paid partnership with ${post.partner}` : 'Paid partnership'} /></View>
);

/**
 * What goes right after a name. The gold badge only says that someone has Premium.
 * The tick is a different thing: the team checked who they are, and it is never sold.
 */
export function Marks({ id, size = 18, open }: { id: string; size?: number; open?: boolean }) {
  const mark = useMark(id, open);
  if (!mark?.premium && !mark?.verified) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
      {mark.verified && (
        <Pop accessibilityRole="button" accessibilityLabel="Verified" hitSlop={space.m} onPress={() => toast(`Verified. The ${APP_NAME} team checked who this is.`)}>
          <Icon name="verified" size={size + 2} />
        </Pop>
      )}
      {mark.premium && (
        <Pop accessibilityRole="button" accessibilityLabel="Premium member" hitSlop={space.m} onPress={() => toast('Premium member')}
          style={{ width: size, height: size, borderRadius: radius.round, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="crown" size={Math.round(size * 0.66)} tint={color.textPrimary} />
        </Pop>
      )}
    </View>
  );
}
