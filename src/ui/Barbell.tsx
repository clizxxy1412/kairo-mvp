// Kairo's signature: your week as a loaded barbell. Each workout you committed
// to is a plate. Train and it goes on the bar.
import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import type { Week } from '@/lib/stats';
import { colorOf } from '@/lib/workouts';
import { color, plate } from './theme';

export function Barbell({ week, height = 44, slam }: { week: Week; height?: number; slam?: boolean }) {
  const plans = week.days.filter((d) => d.plan).map((d) => d.plan!);
  const loaded = Math.min(week.done, week.target);
  const slots = Math.max(week.target, 1);
  const width = height * 0.3;

  return (
    <View
      accessible
      accessibilityLabel={`${week.done} of ${week.target} workouts this week`}
      style={{ height, flexDirection: 'row', alignItems: 'center' }}
    >
      <View style={[s.bar, { height: height * 0.12, width: height * 0.5 }]} />
      <View style={[s.collar, { height: height * 0.42, width: height * 0.13 }]} />
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={[s.sleeve, { height: height * 0.2 }]} />
        {Array.from({ length: slots }, (_, i) => {
          const on = i < loaded;
          const lost = i >= slots - week.lost;
          const box = { width, height, borderRadius: height * 0.09, marginHorizontal: height * 0.03 };
          if (on) {
            const tint = colorOf(plans[i] ?? '');
            return <Loaded key={i} style={box} tint={tint} slam={!!slam && i === loaded - 1} />;
          }
          return <View key={i} style={[box, s.ghost, lost && s.lost]} />;
        })}
        <View style={{ width: height * 0.22 }} />
      </View>
    </View>
  );
}

function Loaded({ style, tint, slam }: { style: object; tint: string; slam: boolean }) {
  const x = useRef(new Animated.Value(slam ? 220 : 0)).current;
  useEffect(() => {
    if (slam) Animated.spring(x, { toValue: 0, delay: 350, stiffness: 320, damping: 22, mass: 1, useNativeDriver: false }).start();
  }, []);
  return (
    <Animated.View style={[style, { backgroundColor: tint, transform: [{ translateX: x }], overflow: 'hidden' }]}>
      <View style={s.lip} />
    </Animated.View>
  );
}

/** A plate from the front, for single days. */
export function DayPlate({ size = 34, tint, state }: { size?: number; tint: string; state: 'done' | 'planned' | 'missed' | 'rest' }) {
  if (state === 'rest') return <View style={{ height: size, justifyContent: 'center' }}><View style={{ width: size * 0.35, height: 3, backgroundColor: color.knurl }} /></View>;
  const done = state === 'done';
  return (
    <View
      style={{
        width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center',
        backgroundColor: done ? tint : 'transparent', borderWidth: done ? 0 : 2.5, borderColor: state === 'missed' ? color.knurl : tint,
      }}
    >
      {done && (
        <View style={{ width: size * 0.62, height: size * 0.62, borderRadius: size, borderWidth: 1.5, borderColor: '#00000040', alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: size * 0.26, height: size * 0.26, borderRadius: size, backgroundColor: color.black }} />
        </View>
      )}
      {state === 'missed' && <View style={{ width: size * 0.4, height: 2.5, backgroundColor: color.knurl, transform: [{ rotate: '-45deg' }] }} />}
    </View>
  );
}

const s = StyleSheet.create({
  bar: { backgroundColor: color.steel, borderTopLeftRadius: 2, borderBottomLeftRadius: 2 },
  collar: { backgroundColor: plate.white, borderRadius: 2 },
  sleeve: { position: 'absolute', left: 0, right: 0, backgroundColor: color.steel, borderTopRightRadius: 3, borderBottomRightRadius: 3 },
  ghost: { backgroundColor: '#26292DE6', borderWidth: 1.5, borderColor: '#5B626A' },
  lost: { backgroundColor: 'transparent', borderStyle: 'dashed', opacity: 0.6 },
  lip: { position: 'absolute', left: 0, top: 0, bottom: 0, width: '26%', backgroundColor: '#FFFFFF2E' },
});
