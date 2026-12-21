import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { calculateSha256 } from './fingerprint.service.js';

function sha256Of(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

describe('calculateSha256', () => {
  it('calculates the SHA-256 hex digest for a single chunk stream', async () => {
    const content = 'hello duplicate scanner';
    const stream = Readable.from([content]);

    const digest = await calculateSha256(stream);

    expect(digest).toBe(sha256Of(content));
  });

  it('calculates the same SHA-256 digest across multiple chunks', async () => {
    const stream = Readable.from(['hello ', 'multi-', 'chunk ', 'stream']);

    const digest = await calculateSha256(stream);

    expect(digest).toBe(sha256Of('hello multi-chunk stream'));
  });

  it('calculates the SHA-256 digest for an empty stream', async () => {
    const stream = Readable.from([]);

    const digest = await calculateSha256(stream);

    expect(digest).toBe(sha256Of(''));
  });

  it('rejects when the readable stream emits an error', async () => {
    const stream = new Readable({
      read() {
        this.destroy(new Error('stream failure'));
      },
    });

    await expect(calculateSha256(stream)).rejects.toThrow('stream failure');
  });
});