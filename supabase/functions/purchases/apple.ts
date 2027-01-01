import 'reflect-metadata';
import { BasicConstraintsExtension, X509Certificate } from '@peculiar/x509';
import { compactVerify, decodeJwt } from 'jose';
import { Forged, type Outside } from './stores.ts';

/**
 * Apple Root CA - G3, from https://www.apple.com/certificateauthority/
 * SHA-256 63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179
 */
export const APPLE_ROOT =
  'MIICQzCCAcmgAwIBAgIILcX8iNLFS5UwCgYIKoZIzj0EAwMwZzEbMBkGA1UEAwwSQXBwbGUgUm9vdCBDQSAtIEczMSYwJAYDVQQLDB1BcHBsZSBDZXJ0aWZpY2F0aW9uIEF1dGhvcml0eTETMBEGA1UECgwKQXBwbGUgSW5jLjELMAkGA1UEBhMCVVMwHhcNMTQwNDMwMTgxOTA2WhcNMzkwNDMwMTgxOTA2WjBnMRswGQYDVQQDDBJBcHBsZSBSb290IENBIC0gRzMxJjAkBgNVBAsMHUFwcGxlIENlcnRpZmljYXRpb24gQXV0aG9yaXR5MRMwEQYDVQQKDApBcHBsZSBJbmMuMQswCQYDVQQGEwJVUzB2MBAGByqGSM49AgEGBSuBBAAiA2IABJjpLz1AcqTtkyJygRMc3RCV8cWjTnHcFBbZDuWmBSp3ZHtfTjjTuxxEtX/1H7YyYl3J6YRbTzBPEVoA/VhYDKX1DyxNB0cTddqXl5dvMVztK517IDvYuVTZXpmkOlEKMaNCMEAwHQYDVR0OBBYEFLuw3qFYM4iapIqZ3r6966/ayySrMA8GA1UdEwEB/wQFMAMBAf8wDgYDVR0PAQH/BAQDAgEGMAoGCCqGSM49BAMDA2gAMGUCMQCD6cHEFl4aXTQY2e3v9GwOAEZLuN+yRhHFD/3meoyhpmvOwgPUnPWTxnS4at+qIxUCMG1mihDK1A3UT82NQz60imOlM27jbdoXt2QfyFMm+YhidDkLF1vLUagM6BgD56KyKA==';

/** Marks that only Apple's App Store signing certificates carry. */
const LEAF = '1.2.840.113635.100.6.11.1';
const MIDDLE = '1.2.840.113635.100.6.2.1';

/**
 * Checks Apple's signature. Apple's own library can't run on Supabase, which lacks
 * the certificate calls it needs, so these are the same checks with web crypto.
 * Real purchases and test ones, such as by app reviewers, are both signed by Apple.
 */
export function appleChecks(bundleId: string, appId: number, root = APPLE_ROOT): NonNullable<Outside['apple']> {
  const top = new X509Certificate(root);

  // Nothing here goes online, so a message that fails now would fail every time.
  const open = (jws: string) => read(jws).catch((e) => { throw new Forged(String(e)); });
  async function read(jws: string) {
    const { payload } = await compactVerify(jws, async ({ x5c }) => {
      if (x5c?.length !== 3) throw new Error('no certificates');
      const [leaf, middle] = [new X509Certificate(x5c[0]), new X509Certificate(x5c[1])];
      // Apple's certificates change now and then, so each is checked as of the signing.
      const date = new Date(Number(decodeJwt(jws).signedDate));
      const signed = async (one: X509Certificate, by: X509Certificate) =>
        one.issuer === by.subject && (await one.verify({ publicKey: by.publicKey, date }));
      const good =
        (await signed(top, top)) && (await signed(middle, top)) && (await signed(leaf, middle)) &&
        middle.getExtension(BasicConstraintsExtension)?.ca && middle.getExtension(MIDDLE) && leaf.getExtension(LEAF);
      if (!good) throw new Error('not a chain from Apple');
      return leaf.publicKey.export();
    }, { algorithms: ['ES256'] });
    return JSON.parse(new TextDecoder().decode(payload));
  }
  const known = (environment: unknown) => {
    if (environment !== 'Production' && environment !== 'Sandbox') throw new Forged('not from the App Store');
  };
  async function transaction(jws: string) {
    const t = await open(jws);
    known(t.environment);
    if (t.bundleId !== bundleId) throw new Forged('another app');
    return t;
  }
  return {
    transaction,
    async notification(jws) {
      const { notificationType, data } = await open(jws);
      if (data) {
        known(data.environment);
        if (data.bundleId !== bundleId || (data.environment === 'Production' && data.appAppleId !== appId)) throw new Forged('another app');
      }
      return {
        type: notificationType,
        transaction: data?.signedTransactionInfo ? await transaction(data.signedTransactionInfo) : undefined,
        renewal: data?.signedRenewalInfo ? await open(data.signedRenewalInfo) : undefined,
      };
    },
  };
}
