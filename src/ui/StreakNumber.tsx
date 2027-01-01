import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import { today } from '@/lib/dates';
import { numberToTurn, type Seen } from '@/lib/stats';
import { T } from './kit';
import { launched } from './launched';
import { useReduceMotion } from './motion';
import { type } from './theme';

const native = Platform.OS !== 'web';
const HIGH = type.title.lineHeight;

/**
 * The streak. It turns over from the old number to the new one the first time
 * the app opens on a day, and again whenever the streak grows.
 */
export function StreakNumber({ value, owner, on }: { value: number; owner: string; on: boolean }) {
  const reduce = useReduceMotion();
  const turn = useRef(new Animated.Value(1)).current;
  // The number on screen: nothing until it is known what was seen last time.
  const [shown, setShown] = useState<number | null>(null);
  const [next, setNext] = useState<number | null>(null);

  useEffect(() => {
    if (!on) return;
    let here = true;
    const key = `repeat.streakSeen.${owner}`;
    (async () => {
      const [saved] = await Promise.all([AsyncStorage.getItem(key).catch(() => null), launched]);
      if (!here) return;
      const old = numberToTurn(saved ? (JSON.parse(saved) as Seen) : null, { day: today(), value });
      AsyncStorage.setItem(key, JSON.stringify({ day: today(), value })).catch(() => {});
      if (old === null || reduce) return setShown(value);
      turn.setValue(0);
      setShown(old);
      setNext(value);
      Animated.timing(turn, { toValue: 1, duration: 700, delay: 250, easing: Easing.inOut(Easing.cubic), useNativeDriver: native }).start(({ finished }) => {
        if (!finished || !here) return;
        setShown(value);
        setNext(null);
      });
    })();
    return () => {
      here = false;
      turn.stopAnimation();
      setShown((was) => (was === null ? null : value));
      setNext(null);
    };
  }, [value, owner, on, reduce]);

  return (
    <View accessible accessibilityLabel={String(value)} style={{ height: HIGH, overflow: 'hidden', opacity: shown === null ? 0 : 1 }}>
      <Animated.View style={{ transform: [{ translateY: next === null ? 0 : turn.interpolate({ inputRange: [0, 1], outputRange: [0, -HIGH] }) }] }}>
        <T kind="title" allowFontScaling={false}>{shown ?? value}</T>
        {next !== null && <T kind="title" allowFontScaling={false}>{next}</T>}
      </Animated.View>
    </View>
  );
}
