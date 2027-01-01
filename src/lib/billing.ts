// Buying Premium in the App Store or Google Play. The phone only passes on what
// the store handed it: our server asks the store before anything is unlocked.
import {
  deepLinkToSubscriptions, endConnection, fetchProducts, finishTransaction, getAvailablePurchases, initConnection, isUserCancelledError,
  isEligibleForIntroOfferIOS, purchaseErrorListener, purchaseUpdatedListener, requestPurchase, type ProductSubscription, type Purchase, type SubscriptionOffer,
} from 'expo-iap';
import { Platform } from 'react-native';
import { api } from './api';
import { PRODUCTS, type Billing, type Plan } from './plans';

const STORE = Platform.OS === 'ios' ? 'apple' : 'google';
const PACKAGE = 'app.kairo.gym';
const ours = (p: Purchase) => (PRODUCTS as readonly string[]).includes(p.productId);

let connecting: Promise<unknown> | null = null;
const connect = () =>
  (connecting ??= initConnection().catch((e) => {
    connecting = null;
    throw e;
  }));

/** Gives one purchase to our server. Only then is the store told that it arrived, so a lost connection loses nothing. */
async function handIn(p: Purchase) {
  if (!p.purchaseToken) throw new Error('The store sent an empty receipt. Try Restore purchases.');
  const result = await api.savePurchase(STORE, p.purchaseToken);
  if (result === 'ok' || result === 'old_news' || result === 'other_account') await finishTransaction({ purchase: p, isConsumable: false });
  return result;
}

const plan = async (product: ProductSubscription): Promise<Plan[]> => {
  const id = PRODUCTS.find((x) => x === product.id);
  if (!id) return [];
  const yearly = id === 'premium_yearly';
  const offers = ('subscriptionOffers' in product ? product.subscriptionOffers : null) ?? [];
  // Google leaves out a trial that was already used. Apple lists it anyway, so ask.
  const group = 'subscriptionGroupIdIOS' in product ? product.subscriptionGroupIdIOS : null;
  const allowed = STORE === 'google' || (!!group && (await isEligibleForIntroOfferIOS(group).catch(() => false)));
  const free = allowed ? offers.find((o: SubscriptionOffer) => o.paymentMode === 'free-trial') : undefined;
  // On Google the plain price is an offer too. On iPhones only special prices are.
  const plain = offers.find((o: SubscriptionOffer) => o !== free);
  const n = free?.period ? { unit: free.period.unit, value: free.period.value * (free.periodCount ?? 1) } : null;
  // The last price on a Google offer is the one it goes on with.
  const lasting = (free ?? plain)?.pricingPhasesAndroid?.pricingPhaseList.at(-1)?.formattedPrice;
  return [{
    id, name: yearly ? 'Yearly' : 'Monthly', each: yearly ? 'year' : 'month', price: lasting ?? product.displayPrice,
    trial: n && n.unit !== 'unknown' ? n : null, offer: (free ?? plain)?.offerTokenAndroid ?? undefined,
  }];
};

export const billing: Billing = {
  sells: true,
  store: STORE === 'apple' ? 'App Store' : 'Google Play',
  start(done) {
    const bought = purchaseUpdatedListener(async (p) => {
      if (!ours(p)) return;
      if (p.purchaseState === 'pending') return done('Your payment is waiting to be approved. Premium starts as soon as it is.', false);
      try {
        const result = await handIn(p);
        if (result === 'ok') done('Welcome to Premium.', true);
        else if (result === 'other_account') done('This subscription belongs to another account here. Sign in to that one to use it.', false);
        else if (result === 'pending') done('Your payment is waiting to be approved. Premium starts as soon as it is.', false);
        else done('', false);
      } catch (e) {
        done(`Your payment went through, but we could not check it yet. Tap Restore purchases to try again. ${(e as Error).message}`, false);
      }
    });
    const failed = purchaseErrorListener((e) => {
      if (!isUserCancelledError(e)) done(`The store could not finish this. ${e.message}`, false);
    });
    connect().catch(() => {});
    return () => {
      bought.remove();
      failed.remove();
      connecting = null;
      endConnection().catch(() => {});
    };
  },
  async plans() {
    await connect();
    const found = ((await fetchProducts({ skus: [...PRODUCTS], type: 'subs' })) ?? []) as ProductSubscription[];
    return (await Promise.all(found.map(plan))).flat().sort((a, b) => b.id.localeCompare(a.id));
  },
  async buy(p, userId) {
    await connect();
    try {
      await requestPurchase({
        type: 'subs',
        request: {
          // The store keeps our account id with the purchase, so a later renewal finds its way back.
          apple: { sku: p.id, appAccountToken: userId },
          google: { skus: [p.id], obfuscatedAccountId: userId, ...(p.offer && { subscriptionOffers: [{ sku: p.id, offerToken: p.offer }] }) },
        },
      });
      return true;
    } catch (e) {
      if (isUserCancelledError(e)) return false;
      throw e;
    }
  },
  async restore() {
    await connect();
    const found = ((await getAvailablePurchases()) ?? []).filter(ours);
    let good = 0;
    for (const p of found) {
      const result = await handIn(p);
      if (result === 'other_account') throw new Error('This subscription belongs to another account here. Sign in to that one to use it.');
      if (result === 'ok' || result === 'old_news') good++;
    }
    return good;
  },
  async manage(product) {
    await deepLinkToSubscriptions({ packageNameAndroid: PACKAGE, skuAndroid: product });
  },
};
