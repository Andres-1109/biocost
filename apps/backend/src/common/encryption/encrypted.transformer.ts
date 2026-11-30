import { ValueTransformer } from 'typeorm';
import { decrypt, encrypt, parseEncryptionKey } from './encryption.js';

let cachedKey: Buffer | undefined;

// Column transformers live outside Nest's DI container, so the key is read
// from process.env (populated by ConfigModule) on first use.
function key(): Buffer {
  cachedKey ??= parseEncryptionKey(process.env.ENCRYPTION_KEY);
  return cachedKey;
}

/**
 * Transparently encrypts a nullable text column at rest, e.g.
 * `@Column({ type: 'text', nullable: true, transformer: encryptedTransformer })`.
 * Encrypted columns cannot be searched or uniquely indexed by plaintext.
 */
export const encryptedTransformer: ValueTransformer = {
  to: (value: string | null | undefined) =>
    value === null || value === undefined ? value : encrypt(value, key()),
  from: (value: string | null) =>
    value === null ? value : decrypt(value, key()),
};
