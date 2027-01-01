// Checks Premium purchases with Apple and Google and saves the result. It answers
// "Not set up" until the store settings are saved in Supabase > Edge Functions > Secrets:
//   APPLE_APP_ID            the number in the app's App Store address
//   GOOGLE_SERVICE_ACCOUNT  the key file of a service account that can see orders
//   GOOGLE_PUSH_KEY         any long password; also goes in the address Google calls
import { appleChecks } from './apple.ts';
import { googleChecks } from './google.ts';
import { makeHandler, type Sub } from './stores.ts';

declare const Deno: { env: { get(name: string): string | undefined }; serve(h: (r: Request) => Promise<Response>): void };
const env = (name: string) => Deno.env.get(name) ?? '';
const APP = 'app.kairo.gym';
const base = env('SUPABASE_URL');
// Supabase fills these in by itself. Newer projects may only have the second kind.
const key = (old: string, now: string) => env(old) || (JSON.parse(env(now) || '{}') as { default?: string }).default || '';
const open = key('SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEYS');
const secret = key('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEYS');

Deno.serve(makeHandler({
  now: Date.now,
  async userOf(authorization) {
    if (!authorization) return null;
    const r = await fetch(`${base}/auth/v1/user`, { headers: { authorization, apikey: open } });
    return r.ok ? (await r.json()).id : null;
  },
  apple: env('APPLE_APP_ID') ? appleChecks(APP, Number(env('APPLE_APP_ID'))) : null,
  google: env('GOOGLE_SERVICE_ACCOUNT') ? googleChecks(APP, env('GOOGLE_SERVICE_ACCOUNT'), env('GOOGLE_PUSH_KEY')) : null,
  async save(who, s: Sub) {
    const r = await fetch(`${base}/rest/v1/rpc/record_subscription`, {
      method: 'POST',
      headers: { apikey: secret, ...(!secret.startsWith('sb_') && { authorization: `Bearer ${secret}` }), 'content-type': 'application/json' },
      body: JSON.stringify({
        who, sub_id: s.id, from_store: s.store, of_product: s.product, new_status: s.status, is_trial: s.trial,
        ends: new Date(s.expires).toISOString(), told: new Date(s.told).toISOString(), is_sandbox: s.sandbox, replaces: s.replaces ?? null,
      }),
    });
    const said = await r.json();
    // The account this was bought with has been deleted.
    if (said?.code === '23503' || said?.code === '22P02') return 'no_account';
    if (!r.ok) throw new Error(`Saving failed: ${r.status} ${said?.message ?? ''}`);
    return said;
  },
}));
