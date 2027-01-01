import { useEffect, useState } from 'react';
import { ActivityIndicator, Switch, View } from 'react-native';
import { APP_NAME } from '@/lib/brand';
import { usePremium } from '@/lib/data';
import { exportClip, type ClipInfo, type Exported } from '@/lib/exportClip';
import type { Frame } from '@/lib/pack';
import { Button, Row, Sheet, T, toast } from './kit';
import { openPremium } from './premium';
import { color, space } from './theme';

export function ShareClip({ info, frames, onClose }: { info: ClipInfo; frames: Frame[]; onClose(): void }) {
  const premium = usePremium();
  const offered = !!premium && (premium.on || premium.active);
  const [clip, setClip] = useState<Exported | null>(null);
  const [look, setLook] = useState({ plain: !!premium?.active, sharp: !!premium?.active });
  // With nothing to choose, the video is made right away.
  const [making, setMaking] = useState(!offered);
  useEffect(() => {
    if (!making) return;
    let open = true;
    exportClip(frames, info, look)
      .then((c) => open && setClip(c))
      .catch((e) => {
        if (open) {
          toast(e);
          onClose();
        }
      });
    return () => {
      open = false;
    };
  }, [making]);
  const choice = (key: 'plain' | 'sharp', title: string, note: string) => (
    <Row icon={key === 'plain' ? 'crown' : 'download'} title={title} note={premium?.active ? note : 'With Premium'}
      right={<Switch accessibilityLabel={title} value={look[key]} disabled={making} trackColor={{ false: color.border, true: color.accent }} thumbColor={color.surface} {...{ activeThumbColor: color.textPrimary }}
        onValueChange={(on) => {
          if (premium?.active) return setLook({ ...look, [key]: on });
          onClose();
          openPremium('export');
        }} />} />
  );
  return (
    <Sheet open onClose={onClose} title="Save or share video">
      {offered && !clip && (
        <View>
          {choice('plain', `Without the ${APP_NAME} name`, 'Only your timer and your words')}
          {choice('sharp', 'Save in 1080p', 'Sharper, and a bigger file')}
        </View>
      )}
      <View style={{ padding: space.l, gap: space.l }}>
        <T>A video of this with the timer on it, ready for TikTok or Instagram.</T>
        {clip ? <Button title="Save or share" icon="download" onPress={() => clip.share().then(onClose, toast)} /> : !making ? <Button title="Make video" onPress={() => setMaking(true)} /> : (
          <View style={{ height: 52, flexDirection: 'row', gap: space.m, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={color.textSecondary} /><T>Making your video, about 20 seconds</T>
          </View>
        )}
      </View>
    </Sheet>
  );
}
