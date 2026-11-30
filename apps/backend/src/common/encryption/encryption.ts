import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH = 32;
const IV_LENGTH = 12; // 96-bit IV, the recommended size for GCM
const AUTH_TAG_LENGTH = 16;
const VERSION = 'v1';

/**
 * Parses ENCRYPTION_KEY into a 32-byte key. Accepts 64 hex characters or a
 * base64 string that decodes to exactly 32 bytes. Anything else throws, so a
 * weak or placeholder key can never silently reach production.
 */
export function parseEncryptionKey(raw: string | undefined): Buffer {
  if (!raw) throw new Error('ENCRYPTION_KEY is not set');
  const value = raw.trim();

  if (/^[0-9a-fA-F]{64}$/.test(value)) return Buffer.from(value, 'hex');

  if (/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    const decoded = Buffer.from(value, 'base64');
    if (decoded.length === KEY_LENGTH) return decoded;
  }

  throw new Error(
    'ENCRYPTION_KEY must be 32 bytes, encoded as 64 hex chars or base64',
  );
}

/**
 * Encrypts with AES-256-GCM. Output: `v1.<iv>.<authTag>.<ciphertext>` (each
 * part base64), so the IV and tag are stored alongside the ciphertext.
 */
export function encrypt(plaintext: string, key: Buffer): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return [
    VERSION,
    iv.toString('base64'),
    authTag.toString('base64'),
    ciphertext.toString('base64'),
  ].join('.');
}

/** Decrypts a value produced by `encrypt`. Throws if it was tampered with. */
export function decrypt(payload: string, key: Buffer): string {
  const parts = payload.split('.');
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error('Malformed encrypted payload');
  }

  const iv = Buffer.from(parts[1], 'base64');
  const authTag = Buffer.from(parts[2], 'base64');
  const ciphertext = Buffer.from(parts[3], 'base64');
  if (iv.length !== IV_LENGTH || authTag.length !== AUTH_TAG_LENGTH) {
    throw new Error('Malformed encrypted payload');
  }

  const decipher = createDecipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  decipher.setAuthTag(authTag);
  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString('utf8');
}
