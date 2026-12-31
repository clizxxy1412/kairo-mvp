import { View } from 'react-native';
import { DAY_NAMES, today } from '@/lib/dates';
import type { Week } from '@/lib/stats';
import { Icon, T } from './kit';
import { color, radius, space } from './theme';

/** Monday to Sunday, with a tick on the days that have a post. */
export function WeekDots({ week, size = 32 }: { week: Week; size?: number }) {
  const now = today();
  return (
    <View accessible accessibilityLabel={`Active ${week.done} of 7 days this week`} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      {week.days.map((d, i) => (
        <View key={d.day} style={{ alignItems: 'center', gap: space.xs }}>
          <View style={{
            width: size, height: size, borderRadius: radius.round, alignItems: 'center', justifyContent: 'center', borderWidth: 1,
            borderColor: d.active ? color.accent : d.day === now ? color.textPrimary : color.border, backgroundColor: d.active ? color.accent : color.surface,
          }}>
            {d.active && <Icon name="check" size={size * 0.55} tint={color.textPrimary} />}
          </View>
          <T kind="tiny" dim={d.day !== now}>{DAY_NAMES[i].slice(0, 1)}</T>
        </View>
      ))}
    </View>
  );
}
