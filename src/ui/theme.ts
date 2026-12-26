export const color = {
  black: '#0D0D0F',
  rubber: '#161619',
  knurl: '#2B2E33',
  line: '#FFFFFF10',
  steel: '#9AA1A9',
  chalk: '#F4F3EF',
};
export const plate = { red: '#E0262D', blue: '#2B6FE0', yellow: '#F5BE16', green: '#21A35C', white: '#E9E7E1' };

/** A raised surface. */
export const card = { backgroundColor: color.rubber, borderRadius: 12, borderWidth: 1, borderColor: color.line };

/** Backgrounds for people without a photo. Dark enough for white initials. */
export const people = [
  ['#C8323A', '#6E1420'], ['#2F6FD6', '#173A7A'], ['#1F9A63', '#0D4A33'], ['#C77A1B', '#6B3A0A'],
  ['#7A55C7', '#3A2470'], ['#1C93A3', '#0C4753'], ['#B8457F', '#5B1A3D'], ['#5F738A', '#2B3644'],
] as const;

export const font = {
  heavy: 'SairaCondensed_800ExtraBold',
  bold: 'SairaCondensed_700Bold',
  text: 'SairaSemiCondensed_400Regular',
  medium: 'SairaSemiCondensed_500Medium',
  strong: 'SairaSemiCondensed_600SemiBold',
};
