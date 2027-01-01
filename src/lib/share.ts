import { Platform, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { api } from './api';
import { APP_NAME } from './brand';

const site = () => (Platform.OS === 'web' ? window.location.origin + (process.env.EXPO_BASE_URL ?? '') : (process.env.EXPO_PUBLIC_SITE_URL ?? ''));

/** Opens the share menu, or copies the link where there is none. Null when the person backed out. */
export async function shareInvite(): Promise<'shared' | 'copied' | null> {
  const url = `${site()}/add/${await api.inviteCode()}`;
  const message = `Join my crew on ${APP_NAME}. We keep each other showing up to the gym.`;
  if (Platform.OS !== 'web') {
    const { action } = await Share.share({ message: `${message} ${url}` });
    return action === Share.dismissedAction ? null : 'shared';
  }
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ text: message, url });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return null;
    }
  }
  await Clipboard.setStringAsync(url);
  return 'copied';
}
