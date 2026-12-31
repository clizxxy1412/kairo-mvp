import { useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import { T } from './kit';
import { color, radius } from './theme';

const KNOB = 24;

/** A labelled slider. "onDone" fires when the finger lifts, for work that is too heavy to do on every move. */
export function Slider({ label, value, max, step, text, onChange, onDone }: {
  label: string; value: number; max: number; step: number; text: string; onChange(v: number): void; onDone?(v: number): void;
}) {
  const [width, setWidth] = useState(0);
  const now = useRef({ width, max, onChange, onDone, from: 0, last: value });
  Object.assign(now.current, { width, max, onChange, onDone });
  const set = (v: number) => {
    const n = now.current;
    n.last = Math.min(n.max, Math.max(0, Math.round(v / step) * step));
    n.onChange(n.last);
  };
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      const n = now.current;
      n.from = ((e.nativeEvent.locationX - KNOB / 2) / Math.max(1, n.width - KNOB)) * n.max;
      set(n.from);
    },
    onPanResponderMove: (_, g) => set(now.current.from + (g.dx / Math.max(1, now.current.width - KNOB)) * now.current.max),
    onPanResponderRelease: () => now.current.onDone?.(now.current.last),
    onPanResponderTerminate: () => now.current.onDone?.(now.current.last),
  })).current;
  const nudge = (by: number) => {
    set(value + by);
    onDone?.(now.current.last);
  };
  const left = max ? (value / max) * Math.max(0, width - KNOB) : 0;

  return (
    <View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T kind="small">{label}</T>
        <T kind="small">{text}</T>
      </View>
      <View
        {...pan.panHandlers} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={s.touch}
        accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min: 0, max, now: value, text }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => nudge(e.nativeEvent.actionName === 'increment' ? max / 10 : -max / 10)}
        {...{ tabIndex: 0, onKeyDown: (e: { nativeEvent: { key: string } }) => {
          if (e.nativeEvent.key === 'ArrowRight') nudge(step);
          if (e.nativeEvent.key === 'ArrowLeft') nudge(-step);
        } }}
      >
        <View style={s.track} />
        <View style={[s.fill, { width: left + KNOB / 2 }]} />
        <View style={[s.knob, { left }]} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  // Children ignore touches so a tap is always measured from the slider's own edge.
  touch: { height: 44, justifyContent: 'center', touchAction: 'none' } as object,
  track: { height: 4, borderRadius: radius.round, backgroundColor: color.border, pointerEvents: 'none' },
  fill: { position: 'absolute', left: 0, height: 4, borderRadius: radius.round, backgroundColor: color.textPrimary, pointerEvents: 'none' },
  knob: { position: 'absolute', width: KNOB, height: KNOB, borderRadius: radius.round, backgroundColor: color.surface, borderWidth: 2, borderColor: color.textPrimary, pointerEvents: 'none' },
});
