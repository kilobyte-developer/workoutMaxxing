/**
 * Device-side identifier generation.
 *
 * Every synchronised row is created with a UUID **on the device**, before it
 * ever reaches the network. That identifier is the row's primary key both
 * locally and in Postgres, which makes every push an idempotent upsert: a
 * request that times out and is retried converges on the same row instead of
 * creating a duplicate workout or set.
 */

import * as Crypto from 'expo-crypto';
import type { UUID } from '@/types';

/**
 * `globalThis.crypto.randomUUID` is checked first because it exists in Node
 * (so unit tests get real UUIDs without native modules) and in Hermes with
 * Expo's web-standard polyfills. `expo-crypto` is the native fallback.
 */
export function newId(): UUID {
  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.randomUUID === 'function') {
    return webCrypto.randomUUID();
  }
  if (typeof Crypto.randomUUID === 'function') {
    return Crypto.randomUUID();
  }
  throw new Error(
    'No cryptographic UUID source available. expo-crypto must be linked in the native build.',
  );
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUUID(value: string): boolean {
  return UUID_RE.test(value);
}
