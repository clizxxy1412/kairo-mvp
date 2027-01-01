import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { setLaunched } from './launched';
import { DISC, Logo, LOGO, Mark, Part } from './Logo';
import { color, motion } from './theme';

// public/index.html shows the plate dropping in while the code is still loading.
// WIDTH, EDGE, STAGE and the starting angle have to match what is there.
const WIDTH = 280;
const STAGE = 480;
const EDGE = 16;
const native = Platform.OS !== 'web';

const k = WIDTH / LOGO.width;
const HEIGHT = LOGO.height * k;
const R = DISC.r * k;
const DROP = 340;
const ROLL = 560;
/** How far behind the plate each letter starts. They catch up as it stops. */
const LAG = { r: 44, e: 22 };

/**
 * The opening. The plate drops in on the far left and rolls to the middle with
 * r, e and p behind it. It stops as the bowl of the "p", and "eat" fades in next
 * to it. The app loads underneath and is never held up for longer than that. It
 * mounts once per cold start, so coming back from the background never shows it.
 */
export function Launch({ ready }: { ready: boolean }) {
  const { width, height } = useWindowDimensions();
  const drop = useRef(new Animated.Value(native ? 0 : 1)).current;
  const roll = useRef(new Animated.Value(0)).current;
  const eat = useRef(new Animated.Value(0)).current;
  const cover = useRef(new Animated.Value(1)).current;
  const [plan, setPlan] = useState<'wait' | 'roll' | 'fade'>('wait');
  const [moved, setMoved] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    const first = native ? null : document.getElementById('opening');
    const to = (value: Animated.Value, duration: number, easing = Easing.inOut(Easing.quad), delay = 0) =>
      Animated.timing(value, { toValue: 1, duration, delay, easing, useNativeDriver: native });
    (async () => {
      const still = await AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
      if (still) {
        first?.remove();
        setPlan('fade');
        return to(eat, motion.slow).start(() => setMoved(true));
      }
      // Let the drop that is already on the page land before rolling on from there.
      await Promise.all(first?.getAnimations().map((a) => a.finished.catch(() => {})) ?? []);
      setPlan('roll');
      requestAnimationFrame(() => first?.remove());
      Animated.sequence([
        ...(native ? [to(drop, DROP, Easing.bounce)] : []),
        Animated.parallel([to(roll, ROLL), to(eat, motion.slow, Easing.linear, ROLL - 60)]),
      ]).start(() => setMoved(true));
    })();
  }, []);
  useEffect(() => {
    if (moved && ready) Animated.timing(cover, { toValue: 0, duration: motion.base, delay: motion.quick, useNativeDriver: native }).start(() => {
      setGone(true);
      setLaunched();
    });
  }, [moved, ready]);

  if (gone) return null;
  // From the far left to its place in the "p", turning as far as the ground it covers.
  const far = Math.min(width, STAGE) / 2 - WIDTH / 2 + DISC.x * k - R - EDGE;
  const go = (from: number) => roll.interpolate({ inputRange: [0, 1], outputRange: [from, 0] });
  const seen = roll.interpolate({ inputRange: [0, 0.12], outputRange: [0, 1], extrapolate: 'clamp' });
  return (
    <Animated.View pointerEvents={moved && ready ? 'none' : 'auto'} testID="launch" style={[s.cover, { opacity: cover }]}>
      {plan === 'fade' && <Animated.View style={{ opacity: eat }}><Logo width={WIDTH} /></Animated.View>}
      {plan === 'roll' && (
        <View style={s.stage}>
          <View style={{ width: WIDTH, height: HEIGHT }}>
            {(['r', 'e', 'stem'] as const).map((part) => (
              <Animated.View key={part} style={[s.part, { opacity: seen, transform: [{ translateX: go(-far - (part === 'stem' ? 0 : LAG[part])) }] }]}><Part part={part} width={WIDTH} /></Animated.View>
            ))}
            <Animated.View style={[s.part, { opacity: eat }]}><Part part="eat" width={WIDTH} /></Animated.View>
            <Animated.View style={{
              position: 'absolute', left: DISC.x * k - R, top: DISC.y * k - R,
              transform: [
                { translateX: go(-far) },
                { translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [-height / 2 - R * 2, 0] }) },
                { rotate: roll.interpolate({ inputRange: [0, 1], outputRange: [`${-far / R}rad`, '0rad'] }) },
              ],
            }}>
              <Mark size={R * 2} />
            </Animated.View>
          </View>
        </View>
      )}
    </Animated.View>
  );
}

const s = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFill, zIndex: 50, alignItems: 'center', justifyContent: 'center', backgroundColor: color.background },
  stage: { flex: 1, width: '100%', maxWidth: STAGE, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  part: { position: 'absolute', left: 0, top: 0 },
});
