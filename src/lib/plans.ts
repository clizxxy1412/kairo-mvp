// What the paywall needs to know about a plan, and the words it says about it.
// The same for both stores, and free of store code so it can be tested.

/** The ids to create in App Store Connect and Google Play, the same two the server accepts. */
export const PRODUCTS = ['premium_monthly', 'premium_yearly'] as const;
export type Length = { unit: string; value: number };
export type Plan = {
  id: (typeof PRODUCTS)[number];
  name: 'Monthly' | 'Yearly';
  each: 'month' | 'year';
  /** Written by the store, in the person's own currency. */
  price: string;
  /** Only when the store says this person can still have one. */
  trial: Length | null;
  /** Google wants this back to start the purchase. */
  offer?: string;
};
export type Billing = {
  /** Whether Premium can be bought in this version of the app. */
  sells: boolean;
  store: string;
  /** Listens for purchases that finish later, such as after a parent approves. Returns how to stop. */
  start(done: (said: string, active: boolean) => void): () => void;
  plans(): Promise<Plan[]>;
  /** The answer comes through start(). False when the person changed their mind. */
  buy(plan: Plan, userId: string): Promise<boolean>;
  /** How many Premium purchases were found and handed to our server. */
  restore(): Promise<number>;
  /** Opens the store's own page for changing or cancelling. */
  manage(product?: string): Promise<void>;
};

export const long = ({ unit, value }: Length) => `${value} ${unit}${value === 1 ? '' : 's'}`;

/** Price, renewal and how to cancel, in that order, right above the button. */
export const termsOf = (p: Plan, store: string) =>
  `${p.trial ? `Free for ${long(p.trial)}, then ${p.price} a ${p.each}` : `${p.price} a ${p.each}`}. It renews by itself every ${p.each} until you cancel. ` +
  `Cancel any time in your ${store} account, at least 24 hours before it renews. You keep Premium until the end of what you paid for${p.trial ? ', and cancelling during the free trial costs nothing' : ''}.`;
