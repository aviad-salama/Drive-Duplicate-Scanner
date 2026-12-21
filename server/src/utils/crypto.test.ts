import { describe, expect, it, vi } from 'vitest';
import { decrypt, encrypt } from './crypto.js';

vi.mock('../config/env.js', () => ({
  env: {
    TOKEN_ENC_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  },
}));

function tamperBase64Byte(segment: string): string {
  const buffer = Buffer.from(segment, 'base64');
  // Tamper with the first byte of the base64-encoded segment
  const firstByte = buffer[0];

  if (firstByte === undefined) {
    throw new Error('Expected non-empty base64 segment');
  }

  // Increment the first byte, wrapping around at 256
  buffer[0] = (firstByte + 1) % 256;
  return buffer.toString('base64');
}

describe('crypto utils (AES-256-GCM)', () => {
  it('encrypts and decrypts a plain token back to its original value', () => {
    const original = '1//0g_sample_refresh_token_12345';

    const encrypted = encrypt(original);
    const decrypted = decrypt(encrypted);

    expect(encrypted).not.toBe(original);
    expect(encrypted.split('.')).toHaveLength(3);
    expect(decrypted).toBe(original);
  });

  it('produces different ciphertexts for the same plaintext due to random IV', () => {
    const original = 'same-secret-value';

    const first = encrypt(original);
    const second = encrypt(original);

    expect(first).not.toBe(second);
    expect(decrypt(first)).toBe(original);
    expect(decrypt(second)).toBe(original);
  });

  it('supports empty strings and unicode characters', () => {
    expect(decrypt(encrypt(''))).toBe('');
    expect(decrypt(encrypt('טוקן-בדיקה-🔐'))).toBe('טוקן-בדיקה-🔐');
  });

  it('throws when the ciphertext is tampered with', () => {
    const [iv, tag, data] = encrypt('sensitive-token').split('.');

    if (!iv || !tag || !data) {
      throw new Error('Invalid encrypted payload format');
    }

    const tamperedPayload = [iv, tag, tamperBase64Byte(data)].join('.');

    expect(() => decrypt(tamperedPayload)).toThrow();
  });

  it('throws when the authentication tag is tampered with', () => {
    const [iv, tag, data] = encrypt('sensitive-token').split('.');

    if (!iv || !tag || !data) {
      throw new Error('Invalid encrypted payload format');
    }

    const tamperedPayload = [iv, tamperBase64Byte(tag), data].join('.');

    expect(() => decrypt(tamperedPayload)).toThrow();
  });

  it('throws when the payload format is invalid', () => {
    expect(() => decrypt('not-a-valid-payload')).toThrow();
  });
});