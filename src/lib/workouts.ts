import { plate } from '@/ui/theme';

export const WORKOUTS = ['Push', 'Pull', 'Legs', 'Upper', 'Lower', 'Full body', 'Chest', 'Back', 'Shoulders', 'Arms', 'Core', 'Cardio'];

export const TEMPLATES: { name: string; about: string; days: (string | null)[] }[] = [
  { name: 'Full body', about: '3 days, good if you are starting out', days: ['Full body', null, 'Full body', null, 'Full body', null, null] },
  { name: 'Upper lower', about: '4 days', days: ['Upper', 'Lower', null, 'Upper', 'Lower', null, null] },
  { name: 'One muscle a day', about: '5 days', days: ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', null, null] },
  { name: 'Push pull legs', about: '6 days', days: ['Push', 'Pull', 'Legs', 'Push', 'Pull', 'Legs', null] },
];

// Colours follow competition bumper plates: 25 red, 20 blue, 15 yellow, 10 green, 5 white.
const COLORS: Record<string, string> = {
  Push: plate.red, Chest: plate.red,
  Pull: plate.blue, Back: plate.blue, Upper: plate.blue,
  Legs: plate.yellow, Lower: plate.yellow,
  Shoulders: plate.green, Core: plate.green, Cardio: plate.green,
  'Full body': plate.red, Arms: plate.white,
};
// For workouts people type themselves: the first muscle they mention decides.
const HINTS: [RegExp, string][] = [
  [/\b(push|chest|bench|full|total)/i, plate.red],
  [/\b(pull|back|lats?|upper|deadlift)/i, plate.blue],
  [/\b(legs?|lower|quads?|hams?|hamstrings?|glutes?|calves|squats?)\b/i, plate.yellow],
  [/\b(shoulders?|delts?|core|abs|cardio|run|running|boxing|hiit|conditioning)\b/i, plate.green],
  [/\b(arms?|bis?|biceps?|tris?|triceps?|forearms?)\b/i, plate.white],
];
export function colorOf(workout: string): string {
  const known = COLORS[workout];
  if (known) return known;
  const found = HINTS.map(([words, tint]) => ({ at: workout.search(words), tint })).filter((h) => h.at >= 0);
  return found.sort((a, b) => a.at - b.at)[0]?.tint ?? plate.white;
}

/** Tidies a split someone typed: no stray spaces, and an empty day is a rest day. */
export const cleanDays = (days: (string | null)[]) =>
  days.map((d) => {
    const typed = d?.trim().replace(/\s+/g, ' ');
    if (!typed || /^(rest|rest day|off)$/i.test(typed)) return null;
    return WORKOUTS.find((w) => w.toLowerCase() === typed.toLowerCase()) ?? typed;
  });
