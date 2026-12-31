import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { DAY_NAMES } from '@/lib/dates';
import { cleanDays, TEMPLATES, WORKOUTS } from '@/lib/workouts';
import { DayPlate } from './Barbell';
import { Button, IconButton, Pop, Sheet, T } from './kit';
import { color, radius, space, type } from './theme';

export type Days = (string | null)[];

export function SplitEditor({ days, onChange }: { days: Days; onChange(d: Days): void }) {
  const [picking, setPicking] = useState<number | null>(null);
  const set = (day: number, workout: string | null) => onChange(days.map((d, i) => (i === day ? workout : d)));
  const pick = (workout: string | null) => {
    set(picking!, workout);
    setPicking(null);
  };
  const typed = [...new Set(cleanDays(days))].filter((d): d is string => !!d && !WORKOUTS.includes(d));

  return (
    <View style={{ gap: space.xl }}>
      <View style={{ gap: space.s }}>
        <View>
          <T kind="heading">Type your split</T>
          <T kind="small">Write anything, like Chest and tris or Boxing. Leave a day empty to rest.</T>
        </View>
        {days.map((d, i) => (
          <View key={i} style={s.day}>
            <View style={{ width: 28, alignItems: 'center' }}><DayPlate size={28} state={d?.trim() ? 'done' : 'rest'} /></View>
            <T kind="strong" style={{ width: 104 }}>{DAY_NAMES[i]}</T>
            <TextInput
              accessibilityLabel={`${DAY_NAMES[i]} workout`} placeholder="Rest" placeholderTextColor={color.textSecondary} value={d ?? ''}
              onChangeText={(v) => set(i, v || null)} maxLength={24} autoCapitalize="sentences" returnKeyType="done" selectTextOnFocus
              style={s.input}
            />
            <IconButton name="list" label={`Pick a workout for ${DAY_NAMES[i]}`} size={22} tint={color.textSecondary} onPress={() => setPicking(i)} />
          </View>
        ))}
      </View>
      <View style={{ gap: space.s }}>
        <T kind="heading">Or start from a plan</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.l }} contentContainerStyle={{ gap: space.s, paddingHorizontal: space.l }}>
          {TEMPLATES.map((t) => {
            const on = t.days.join() === days.join();
            return (
              <Pop key={t.name} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => onChange(t.days)} style={[s.template, on && { borderColor: color.textPrimary }]}>
                <T kind="heading">{t.name}</T>
                <T kind="small">{t.about}</T>
              </Pop>
            );
          })}
        </ScrollView>
      </View>
      <Sheet open={picking !== null} onClose={() => setPicking(null)} title={picking === null ? '' : DAY_NAMES[picking]}>
        <ScrollView contentContainerStyle={{ padding: space.l, gap: space.l }}>
          <WorkoutChips value={picking === null ? null : days[picking]} extra={typed} onPick={pick} />
          <Button title="Make it a rest day" kind="quiet" onPress={() => pick(null)} />
        </ScrollView>
      </Sheet>
    </View>
  );
}

export function WorkoutChips({ value, extra = [], onPick }: { value: string | null; extra?: string[]; onPick(w: string): void }) {
  const all = [...new Set([...(value ? [value] : []), ...extra].filter((w) => !WORKOUTS.includes(w))), ...WORKOUTS];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
      {all.map((w) => (
        <Pop key={w} accessibilityRole="button" accessibilityState={{ selected: w === value }} onPress={() => onPick(w)} style={[s.chip, w === value && { backgroundColor: color.accent, borderColor: color.accent }]}>
          <T kind="strong">{w}</T>
        </Pop>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  template: { paddingHorizontal: space.m, paddingVertical: space.s, borderRadius: radius.button, backgroundColor: color.surface, borderWidth: 1, borderColor: color.border, maxWidth: 210 },
  day: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  input: {
    flex: 1, minWidth: 0, minHeight: 46, borderRadius: radius.button, borderWidth: 1, borderColor: color.border, backgroundColor: color.surface, color: color.textPrimary,
    paddingHorizontal: space.m, ...type.strong, outlineWidth: 0,
  },
  chip: { flexDirection: 'row', gap: space.s, alignItems: 'center', minHeight: 42, paddingHorizontal: space.m, borderRadius: radius.button, borderWidth: 1, borderColor: color.border, backgroundColor: color.surface },
});
