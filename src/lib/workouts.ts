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
export const colorOf = (workout: string) => COLORS[workout] ?? plate.white;
