// What the stores say about a subscription, put into the words the database uses.
// Plain data in, plain data out, so tests/purchases.test.ts can check every case.

export type Status = 'active' | 'grace' | 'cancelled' | 'hold' | 'expired' | 'refunded';
export type Sub = {
  id: string;
  store: 'apple' | 'google';
  product: string;
  /** 'paid' means the store did not say here whether it will renew. */
  status: Status | 'paid';
  trial: boolean;
  /** Milliseconds, like every time here. */
  expires: number;
  told: number;
  sandbox: boolean;
  /** The id this one takes the place of, when a plan was changed. */
  replaces?: string;
  /** The Repeat account it was bought with, if the store knows. */
  account?: string;
};

/** The ids to create in App Store Connect and Google Play. The app asks for the same two. */
export const PRODUCTS = ['premium_monthly', 'premium_yearly'];

export class NotOurs extends Error {}
export class Forged extends Error {}

type Transaction = {
  originalTransactionId?: string; productId?: string; expiresDate?: number; revocationDate?: number; signedDate?: number;
  offerType?: number; offerDiscountType?: string; environment?: string; appAccountToken?: string;
};
type Renewal = { autoRenewStatus?: number; gracePeriodExpiresDate?: number; isInBillingRetryPeriod?: boolean; signedDate?: number };

export function fromApple(t: Transaction, r: Renewal | undefined, now: number): Sub {
  if (!t.originalTransactionId || !t.expiresDate || !t.signedDate || !PRODUCTS.includes(t.productId ?? '')) throw new NotOurs('Not a Premium subscription');
  const grace = r?.gracePeriodExpiresDate ?? 0;
  const status = t.revocationDate ? 'refunded'
    : t.expiresDate <= now ? (grace > now ? 'grace' : r?.isInBillingRetryPeriod ? 'hold' : 'expired')
    : !r ? 'paid'
    : r.autoRenewStatus === 0 ? 'cancelled' : 'active';
  return {
    id: `apple:${t.originalTransactionId}`, store: 'apple', product: t.productId!, status,
    trial: t.offerType === 1 && t.offerDiscountType === 'FREE_TRIAL',
    expires: status === 'grace' ? grace : t.expiresDate,
    told: Math.max(t.signedDate, r?.signedDate ?? 0), sandbox: t.environment !== 'Production',
    ...(t.appAccountToken && { account: t.appAccountToken }),
  };
}

type Line = { productId?: string; expiryTime?: string; offerPhase?: { freeTrial?: unknown }; offerDetails?: { offerTags?: string[] } };
export type GoogleSub = {
  subscriptionState?: string; lineItems?: Line[]; linkedPurchaseToken?: string; testPurchase?: unknown;
  acknowledgementState?: string; externalAccountIdentifiers?: { obfuscatedExternalAccountId?: string };
};
const GOOGLE: Record<string, Status> = {
  SUBSCRIPTION_STATE_ACTIVE: 'active',
  SUBSCRIPTION_STATE_IN_GRACE_PERIOD: 'grace',
  SUBSCRIPTION_STATE_CANCELED: 'cancelled',
  SUBSCRIPTION_STATE_ON_HOLD: 'hold',
  SUBSCRIPTION_STATE_PAUSED: 'hold',
  SUBSCRIPTION_STATE_EXPIRED: 'expired',
};

/** Null while a payment is still pending: nothing has been bought yet. */
export function fromGoogle(token: string, s: GoogleSub, now: number, revoked = false): Sub | null {
  const line = s.lineItems?.find((l) => PRODUCTS.includes(l.productId ?? ''));
  if (!line) throw new NotOurs('Not a Premium subscription');
  const status = GOOGLE[s.subscriptionState ?? ''];
  if (!status || !line.expiryTime) return null;
  return {
    id: `google:${token}`, store: 'google', product: line.productId!,
    status: revoked && status === 'expired' ? 'refunded' : status,
    trial: line.offerPhase ? line.offerPhase.freeTrial !== undefined : !!line.offerDetails?.offerTags?.includes('trial'),
    expires: Date.parse(line.expiryTime), told: now, sandbox: s.testPurchase !== undefined,
    ...(s.linkedPurchaseToken && { replaces: `google:${s.linkedPurchaseToken}` }),
    ...(s.externalAccountIdentifiers?.obfuscatedExternalAccountId && { account: s.externalAccountIdentifiers.obfuscatedExternalAccountId }),
  };
}

/** Everything that talks to the outside, so tests can stand in for it. */
export type Outside = {
  now(): number;
  /** The account a sign-in token belongs to. */
  userOf(authorization: string | null): Promise<string | null>;
  apple: { transaction(jws: string): Promise<Transaction>; notification(jws: string): Promise<{ type?: string; transaction?: Transaction; renewal?: Renewal }> } | null;
  google: { get(token: string): Promise<GoogleSub>; acknowledge(token: string, product: string): Promise<void>; pushKey: string } | null;
  save(who: string | null, sub: Sub): Promise<string>;
};

const say = (status: number, body: object) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type' },
});

/** News from a store goes to whoever has the subscription already, or else to the account it was bought with. */
async function saveNews(out: Outside, sub: Sub) {
  const result = await out.save(null, sub);
  return result === 'unknown' && sub.account ? out.save(sub.account, sub) : result;
}

async function google(out: NonNullable<Outside['google']>, all: Outside, token: string, who: string | null, revoked = false) {
  const info = await out.get(token);
  const sub = fromGoogle(token, info, all.now(), revoked);
  if (!sub) return 'pending';
  const result = who ? await all.save(who, sub) : await saveNews(all, sub);
  // Google refunds a purchase that nobody acknowledges within three days.
  if (result === 'ok' && info.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING') await out.acknowledge(token, sub.product);
  return result;
}

/**
 * Three callers: the app right after a purchase or a restore (signed in), Apple's
 * server notifications (/apple) and Google's (/google?key=…). Nothing anyone sends
 * is believed until Apple's signature checks out or Google confirms it.
 */
export const makeHandler = (out: Outside) => async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return say(200, {});
  if (req.method !== 'POST') return say(405, { error: 'Use POST' });
  const url = new URL(req.url);
  const path = url.pathname.split('/').pop();
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') return say(400, { error: 'Nothing was sent' });

    if (path === 'apple') {
      if (!out.apple) return say(503, { error: 'Not set up' });
      const news = await out.apple.notification(String(body.signedPayload));
      if (!news.transaction) return say(200, { result: 'nothing_to_do' });
      return say(200, { result: await saveNews(out, fromApple(news.transaction, news.renewal ?? {}, out.now())) });
    }
    if (path === 'google') {
      if (!out.google) return say(503, { error: 'Not set up' });
      if (!out.google.pushKey || url.searchParams.get('key') !== out.google.pushKey) return say(403, { error: 'Wrong key' });
      const news = JSON.parse(atob(String(body.message?.data ?? 'e30=')));
      const token = news.subscriptionNotification?.purchaseToken ?? news.voidedPurchaseNotification?.purchaseToken;
      if (!token) return say(200, { result: 'nothing_to_do' });
      const revoked = !!news.voidedPurchaseNotification || news.subscriptionNotification?.notificationType === 12;
      return say(200, { result: await google(out.google, out, token, null, revoked) });
    }

    const who = await out.userOf(req.headers.get('authorization'));
    if (!who) return say(401, { error: 'Sign in first' });
    if (typeof body.token !== 'string' || body.token.length > 20_000) return say(400, { error: 'Nothing was sent' });
    if (body.store === 'apple') {
      if (!out.apple) return say(503, { error: 'Not set up' });
      return say(200, { result: await out.save(who, fromApple(await out.apple.transaction(body.token), undefined, out.now())) });
    }
    if (body.store === 'google') {
      if (!out.google) return say(503, { error: 'Not set up' });
      return say(200, { result: await google(out.google, out, body.token, who) });
    }
    return say(400, { error: 'Unknown store' });
  } catch (e) {
    if (e instanceof NotOurs) return say(200, { result: 'not_ours' });
    // A bad signature is final. Anything else may work later, and the stores try again on a 500.
    const forged = e instanceof Forged;
    console.error('purchases', path, forged ? 'bad signature' : e);
    return forged ? say(400, { error: 'The store did not sign this' }) : say(500, { error: 'Could not check this purchase. Try again in a moment.' });
  }
};
