import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const KEY_LENGTH = 32;
const SALT_LENGTH = 16;
// N=2^15 needs 32 MiB, exactly Node's default ceiling, so maxmem is raised.
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export function hashPin(pin, salt = randomBytes(SALT_LENGTH)) {
  return { salt, hash: scryptSync(pin, salt, KEY_LENGTH, SCRYPT) };
}

export function verifyPin(pin, salt, expected) {
  const { hash } = hashPin(pin, salt);
  return hash.length === expected.length && timingSafeEqual(hash, expected);
}
