/**
 * `expo-crypto` stand-in. Node provides a real CSPRNG, so `src/utils/id.ts`
 * resolves `globalThis.crypto.randomUUID` first and this is only a safety net
 * for the import to succeed.
 */

export function randomUUID(): string {
  return globalThis.crypto.randomUUID();
}

export default { randomUUID };
