import { Switch, View } from 'react-native';
import { APP_NAME } from '@/lib/brand';
import type { Deal, Post } from '@/lib/types';
import type { IconName } from './icons';
import { Field, T } from './kit';
import { color, space } from './theme';

export const AUDIENCE: Record<Post['visibility'], { name: string; icon: IconName }> = {
  public: { name: 'Everyone', icon: 'discover' },
  friends: { name: 'Friends', icon: 'crew' },
  private: { name: 'Only me', icon: 'lock' },
};
export const PUBLIC_NOTE = `Anyone on ${APP_NAME} can see it, in Discover and on your profile. It is not in your friends' feed, and only your friends can comment.`;

/** The paid partnership switch and who it is with. */
export function DealFields({ deal, onChange }: { deal: Deal; onChange(d: Deal): void }) {
  return (
    <View style={{ gap: space.m }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
        <View style={{ flex: 1 }}>
          <T kind="strong">Paid partnership</T>
          <T kind="small">Turn this on if anyone paid you or gave you something for this post. Everyone sees it on the post.</T>
        </View>
        <Switch accessibilityLabel="Paid partnership" value={deal.paid} onValueChange={(paid) => onChange({ ...deal, paid })} trackColor={{ false: color.border, true: color.accent }} thumbColor={color.surface} {...{ activeThumbColor: color.textPrimary }} />
      </View>
      {deal.paid && <Field label="Who it is with" value={deal.partner} onChangeText={(partner) => onChange({ ...deal, partner })} maxLength={40} />}
    </View>
  );
}
