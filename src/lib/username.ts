export const MIN_USERNAME = 3;

/** Matches the rule on profiles.username in the database. */
export const cleanUsername = (v: string) => v.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20);
