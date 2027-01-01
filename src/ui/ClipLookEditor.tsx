import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Clip, ClipLook } from '@/lib/types';
import { Field, T } from './kit';
import { Slider } from './Slider';
import { color, radius, space } from './theme';

const PLACES = [['Top', 0.18], ['Middle', 0.5], ['Bottom', 0.64]] as const;
const LONGEST = 30;
/** What a photo lasts when nobody chose. */
const USUAL = 1.5;

/** Text over one clip, and how long a photo stays. "onDone" says it is a good moment to save. */
export function ClipLookEditor({ clip, onChange, onDone }: { clip: Clip; onChange(look: ClipLook): void; onDone(): void }) {
  const look: ClipLook = { overlay: clip.overlay ?? '', overlay_y: clip.overlay_y ?? 0.5, hold_s: clip.hold_s ?? null };
  const done = useRef(onDone);
  done.current = onDone;
  // Saves a moment after the last change, and when another clip is picked.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const soon = setTimeout(() => done.current(), 900);
    return () => clearTimeout(soon);
  }, [look.overlay, look.overlay_y, look.hold_s]);
  useEffect(() => () => done.current(), []);

  return (
    <View style={{ gap: space.m }}>
      <Field label="Text on this clip" value={look.overlay} onChangeText={(overlay) => onChange({ ...look, overlay })} maxLength={80} placeholder="Leg day, set 3" />
      {!!look.overlay.trim() && (
        <View accessibilityRole="radiogroup" accessibilityLabel="Where the text goes" style={{ flexDirection: 'row', gap: space.s }}>
          {PLACES.map(([title, y]) => {
            const on = Math.abs(look.overlay_y - y) < 0.1;
            return (
              <Pressable key={title} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => onChange({ ...look, overlay_y: y })} style={[s.place, on && s.on]}>
                <T kind="strong">{title}</T>
              </Pressable>
            );
          })}
        </View>
      )}
      {clip.kind === 'photo' && (
        <Slider label="Show this photo for" value={(look.hold_s ?? USUAL) - 1} max={LONGEST - 1} step={1}
          text={look.hold_s === null ? 'About 1.5 seconds' : look.hold_s === 1 ? '1 second' : `${look.hold_s} seconds`}
          onChange={(v) => onChange({ ...look, hold_s: v + 1 })} />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  place: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.button, borderWidth: 1, borderColor: color.border },
  on: { backgroundColor: color.accentSoft, borderColor: color.textPrimary },
});
