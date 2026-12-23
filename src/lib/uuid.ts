export function uuid(): string {
  const c = globalThis.crypto as Partial<Crypto> | undefined;
  if (c?.randomUUID) return c.randomUUID();
  // Only names files, so Math.random is good enough where crypto is missing.
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
}
