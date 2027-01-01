import { ScrollView } from 'react-native';
import { useCrew } from '@/lib/data';
import { useMe } from '@/lib/session';
import { Avatar, Icon, Pop, T } from './kit';
import { color, space } from './theme';

/** Tick people from your crew. Anyone in `without` is left out. */
export function PeoplePicker({ picked, onChange, without = [] }: { picked: string[]; onChange(ids: string[]): void; without?: string[] }) {
  const me = useMe();
  const people = (useCrew().data ?? []).map((m) => m.profile).filter((p) => p.id !== me.id && !without.includes(p.id));
  return (
    <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 300 }}>
      {!people.length && <T>{without.length ? 'Everyone in your crew is already here.' : 'Add friends to your crew first.'}</T>}
      {people.map((p) => {
        const on = picked.includes(p.id);
        return (
          <Pop key={p.id} accessibilityRole="checkbox" accessibilityLabel={p.name} accessibilityState={{ checked: on }}
            onPress={() => onChange(on ? picked.filter((id) => id !== p.id) : [...picked, p.id])}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 56 }}>
            <Avatar id={p.id} person={p} size={40} ring={on ? color.accent : undefined} />
            <T kind="strong" style={{ flex: 1 }}>{p.name}</T>
            <Icon name={on ? 'check' : 'plus'} tint={on ? undefined : color.textSecondary} />
          </Pop>
        );
      })}
    </ScrollView>
  );
}
