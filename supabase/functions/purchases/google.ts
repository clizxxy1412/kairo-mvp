import type { GoogleSub, Outside } from './stores.ts';

const url64 = (b: Uint8Array | string) => btoa(typeof b === 'string' ? b : String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Asks Google Play about a purchase, signed in as the service account whose key file is in "json". */
export function googleChecks(packageName: string, json: string, pushKey: string, ask: typeof fetch = fetch): NonNullable<Outside['google']> {
  const account = JSON.parse(json) as { client_email: string; private_key: string };
  let access = { token: '', until: 0 };
  const signIn = async () => {
    const now = Math.floor(Date.now() / 1000);
    if (access.until > now + 60) return access.token;
    const der = Uint8Array.from(atob(account.private_key.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0));
    const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
    const claim = { iss: account.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 };
    const text = `${url64('{"alg":"RS256","typ":"JWT"}')}.${url64(JSON.stringify(claim))}`;
    const signature = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(text)));
    const r = await ask(claim.aud, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${text}.${url64(signature)}` }) });
    if (!r.ok) throw new Error(`Google sign-in failed: ${r.status}`);
    const { access_token, expires_in } = await r.json();
    access = { token: access_token, until: now + expires_in };
    return access_token;
  };
  const call = async (path: string, init?: RequestInit) => {
    const r = await ask(`https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${packageName}/purchases/${path}`, { ...init, headers: { authorization: `Bearer ${await signIn()}` } });
    if (!r.ok) throw new Error(`Google Play said ${r.status}`);
    return r;
  };
  return {
    pushKey,
    get: async (token) => (await (await call(`subscriptionsv2/tokens/${encodeURIComponent(token)}`)).json()) as GoogleSub,
    async acknowledge(token, product) {
      await call(`subscriptions/${encodeURIComponent(product)}/tokens/${encodeURIComponent(token)}:acknowledge`, { method: 'POST' });
    },
  };
}
