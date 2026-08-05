import * as Crypto from 'expo-crypto';

export function createIdempotencyKey(prefix = 'command') {
  const value = typeof Crypto.randomUUID === 'function'
    ? Crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}:${value}`;
}

export function withIdempotency(key = createIdempotencyKey()) {
  return { 'Idempotency-Key': key };
}
