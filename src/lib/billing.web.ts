import { api } from './api';
import type { Billing, Plan } from './plans';

/** Premium is sold through the App Store and Google Play, so the browser version only shows it. */
const none: Billing = {
  sells: false,
  store: '',
  start: () => () => {},
  plans: async () => [],
  buy: async () => false,
  restore: async () => 0,
  manage: async () => {},
};

/** The demo acts like an iPhone, with made-up prices, so the paywall can be tried without a store. */
const trial = { unit: 'week', value: 1 };
const PLANS: Plan[] = [
  { id: 'premium_yearly', name: 'Yearly', each: 'year', price: '$39.99', trial },
  { id: 'premium_monthly', name: 'Monthly', each: 'month', price: '$4.99', trial },
];
let tell: Parameters<Billing['start']>[0] = () => {};
const pretend: Billing = {
  sells: true,
  store: 'App Store',
  start: (done) => {
    tell = done;
    return () => {};
  },
  plans: async () => PLANS,
  async buy(plan) {
    await api.savePurchase('apple', plan.id);
    tell('Welcome to Premium. This is the demo, so nothing was paid.', true);
    return true;
  },
  restore: async () => 0,
  manage: async () => {
    throw new Error('In the real app this opens your App Store subscriptions.');
  },
};

export const billing = api.demo ? pretend : none;
