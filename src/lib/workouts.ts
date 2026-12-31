export const WORKOUTS = ['Push', 'Pull', 'Legs', 'Upper', 'Lower', 'Full body', 'Chest', 'Back', 'Shoulders', 'Arms', 'Core', 'Cardio'];

export const TEMPLATES: { name: string; about: string; days: (string | null)[] }[] = [
  { name: 'Full body', about: '3 days, good if you are starting out', days: ['Full body', null, 'Full body', null, 'Full body', null, null] },
  { name: 'Upper lower', about: '4 days', days: ['Upper', 'Lower', null, 'Upper', 'Lower', null, null] },
  { name: 'One muscle a day', about: '5 days', days: ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', null, null] },
  { name: 'Push pull legs', about: '6 days', days: ['Push', 'Pull', 'Legs', 'Push', 'Pull', 'Legs', null] },
];

/** Tidies a split someone typed: no stray spaces, and an empty day is a rest day. */
export const cleanDays = (days: (string | null)[]) =>
  days.map((d) => {
    const typed = d?.trim().replace(/\s+/g, ' ');
    if (!typed || /^(rest|rest day|off)$/i.test(typed)) return null;
    return WORKOUTS.find((w) => w.toLowerCase() === typed.toLowerCase()) ?? typed;
  });
