import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet } from 'react-native';
import { DISC, Logo, LOGO, Mark } from './Logo';
import { color, motion } from './theme';

// The same size as the picture public/index.html and the phone's splash screen show first.
const MARK = 100;
const WIDTH = 224;
const native = Platform.OS !== 'web';

// Where the plate sits inside the logo, measured from the logo's centre.
const k = WIDTH / LOGO.width;
const HOME = { x: (DISC.x - LOGO.width / 2) * k, y: (DISC.y - LOGO.height / 2) * k, scale: (DISC.r * 2 * k) / MARK };

/**
 * The plate and fork shrinks into the "p" while the rest of the logo appears,
 * about a second in all. The app loads underneath, and once it is ready this
 * only finishes the move and gets out of the way. It mounts once per cold start,
 * so coming back from the background never shows it.
 */
export function Launch({ ready }: { ready: boolean }) {
  const move = useRef(new Animated.Value(0)).current;
  const words = useRef(new Animated.Value(0)).current;
  const cover = useRef(new Animated.Value(1)).current;
  const [reduce, setReduce] = useState(false);
  const [moved, setMoved] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    if (!native) document.getElementById('opening')?.remove();
    const to = (value: Animated.Value, duration: number, delay = 0) =>
      Animated.timing(value, { toValue: 1, duration, delay, easing: Easing.inOut(Easing.cubic), useNativeDriver: native });
    AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((still) => {
      setReduce(still);
      const steps = still ? [to(words, motion.slow, motion.quick)] : [to(move, 480, motion.quick), to(words, motion.slow, motion.quick + 260)];
      Animated.parallel(steps).start(() => setMoved(true));
    });
  }, []);
  useEffect(() => {
    if (moved && ready) Animated.timing(cover, { toValue: 0, duration: motion.base, delay: motion.quick, useNativeDriver: native }).start(() => setGone(true));
  }, [moved, ready]);

  if (gone) return null;
  const go = (from: number, to: number) => move.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  return (
    <Animated.View pointerEvents={moved && ready ? 'none' : 'auto'} testID="launch" style={[s.cover, { opacity: cover }]}>
      <Animated.View style={{ opacity: words }}><Logo width={WIDTH} /></Animated.View>
      <Animated.View
        style={[s.mark, {
          opacity: reduce ? words.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) : words.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
          transform: [{ translateX: go(0, HOME.x) }, { translateY: go(0, HOME.y) }, { scale: go(1, HOME.scale) }],
        }]}
      >
        <Mark size={MARK} />
      </Animated.View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFill, zIndex: 50, alignItems: 'center', justifyContent: 'center', backgroundColor: color.background },
  mark: { position: 'absolute' },
});
