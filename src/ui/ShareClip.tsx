import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { exportClip, type Exported } from '@/lib/exportClip';
import type { Frame } from '@/lib/pack';
import type { Post } from '@/lib/types';
import { Button, Sheet, T, toast } from './kit';
import { color, space } from './theme';

export function ShareClip({ post, frames, onClose }: { post: Post; frames: Frame[]; onClose(): void }) {
  const [clip, setClip] = useState<Exported | null>(null);
  useEffect(() => {
    let open = true;
    exportClip(frames, { workout: post.workout, username: post.username, music: post.music })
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
  }, []);
  return (
    <Sheet open onClose={onClose} title="Save or share video">
      <View style={{ padding: space.l, gap: space.l }}>
        <T>A video of this with the timer on it, ready for TikTok or Instagram.</T>
        {clip ? <Button title="Save or share" icon="download" onPress={() => clip.share().then(onClose, toast)} /> : (
          <View style={{ height: 52, flexDirection: 'row', gap: space.m, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={color.textSecondary} /><T>Making your video, about 20 seconds</T>
          </View>
        )}
      </View>
    </Sheet>
  );
}
