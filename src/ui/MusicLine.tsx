import { View } from 'react-native';
import { titleOfTrack } from '@/lib/music';
import type { Music } from '@/lib/types';
import { Icon, T } from './kit';
import { space } from './theme';

export const MusicLine = ({ music }: { music: Music }) => (
  <View accessible accessibilityLabel={`Music: ${titleOfTrack(music)}`} style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
    <Icon name="music" size={16} />
    <T kind="small">{titleOfTrack(music)}</T>
  </View>
);
