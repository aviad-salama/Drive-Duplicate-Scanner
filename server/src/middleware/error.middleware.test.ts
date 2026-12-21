import type { NextFunction, Request, Response } from 'express';
import {
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { AppError, CloudAuthorizationError } from '../utils/errors.js';
import { errorHandler } from './error.middleware.js';

function createMockResponse() {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };

  return res as unknown as Response & {
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
  };
}

describe('errorHandler middleware', () => {
  const next: NextFunction = vi.fn();

  it('returns 401 CLOUD_REAUTH_REQUIRED for CloudAuthorizationError', () => {
    const err = new CloudAuthorizationError('onedrive', {
      accountId: 'acc-od-1',
      accountEmail: 'user@outlook.com',
    });
    const req = {} as Request;
    const res = createMockResponse();

    errorHandler(err, req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      code: 'CLOUD_REAUTH_REQUIRED',
      error: 'Cloud authorization expired or was revoked.',
      provider: 'onedrive',
      accountId: 'acc-od-1',
      accountEmail: 'user@outlook.com',
    });
  });

  it('uses req.cloud context for generic invalid_grant errors', () => {
    const err = { code: 'invalid_grant' };
    const req = {
      cloud: {
        accountId: 'acc-gd-1',
        provider: { id: 'google-drive' },
        refreshToken: 'token',
      },
    } as unknown as Request;
    const res = createMockResponse();

    errorHandler(err, req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      code: 'CLOUD_REAUTH_REQUIRED',
      error: 'Cloud authorization expired or was revoked.',
      provider: 'google-drive',
      accountId: 'acc-gd-1',
      accountEmail: undefined,
    });
  });

  it('returns the configured status and message for AppError', () => {
    const err = new AppError(404, 'Cloud account not found.', 'NOT_FOUND');
    const req = {} as Request;
    const res = createMockResponse();

    errorHandler(err, req, res, next);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({
      code: 'NOT_FOUND',
      error: 'Cloud account not found.',
    });
  });

  it('returns 500 Internal Server Error for unexpected errors', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const err = new Error('Unexpected database crash');
    const req = {} as Request;
    const res = createMockResponse();

    errorHandler(err, req, res, next);

    expect(consoleSpy).toHaveBeenCalledWith(err);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ error: 'Internal Server Error' });
  });
});