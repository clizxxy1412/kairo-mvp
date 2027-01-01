import { useRef, type ReactNode } from 'react';
import { Animated, PanResponder, Platform, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { useReduceMotion } from './motion';
import { goBack } from './nav';
import { motion } from './theme';

const native = Platform.OS !== 'web';
/** iPhones already do this themselves, from anywhere on the screen (see _layout.tsx). */
const own = Platform.OS !== 'ios';

/** Swiping right anywhere on a screen slides it away and goes back. */
export function SwipeBack({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const { width } = useWindowDimensions();
  const reduce = useReduceMotion();
  const x = useRef(new Animated.Value(0)).current;
  const now = useRef({ width, reduce });
  now.current = { width, reduce };
  const rest = () => Animated.timing(x, { toValue: 0, duration: motion.quick, useNativeDriver: native }).start();
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => own && g.numberActiveTouches < 2 && g.dx > 12 && g.dx > 1.6 * Math.abs(g.dy),
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, g) => !now.current.reduce && x.setValue(Math.max(0, g.dx)),
    onPanResponderRelease: (_, g) => {
      if (g.dx < now.current.width * 0.28 && g.vx < 0.4) return rest();
      if (now.current.reduce) return goBack();
      Animated.timing(x, { toValue: now.current.width, duration: motion.quick, useNativeDriver: native }).start(goBack);
    },
    onPanResponderTerminate: rest,
  })).current;
  if (!own) return <View style={[{ flex: 1 }, style]}>{children}</View>;
  // public/index.html tells the browser to leave sideways moves inside "data-swipe" to us.
  return <Animated.View {...pan.panHandlers} {...{ dataSet: { swipe: '' } }} style={[{ flex: 1 }, style, { transform: [{ translateX: x }] }]}>{children}</Animated.View>;
}
