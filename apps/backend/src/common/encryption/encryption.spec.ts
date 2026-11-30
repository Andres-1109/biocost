import { randomBytes } from 'node:crypto';
import { decrypt, encrypt, parseEncryptionKey } from './encryption.js';

describe('AES-256-GCM encryption', () => {
  const key = randomBytes(32);

  it('round-trips a value', () => {
    const nit = '900123456-7';
    expect(decrypt(encrypt(nit, key), key)).toBe(nit);
  });

  it('round-trips unicode and empty strings', () => {
    expect(decrypt(encrypt('La Bendición ñ', key), key)).toBe('La Bendición ñ');
    expect(decrypt(encrypt('', key), key)).toBe('');
  });

  it('uses a fresh IV, so equal plaintexts produce different ciphertexts', () => {
    expect(encrypt('same', key)).not.toBe(encrypt('same', key));
  });

  it('never contains the plaintext', () => {
    expect(encrypt('900123456-7', key)).not.toContain('900123456');
  });

  it('rejects a tampered ciphertext', () => {
    const [v, iv, tag, ct] = encrypt('900123456-7', key).split('.');
    const bytes = Buffer.from(ct, 'base64');
    bytes[0] ^= 0xff;
    const tampered = [v, iv, tag, bytes.toString('base64')].join('.');
    expect(() => decrypt(tampered, key)).toThrow();
  });

  it('rejects decryption with a different key', () => {
    const payload = encrypt('secret', key);
    expect(() => decrypt(payload, randomBytes(32))).toThrow();
  });

  it('rejects malformed payloads', () => {
    expect(() => decrypt('not-encrypted', key)).toThrow(/Malformed/);
    expect(() => decrypt('v2.a.b.c', key)).toThrow(/Malformed/);
  });

  describe('parseEncryptionKey', () => {
    it('accepts 64 hex chars and 32-byte base64', () => {
      const raw = randomBytes(32);
      expect(parseEncryptionKey(raw.toString('hex')).equals(raw)).toBe(true);
      expect(parseEncryptionKey(raw.toString('base64')).equals(raw)).toBe(true);
    });

    it('rejects missing, short, and placeholder keys', () => {
      expect(() => parseEncryptionKey(undefined)).toThrow();
      expect(() => parseEncryptionKey('change-this-32-byte-key')).toThrow();
      expect(() =>
        parseEncryptionKey(randomBytes(16).toString('base64')),
      ).toThrow();
    });
  });
});
