import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { Icon } from './kit';
import { launched } from './launched';
import { useReduceMotion } from './motion';
import { color } from './theme';

const native = Platform.OS !== 'web';

/** The streak flame. It flares up every time "on" turns true. */
export function Flame({ on, lit, size = 28 }: { on: boolean; lit: boolean; size?: number }) {
  const reduce = useReduceMotion();
  const heat = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on || !lit || reduce) return;
    let here = true;
    heat.setValue(0);
    launched.then(() => here && Animated.timing(heat, { toValue: 1, duration: 1100, easing: Easing.out(Easing.quad), useNativeDriver: native }).start());
    return () => {
      here = false;
      heat.stopAnimation();
    };
  }, [on, lit, reduce]);
  const go = (outputRange: number[] | string[]) => heat.interpolate({ inputRange: [0, 0.15, 0.3, 0.45, 0.6, 0.8, 1], outputRange: outputRange as number[] });
  return (
    <View style={{ width: size, height: size }}>
      <Animated.View style={{
        transformOrigin: 'bottom',
        transform: [{ rotate: go(['0deg', '-9deg', '8deg', '-6deg', '5deg', '-2deg', '0deg']) as unknown as string }, { scaleX: go([1, 0.86, 1.1, 0.92, 1.06, 0.98, 1]) }, { scaleY: go([1, 1.34, 1.08, 1.24, 1.06, 1.08, 1]) }],
      }}>
        {lit && <View style={StyleSheet.absoluteFill}><Icon name="flame" size={size} tint={color.accent} filled /></View>}
        <View><Icon name="flame" size={size} /></View>
      </Animated.View>
    </View>
  );
}
