import { router } from 'expo-router';
import { api } from '@/lib/api';
import type { Where } from '@/lib/types';

/**
 * Opens the page about Premium. Close any sheet first: on phones a page cannot
 * open above one. Never call this from the filming screen.
 */
export const openPremium = (from: Where) => {
  api.note('paywall', from);
  router.push({ pathname: '/premium', params: { from } });
};
