// Every colour, size and duration in the app. Screens use these names, never raw values;
// tests/unit.test.ts checks that.

export const color = {
  background: '#FAF9F6',
  surface: '#FFFFFF',
  /** Too pale for text or as the only sign of a state. Text on top of it is textPrimary. */
  accent: '#C4A46B',
  accentSoft: '#EDE3D0',
  textPrimary: '#171717',
  /** Large or non-essential text only: about 3.5:1 on white. */
  textSecondary: '#8A8A8A',
  border: '#EAE6DF',
  danger: '#B3261E',
  success: '#2E6B47',

  /** Behind and on top of photos and video, which stay dark whatever the app looks like. */
  media: '#171717',
  onMedia: '#FFFFFF',
  onMediaDim: '#FFFFFFCC',
  onMediaLine: '#FFFFFF33',
  onMediaFill: '#17171799',

  scrim: '#17171766',
  clear: '#17171700',
  mediaShade: '#171717CC',

  /** The logo keeps the gold it was drawn in. */
  logoGold: '#B4904A',
};

/** Built on 8, with half steps for things that belong together. */
export const space = { hair: 2, xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32, xxxl: 40 };

export const radius = { small: 8, button: 12, card: 18, round: 999 };

export const font = {
  regular: 'Manrope_400Regular',
  medium: 'Manrope_500Medium',
  semibold: 'Manrope_600SemiBold',
  bold: 'Manrope_700Bold',
};

export const type = {
  /** The workout timer while filming. */
  clock: { fontFamily: font.bold, fontSize: 64, lineHeight: 72, letterSpacing: -2, fontVariant: ['tabular-nums'] },
  /** The same timer over a video. */
  timer: { fontFamily: font.bold, fontSize: 40, lineHeight: 48, letterSpacing: -1, fontVariant: ['tabular-nums'] },
  display: { fontFamily: font.bold, fontSize: 32, lineHeight: 40, letterSpacing: -0.6 },
  title: { fontFamily: font.bold, fontSize: 24, lineHeight: 32, letterSpacing: -0.4 },
  heading: { fontFamily: font.semibold, fontSize: 18, lineHeight: 24, letterSpacing: -0.2 },
  body: { fontFamily: font.regular, fontSize: 16, lineHeight: 24 },
  strong: { fontFamily: font.semibold, fontSize: 16, lineHeight: 24 },
  small: { fontFamily: font.medium, fontSize: 14, lineHeight: 20 },
  tiny: { fontFamily: font.semibold, fontSize: 12, lineHeight: 16 },
} as const;

export const motion = { quick: 150, base: 220, slow: 300 };

/** The top of a Premium member's profile. Text on it is never the dim grey, which is too faint on these. */
export const looks = { plain: undefined, sand: color.accentSoft, gold: color.accent, stone: color.border, ink: color.media };

/** A raised surface. */
export const card = {
  backgroundColor: color.surface, borderRadius: radius.card, borderWidth: 1, borderColor: color.border, boxShadow: '0 1px 3px #1717170A',
};
