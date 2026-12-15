import crypto from 'crypto';

/**
 * Hashes a board passcode with a random 16-byte salt using scrypt.
 * Format: "<saltHex>:<derivedKeyHex>"
 */
export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Verifies a plaintext passcode against a stored "<saltHex>:<derivedKeyHex>" hash
 * using constant-time comparison.
 */
export function verifyPasscode(passcode: string, storedHash: string | null | undefined): boolean {
  if (!storedHash) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derived = crypto.scryptSync(passcode, salt, keyBuf.length);
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}
