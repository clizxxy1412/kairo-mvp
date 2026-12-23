import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { DAY_NAMES } from '@/lib/dates';
import { colorOf, TEMPLATES, WORKOUTS } from '@/lib/workouts';
import { DayPlate } from './Barbell';
import { Button, Field, Icon, Sheet, T } from './kit';
import { color } from './theme';

export type Days = (string | null)[];

export function SplitEditor({ days, onChange }: { days: Days; onChange(d: Days): void }) {
  const [editing, setEditing] = useState<number | null>(null);
  const [custom, setCustom] = useState('');
  const pick = (workout: string | null) => {
    onChange(days.map((d, i) => (i === editing ? workout : d)));
    setEditing(null);
    setCustom('');
  };

  return (
    <View style={{ gap: 20 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
        {TEMPLATES.map((t) => {
          const on = t.days.join() === days.join();
          return (
            <Pressable key={t.name} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => onChange(t.days)} style={[s.template, on && { borderColor: color.chalk }]}>
              <T kind="heading">{t.name}</T>
              <T kind="small" dim>{t.about}</T>
            </Pressable>
          );
        })}
      </ScrollView>
      <View>
        {days.map((d, i) => (
          <Pressable key={i} accessibilityRole="button" accessibilityLabel={`${DAY_NAMES[i]}, ${d ?? 'Rest'}. Change`} onPress={() => setEditing(i)} style={({ pressed }) => [s.day, pressed && { opacity: 0.6 }]}>
            <View style={{ width: 34, alignItems: 'center' }}><DayPlate tint={colorOf(d ?? '')} state={d ? 'done' : 'rest'} /></View>
            <T dim style={{ flex: 1 }}>{DAY_NAMES[i]}</T>
            <T kind="heading" dim={!d}>{d ?? 'Rest'}</T>
            <Icon name="next" size={20} tint={color.steel} />
          </Pressable>
        ))}
      </View>
      <Sheet open={editing !== null} onClose={() => setEditing(null)} title={editing === null ? '' : DAY_NAMES[editing]}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 16 }}>
          <WorkoutChips value={editing === null ? null : days[editing]} onPick={pick} />
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}><Field label="Something else" value={custom} onChangeText={setCustom} maxLength={24} /></View>
            <Button title="Use" disabled={!custom.trim()} onPress={() => pick(custom.trim())} />
          </View>
          <Button title="Make it a rest day" kind="quiet" onPress={() => pick(null)} />
        </ScrollView>
      </Sheet>
    </View>
  );
}

export function WorkoutChips({ value, onPick }: { value: string | null; onPick(w: string): void }) {
  const all = value && !WORKOUTS.includes(value) ? [value, ...WORKOUTS] : WORKOUTS;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {all.map((w) => (
        <Pressable key={w} accessibilityRole="button" accessibilityState={{ selected: w === value }} onPress={() => onPick(w)} style={[s.chip, w === value && { backgroundColor: color.chalk }]}>
          <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: colorOf(w) }} />
          <T kind="strong" tint={w === value ? color.black : color.chalk}>{w}</T>
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  template: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 6, backgroundColor: color.rubber, borderWidth: 1.5, borderColor: color.rubber, maxWidth: 210 },
  day: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 54, borderBottomWidth: 1, borderBottomColor: color.rubber },
  chip: { flexDirection: 'row', gap: 8, alignItems: 'center', minHeight: 42, paddingHorizontal: 13, borderRadius: 6, backgroundColor: color.knurl },
});
