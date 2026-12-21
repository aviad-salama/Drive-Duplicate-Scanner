import { describe, expect, it } from 'vitest';
import {
  AppError,
  CloudAuthorizationError,
  isCloudAuthorizationFailure,
} from './errors.js';

describe('AppError and CloudAuthorizationError', () => {
  it('constructs AppError with status, message, name, and optional code', () => {
    const error = new AppError(400, 'Bad request', 'INVALID_INPUT');

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('AppError');
    expect(error.status).toBe(400);
    expect(error.message).toBe('Bad request');
    expect(error.code).toBe('INVALID_INPUT');
  });

  it('constructs CloudAuthorizationError with 401 status and context', () => {
    const error = new CloudAuthorizationError('google-drive', {
      accountId: 'acc-1',
      accountEmail: 'user@example.com',
    });

    expect(error).toBeInstanceOf(AppError);
    expect(error.name).toBe('CloudAuthorizationError');
    expect(error.status).toBe(401);
    expect(error.code).toBe('CLOUD_REAUTH_REQUIRED');
    expect(error.provider).toBe('google-drive');
    expect(error.accountId).toBe('acc-1');
    expect(error.accountEmail).toBe('user@example.com');
  });
});

describe('isCloudAuthorizationFailure', () => {
  it('returns true for CloudAuthorizationError instances', () => {
    expect(isCloudAuthorizationFailure(new CloudAuthorizationError('onedrive'))).toBe(true);
  });

  it('returns false for null, undefined, and primitive values', () => {
    expect(isCloudAuthorizationFailure(null)).toBe(false);
    expect(isCloudAuthorizationFailure(undefined)).toBe(false);
    expect(isCloudAuthorizationFailure('invalid_grant')).toBe(false);
    expect(isCloudAuthorizationFailure(401)).toBe(false);
  });

  it('returns true for invalid_grant error codes and response payloads', () => {
    expect(isCloudAuthorizationFailure({ code: 'invalid_grant' })).toBe(true);
    expect(isCloudAuthorizationFailure({ response: { data: { error: 'invalid_grant' } } })).toBe(true);
    expect(
      isCloudAuthorizationFailure({
        response: { data: { error_description: 'Token failed: INVALID_GRANT occurred' } },
      }),
    ).toBe(true);
  });

  it('returns true for 401 status fields and invalid_grant messages', () => {
    expect(isCloudAuthorizationFailure({ status: 401 })).toBe(true);
    expect(isCloudAuthorizationFailure({ statusCode: 401 })).toBe(true);
    expect(isCloudAuthorizationFailure({ response: { status: 401 } })).toBe(true);
    expect(isCloudAuthorizationFailure(new Error('OAuth invalid_grant error'))).toBe(true);
  });

  it('returns false for unrelated errors', () => {
    expect(isCloudAuthorizationFailure({ status: 500, message: 'Server error' })).toBe(false);
    expect(isCloudAuthorizationFailure({ response: { data: 'plain text' } })).toBe(false);
    expect(isCloudAuthorizationFailure(new Error('Network timeout'))).toBe(false);
  });
});