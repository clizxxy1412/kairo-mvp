// Checks the purchases function with a pretend Apple: a certificate chain made here,
// signing the same kind of messages. Run with npm test. Also runs in Deno, which is
// what Supabase uses:  deno test -A --no-check --node-modules-dir=manual tests/purchases.test.ts
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createPrivateKey, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { appleChecks, APPLE_ROOT } from '../supabase/functions/purchases/apple.ts';
import { googleChecks } from '../supabase/functions/purchases/google.ts';
import { fromApple, fromGoogle, makeHandler, NotOurs, type GoogleSub, type Outside, type Sub } from '../supabase/functions/purchases/stores.ts';

const DAY = 86_400_000;
const now = Date.now() + 5000; // the certificates are made a moment from now
const dir = mkdtempSync(join(tmpdir(), 'pretend-apple-'));
const at = (f: string) => join(dir, f);
const openssl = (...args: string[]) => execFileSync('openssl', args, { stdio: 'pipe' });

/** A root, a middle and a last certificate with the marks Apple's have. */
function pretendApple(name: string) {
  writeFileSync(at('ext'), '[ca]\nbasicConstraints=critical,CA:TRUE\n[mid]\nbasicConstraints=critical,CA:TRUE\n1.2.840.113635.100.6.2.1=DER:0500\n[leaf]\n1.2.840.113635.100.6.11.1=DER:0500\n');
  for (const part of ['root', 'mid', 'leaf']) {
    openssl('ecparam', '-name', part === 'leaf' ? 'prime256v1' : 'secp384r1', '-genkey', '-noout', '-out', at(`${name}-${part}.key`));
    openssl('req', '-new', '-key', at(`${name}-${part}.key`), '-subj', `/CN=${name} ${part}`, '-out', at(`${name}-${part}.csr`));
  }
  const make = (part: string, ext: string, ...by: string[]) =>
    openssl('x509', '-req', '-sha384', '-in', at(`${name}-${part}.csr`), ...by, '-days', '30', '-extfile', at('ext'), '-extensions', ext, '-outform', 'PEM', '-out', at(`${name}-${part}.pem`));
  make('root', 'ca', '-signkey', at(`${name}-root.key`));
  make('mid', 'mid', '-CA', at(`${name}-root.pem`), '-CAkey', at(`${name}-root.key`), '-set_serial', '2');
  make('leaf', 'leaf', '-CA', at(`${name}-mid.pem`), '-CAkey', at(`${name}-mid.key`), '-set_serial', '3');
  const der = (part: string) => readFileSync(at(`${name}-${part}.pem`), 'utf8').replace(/-----[^-]+-----|\s/g, '');
  const key = createPrivateKey(readFileSync(at(`${name}-leaf.key`)));
  const b64 = (x: object) => Buffer.from(JSON.stringify(x)).toString('base64url');
  return {
    root: der('root'),
    sign(payload: object) {
      const text = `${b64({ alg: 'ES256', x5c: [der('leaf'), der('mid'), der('root')] })}.${b64(payload)}`;
      return `${text}.${sign('sha256', Buffer.from(text), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
    },
  };
}
const apple = pretendApple('Apple');
const crook = pretendApple('Crook');

const ME = '11111111-1111-4111-8111-111111111111';
const bought = (extra = {}) => ({
  originalTransactionId: '100', transactionId: '100', bundleId: 'app.kairo.gym', productId: 'premium_monthly', environment: 'Production',
  purchaseDate: now - DAY, expiresDate: now + 6 * DAY, signedDate: now, offerType: 1, offerDiscountType: 'FREE_TRIAL', appAccountToken: ME, ...extra,
});
const news = (t: object, r: object, data = {}) => apple.sign({
  notificationType: 'DID_CHANGE_RENEWAL_STATUS', notificationUUID: 'n', version: '2.0', signedDate: now,
  data: { bundleId: 'app.kairo.gym', appAppleId: 42, environment: 'Production', signedTransactionInfo: apple.sign(t), signedRenewalInfo: apple.sign({ environment: 'Production', signedDate: now, ...r }), ...data },
});

function setUp(extra: Partial<Outside> = {}) {
  const saved: [string | null, Sub][] = [];
  const out: Outside = {
    now: () => now, userOf: async (a) => (a === 'Bearer me' ? ME : null), apple: appleChecks('app.kairo.gym', 42, apple.root), google: null,
    save: async (who, sub) => (saved.push([who, sub]), 'ok'), ...extra,
  };
  const handle = makeHandler(out);
  const send = async (body: unknown, path = '', auth = 'Bearer me') => {
    const r = await handle(new Request(`https://x.test/functions/v1/purchases${path}`, { method: 'POST', body: JSON.stringify(body), headers: { authorization: auth } }));
    return { status: r.status, body: await r.json() };
  };
  return { saved, send };
}

test('a purchase from the app counts only when Apple signed it, for this app', async () => {
  const { saved, send } = setUp();
  assert.deepEqual(await send({ store: 'apple', token: apple.sign(bought()) }), { status: 200, body: { result: 'ok' } });
  assert.deepEqual(saved[0], [ME, { id: 'apple:100', store: 'apple', product: 'premium_monthly', status: 'paid', trial: true, expires: now + 6 * DAY, told: now, sandbox: false, account: ME }]);

  const good = apple.sign(bought()).split('.');
  const changed = [good[0], Buffer.from(JSON.stringify(bought({ expiresDate: now + 999 * DAY }))).toString('base64url'), good[2]].join('.');
  const bad = [crook.sign(bought()), changed, 'nonsense', 'a.b.c', apple.sign(bought({ bundleId: 'some.other.app' })), apple.sign(bought({ environment: 'Xcode' }))];
  for (const token of bad) assert.notEqual((await send({ store: 'apple', token })).status, 200);
  assert.equal((await send({ store: 'apple', token: apple.sign(bought()) }, '', 'Bearer someone')).status, 401);
  assert.equal((await send({ store: 'apple', token: apple.sign(bought({ productId: 'coins' })) })).body.result, 'not_ours');
  assert.equal(saved.length, 1);
  // The certificate that ships is Apple's own, so the pretend one is refused by it.
  await assert.rejects(appleChecks('app.kairo.gym', 42, APPLE_ROOT).transaction(apple.sign(bought())));
});

test('test purchases by app reviewers work and are marked', async () => {
  const { saved, send } = setUp();
  await send({ store: 'apple', token: apple.sign(bought({ environment: 'Sandbox' })) });
  assert.equal(saved[0][1].sandbox, true);
});

test('news from Apple: cancelled, late payment, ended, refunded', async () => {
  const { saved, send } = setUp();
  const tell = async (t: object, r: object) => {
    assert.equal((await send({ signedPayload: news(t, r) }, '/apple', '')).status, 200);
    return saved[saved.length - 1];
  };
  const [who, first] = await tell(bought(), { autoRenewStatus: 1 });
  assert.deepEqual([who, first.status], [null, 'active']);
  assert.equal((await tell(bought(), { autoRenewStatus: 0 }))[1].status, 'cancelled');
  const past = bought({ expiresDate: now - DAY });
  const late = (await tell(past, { autoRenewStatus: 1, gracePeriodExpiresDate: now + 3 * DAY }))[1];
  assert.deepEqual([late.status, late.expires], ['grace', now + 3 * DAY]);
  assert.equal((await tell(past, { autoRenewStatus: 1, isInBillingRetryPeriod: true }))[1].status, 'hold');
  assert.equal((await tell(past, { autoRenewStatus: 0 }))[1].status, 'expired');
  assert.equal((await tell(bought({ revocationDate: now }), { autoRenewStatus: 0 }))[1].status, 'refunded');
  const count = saved.length;
  assert.equal((await send({ signedPayload: crook.sign({ notificationType: 'TEST', data: {} }) }, '/apple')).status, 400);
  assert.notEqual((await send({ signedPayload: news(bought(), {}, { appAppleId: 7 }) }, '/apple')).status, 200);
  assert.equal(saved.length, count);
});

test('a purchase the app never told us about goes to the account it was made with', async () => {
  const asked: (string | null)[] = [];
  const { send } = setUp({ save: async (who) => (asked.push(who), who ? 'ok' : 'unknown') });
  assert.equal((await send({ signedPayload: news(bought(), { autoRenewStatus: 1 }) }, '/apple')).body.result, 'ok');
  assert.deepEqual(asked, [null, ME]);
});

test('Google: every state, trials, changed plans and acknowledging', async () => {
  const google = (state: string, extra: Partial<GoogleSub> = {}, line = {}): GoogleSub => ({
    subscriptionState: `SUBSCRIPTION_STATE_${state}`, lineItems: [{ productId: 'premium_yearly', expiryTime: new Date(now + DAY).toISOString(), ...line }], ...extra,
  });
  const states = { ACTIVE: 'active', IN_GRACE_PERIOD: 'grace', CANCELED: 'cancelled', ON_HOLD: 'hold', PAUSED: 'hold', EXPIRED: 'expired' };
  for (const [g, ours] of Object.entries(states)) assert.equal(fromGoogle('t', google(g), now)!.status, ours);
  assert.equal(fromGoogle('t', google('PENDING'), now), null);
  assert.equal(fromGoogle('t', google('EXPIRED'), now, true)!.status, 'refunded');
  assert.equal(fromGoogle('t', google('ACTIVE', {}, { offerPhase: { freeTrial: {} } }), now)!.trial, true);
  assert.equal(fromGoogle('t', google('ACTIVE', {}, { offerPhase: { basePrice: {} } }), now)!.trial, false);
  assert.equal(fromGoogle('t', google('ACTIVE', { linkedPurchaseToken: 'old', testPurchase: {} }), now)!.replaces, 'google:old');
  assert.throws(() => fromGoogle('t', google('ACTIVE', {}, { productId: 'coins' }), now), NotOurs);

  const acknowledged: string[] = [];
  const store = { pushKey: 'push', get: async () => google('ACTIVE', { acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING' }), acknowledge: async (t: string, p: string) => void acknowledged.push(`${t} ${p}`) };
  const { saved, send } = setUp({ google: store });
  assert.equal((await send({ store: 'google', token: 'tok' })).body.result, 'ok');
  const push = { message: { data: btoa(JSON.stringify({ subscriptionNotification: { notificationType: 2, purchaseToken: 'tok' } })) } };
  assert.equal((await send(push, '/google?key=wrong')).status, 403);
  assert.equal((await send(push, '/google?key=push')).body.result, 'ok');
  assert.deepEqual([saved.length, acknowledged], [2, ['tok premium_yearly', 'tok premium_yearly']]);
  // Someone else's purchase is not acknowledged for them.
  const other = setUp({ google: store, save: async () => 'other_account' });
  assert.equal((await other.send({ store: 'google', token: 'tok' })).body.result, 'other_account');
  assert.equal(acknowledged.length, 2);
});

test('signing in to Google and asking about a purchase', async () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  const calls: string[] = [];
  const ask = (async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? 'GET'} ${url.replace(/^https:\/\/[^/]+/, '')}`);
    return Response.json(url.includes('oauth2') ? { access_token: 'a', expires_in: 3600 } : { subscriptionState: 'x' });
  }) as typeof fetch;
  const g = googleChecks('app.kairo.gym', JSON.stringify({ client_email: 'x@y.z', private_key: privateKey }), 'k', ask);
  await g.get('a/b');
  await g.acknowledge('a/b', 'premium_monthly');
  const base = '/androidpublisher/v3/applications/app.kairo.gym/purchases';
  assert.deepEqual(calls, ['POST /token', `GET ${base}/subscriptionsv2/tokens/a%2Fb`, `POST ${base}/subscriptions/premium_monthly/tokens/a%2Fb:acknowledge`]);
});

test('before the stores are set up, and when something breaks', async () => {
  const { send } = setUp({ apple: null });
  assert.equal((await send({ store: 'apple', token: 'x' })).status, 503);
  assert.equal((await send({ signedPayload: 'x' }, '/apple')).status, 503);
  assert.equal((await send({ store: 'google', token: 'x' })).status, 503);
  // The stores try again after a 500, so a hiccup in the database loses nothing.
  const broken = setUp({ save: async () => { throw new Error('database away'); } });
  assert.equal((await broken.send({ signedPayload: news(bought(), {}) }, '/apple')).status, 500);
  assert.throws(() => fromApple({}, undefined, now), NotOurs);
});
