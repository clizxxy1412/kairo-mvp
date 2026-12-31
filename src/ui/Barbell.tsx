// Your week as a loaded barbell. Each workout you committed
// to is a plate. Train and it goes on the bar.
import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import type { Week } from '@/lib/stats';
import { useInk } from './kit';
import { useReduceMotion } from './motion';
import { color, radius, space } from './theme';

export function Barbell({ week, height = 44, slam }: { week: Week; height?: number; slam?: boolean }) {
  const ink = useInk();
  const loaded = Math.min(week.done, week.target);
  const slots = Math.max(week.target, 1);
  const width = height * 0.3;

  return (
    <View
      accessible
      accessibilityLabel={`${week.done} of ${week.target} workouts this week`}
      style={{ height, flexDirection: 'row', alignItems: 'center' }}
    >
      <View style={[s.bar, { backgroundColor: ink.dim, height: height * 0.12, width: height * 0.5 }]} />
      <View style={[s.collar, { backgroundColor: ink.dim, height: height * 0.42, width: height * 0.13 }]} />
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={[s.sleeve, { backgroundColor: ink.dim, height: height * 0.2 }]} />
        {Array.from({ length: slots }, (_, i) => {
          const on = i < loaded;
          const lost = i >= slots - week.lost;
          const box = { width, height, borderRadius: height * 0.09, marginHorizontal: height * 0.03 };
          if (on) {
            return <Loaded key={i} style={box} slam={!!slam && i === loaded - 1} />;
          }
          return <View key={i} style={[box, s.ghost, { backgroundColor: ink.hollow, borderColor: ink.dim }, lost && s.lost]} />;
        })}
        <View style={{ width: height * 0.22 }} />
      </View>
    </View>
  );
}

function Loaded({ style, slam }: { style: object; slam: boolean }) {
  const reduce = useReduceMotion();
  const ink = useInk();
  const x = useRef(new Animated.Value(slam ? 220 : 0)).current;
  useEffect(() => {
    if (slam && reduce) x.setValue(0);
    else if (slam) Animated.spring(x, { toValue: 0, delay: 350, stiffness: 320, damping: 22, mass: 1, useNativeDriver: false }).start();
  }, [reduce]);
  return (
    <Animated.View style={[style, { backgroundColor: ink.main, transform: [{ translateX: x }] }]} />
  );
}

/** A plate from the front, for single days. */
export function DayPlate({ size = 34, state }: { size?: number; state: 'done' | 'planned' | 'missed' | 'rest' }) {
  if (state === 'rest') return <View style={{ height: size, justifyContent: 'center' }}><View style={{ width: size * 0.35, height: 3, backgroundColor: color.border }} /></View>;
  const done = state === 'done';
  return (
    <View
      style={{
        width: size, height: size, borderRadius: radius.round, alignItems: 'center', justifyContent: 'center',
        backgroundColor: done ? color.textPrimary : color.clear, borderWidth: done ? 0 : 2, borderColor: state === 'missed' ? color.border : color.textPrimary,
      }}
    >
      {done && <View style={{ width: size * 0.3, height: size * 0.3, borderRadius: radius.round, backgroundColor: color.surface }} />}
      {state === 'missed' && <View style={{ width: size * 0.4, height: 2, backgroundColor: color.textSecondary, transform: [{ rotate: '-45deg' }] }} />}
    </View>
  );
}

const s = StyleSheet.create({
  bar: { borderTopLeftRadius: 2, borderBottomLeftRadius: 2 },
  collar: { borderRadius: space.hair },
  sleeve: { position: 'absolute', left: 0, right: 0, borderTopRightRadius: 3, borderBottomRightRadius: 3 },
  ghost: { borderWidth: 1.5 },
  lost: { backgroundColor: 'transparent', borderStyle: 'dashed', opacity: 0.6 },
});
