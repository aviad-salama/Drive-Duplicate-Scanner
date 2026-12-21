import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { withRetry } from './retry.js';

describe('withRetry', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns immediately when the function succeeds on the first attempt', async () => {
    const fn = vi.fn().mockResolvedValue('ok');

    const result = await withRetry(fn);

    expect(result).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('retries on 429 rate limit error and succeeds on a later attempt', async () => {
    const fn = vi.fn()
      .mockRejectedValueOnce({ code: 429 })
      .mockResolvedValueOnce('recovered');

    const promise = withRetry(fn);

    await vi.advanceTimersByTimeAsync(2000);
    const result = await promise;

    expect(result).toBe('recovered');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('retries on 5xx errors with exponential backoff delays', async () => {
    const fn = vi.fn()
      .mockRejectedValueOnce({ code: 500 })
      .mockRejectedValueOnce({ code: 503 })
      .mockResolvedValueOnce('done');

    const promise = withRetry(fn);

    await vi.advanceTimersByTimeAsync(1999);
    expect(fn).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(fn).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(4000);
    const result = await promise;

    expect(result).toBe('done');
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('throws the last error after exhausting maxRetries', async () => {
    const error = { code: 502 };
    const fn = vi.fn().mockRejectedValue(error);

    const promise = withRetry(fn, 2);
    const expectation = expect(promise).rejects.toBe(error);

    await vi.runAllTimersAsync();
    await expectation;

    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('does not retry on non-retryable 4xx errors', async () => {
    const error = { code: 404 };
    const fn = vi.fn().mockRejectedValue(error);

    await expect(withRetry(fn)).rejects.toBe(error);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('does not retry when error code is missing or not a number', async () => {
    const stringCodeError = { code: 'ECONNRESET' };
    const fnString = vi.fn().mockRejectedValue(stringCodeError);
    await expect(withRetry(fnString)).rejects.toBe(stringCodeError);
    expect(fnString).toHaveBeenCalledTimes(1);

    const plainError = new Error('Unexpected failure');
    const fnPlain = vi.fn().mockRejectedValue(plainError);
    await expect(withRetry(fnPlain)).rejects.toBe(plainError);
    expect(fnPlain).toHaveBeenCalledTimes(1);
  });
});