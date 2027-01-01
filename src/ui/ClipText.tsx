import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Say } from '@/lib/pack';
import { T } from './kit';
import { SAY } from './say';
import { color, radius } from './theme';

/** The words someone put over a clip. exportClip.web.ts draws the same into a saved video. */
export function ClipText({ say }: { say: Say | undefined }) {
  const [width, setWidth] = useState(0);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {say && width > 0 && (
        <View style={[s.row, { top: `${say.y * 100}%`, left: (width - SAY.screen) / 2, transform: [{ translateY: '-50%' }, { scale: width / SAY.screen }] }]}>
          <View style={s.box}><T kind="heading" allowFontScaling={false} tint={color.onMedia} style={{ textAlign: 'center' }}>{say.text}</T></View>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  row: { position: 'absolute', width: SAY.screen, alignItems: 'center' },
  box: { maxWidth: SAY.widest, paddingHorizontal: SAY.side, paddingVertical: SAY.above, borderRadius: radius.small, backgroundColor: color.onMediaFill },
});
