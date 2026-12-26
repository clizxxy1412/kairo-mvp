import * as Haptics from 'expo-haptics';

/** A short buzz, on devices that can. expo-haptics tries a workaround on iPhone browsers, which Apple may stop allowing. */
export const buzz = () => {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
};
