import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { DAY_NAMES } from '@/lib/dates';
import { cleanDays, colorOf, TEMPLATES, WORKOUTS } from '@/lib/workouts';
import { DayPlate } from './Barbell';
import { Button, IconButton, Pop, Sheet, T } from './kit';
import { color, font } from './theme';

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
    <View style={{ gap: 24 }}>
      <View style={{ gap: 10 }}>
        <View>
          <T kind="heading">Type your split</T>
          <T kind="small" dim>Write anything, like Chest and tris or Boxing. Leave a day empty to rest.</T>
        </View>
        {days.map((d, i) => (
          <View key={i} style={s.day}>
            <View style={{ width: 28, alignItems: 'center' }}><DayPlate size={28} tint={colorOf(d ?? '')} state={d?.trim() ? 'done' : 'rest'} /></View>
            <T kind="strong" style={{ width: 88 }}>{DAY_NAMES[i]}</T>
            <TextInput
              accessibilityLabel={`${DAY_NAMES[i]} workout`} placeholder="Rest" placeholderTextColor="#7C848D" value={d ?? ''}
              onChangeText={(v) => set(i, v || null)} maxLength={24} autoCapitalize="sentences" returnKeyType="done" selectTextOnFocus
              style={s.input}
            />
            <IconButton name="list" label={`Pick a workout for ${DAY_NAMES[i]}`} size={22} tint={color.steel} onPress={() => setPicking(i)} />
          </View>
        ))}
      </View>
      <View style={{ gap: 10 }}>
        <T kind="heading">Or start from a plan</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
          {TEMPLATES.map((t) => {
            const on = t.days.join() === days.join();
            return (
              <Pop key={t.name} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => onChange(t.days)} style={[s.template, on && { borderColor: color.chalk }]}>
                <T kind="heading">{t.name}</T>
                <T kind="small" dim>{t.about}</T>
              </Pop>
            );
          })}
        </ScrollView>
      </View>
      <Sheet open={picking !== null} onClose={() => setPicking(null)} title={picking === null ? '' : DAY_NAMES[picking]}>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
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
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {all.map((w) => (
        <Pop key={w} accessibilityRole="button" accessibilityState={{ selected: w === value }} onPress={() => onPick(w)} style={[s.chip, w === value && { backgroundColor: color.chalk }]}>
          <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: colorOf(w) }} />
          <T kind="strong" tint={w === value ? color.black : color.chalk}>{w}</T>
        </Pop>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  template: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 6, backgroundColor: color.rubber, borderWidth: 1.5, borderColor: color.rubber, maxWidth: 210 },
  day: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    flex: 1, minWidth: 0, minHeight: 46, borderRadius: 8, borderWidth: 1, borderColor: color.knurl, backgroundColor: color.rubber, color: color.chalk,
    paddingHorizontal: 12, fontFamily: font.strong, fontSize: 17, outlineWidth: 0,
  },
  chip: { flexDirection: 'row', gap: 8, alignItems: 'center', minHeight: 42, paddingHorizontal: 13, borderRadius: 6, backgroundColor: color.knurl },
});
