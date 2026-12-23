import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect } from 'react';
import { AppState } from 'react-native';

const TAG = 'filming';

/** Keeps the screen on. Browsers drop this when you leave, so ask again on return. */
export function useScreenAwake() {
  useEffect(() => {
    // Not fatal: without it the phone may dim, and recording resumes when it is woken.
    const on = () => activateKeepAwakeAsync(TAG).catch((e) => console.log('Screen may turn off', e));
    on();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') on();
    });
    return () => {
      sub.remove();
      deactivateKeepAwake(TAG).catch(() => {});
    };
  }, []);
}
