import jwt from 'jsonwebtoken';
import request from 'supertest';
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { CloudFile } from '../providers/types.js';
import app from '../app.js';
import { encrypt } from '../utils/crypto.js';

const hoisted = vi.hoisted(() => ({
  TEST_JWT_SECRET: 'test-jwt-secret-for-cloud-integration-tests',
  TEST_TOKEN_ENC_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  mockCloudAccountFindMany: vi.fn(),
  mockCloudAccountFindFirst: vi.fn(),
  mockCloudAccountDeleteMany: vi.fn(),
  mockScanCreate: vi.fn(),
  mockScanUpdate: vi.fn(),
  mockProviderListFiles: vi.fn(),
  mockProviderDeleteFile: vi.fn(),
  mockProviderStreamFile: vi.fn(),
}));

vi.mock('../config/env.js', () => ({
  env: {
    PORT: 3000,
    NODE_ENV: 'test',
    CLIENT_URL: 'http://localhost:5173',
    DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
    JWT_SECRET: hoisted.TEST_JWT_SECRET,
    TOKEN_ENC_KEY: hoisted.TEST_TOKEN_ENC_KEY,
    GOOGLE_CLIENT_ID: 'test-google-client-id',
    GOOGLE_CLIENT_SECRET: 'test-google-client-secret',
    GOOGLE_REDIRECT_URI: 'http://localhost:3000/api/cloud/google-drive/callback',
    ONEDRIVE_CLIENT_ID: 'test-onedrive-client-id',
    ONEDRIVE_CLIENT_SECRET: 'test-onedrive-client-secret',
    ONEDRIVE_REDIRECT_URI: 'http://localhost:3000/api/cloud/onedrive/callback',
  },
  isProd: false,
}));

vi.mock('../config/prisma.js', () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    cloudAccount: {
      findMany: hoisted.mockCloudAccountFindMany,
      findFirst: hoisted.mockCloudAccountFindFirst,
      upsert: vi.fn(),
      deleteMany: hoisted.mockCloudAccountDeleteMany,
    },
    scan: {
      create: hoisted.mockScanCreate,
      update: hoisted.mockScanUpdate,
    },
  },
}));

vi.mock('../providers/registry.js', () => ({
  getProvider: vi.fn((id: string) => ({
    id,
    getAuthUrl: vi.fn(),
    exchangeCode: vi.fn(),
    listFiles: hoisted.mockProviderListFiles,
    deleteFile: hoisted.mockProviderDeleteFile,
    streamFile: hoisted.mockProviderStreamFile,
    getThumbnail: vi.fn(),
  })),
}));

function createSessionCookie(payload: { id: string; email: string }): string {
  const token = jwt.sign(payload, hoisted.TEST_JWT_SECRET, { expiresIn: '1h' });
  return `session=${token}`;
}

function parseSseEvents(body: string): Array<Record<string, unknown>> {
  return body
    .split('\n\n')
    .map((block) => block.trim())
    .filter((block) => block.startsWith('data: '))
    .map((block) => JSON.parse(block.slice(6)) as Record<string, unknown>);
}

async function* yieldPages(pages: CloudFile[][]): AsyncGenerator<CloudFile[]> {
  for (const page of pages) {
    yield page;
  }
}

describe('Cloud, Scan and Delete API integration tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET /api/cloud/accounts & DELETE /api/cloud/accounts/:id', () => {
    it('returns 401 when requesting accounts without a JWT cookie', async () => {
      const res = await request(app).get('/api/cloud/accounts');

      expect(res.status).toBe(401);
      expect(hoisted.mockCloudAccountFindMany).not.toHaveBeenCalled();
    });

    it('scopes listed accounts to the authenticated user', async () => {
      const accounts = [
        {
          id: 'acc-1',
          provider: 'google-drive',
          accountEmail: 'owner@example.com',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ];
      hoisted.mockCloudAccountFindMany.mockResolvedValue(accounts);

      const res = await request(app)
        .get('/api/cloud/accounts')
        .set('Cookie', [createSessionCookie({ id: 'user-owner', email: 'owner@example.com' })]);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ accounts });
      expect(hoisted.mockCloudAccountFindMany).toHaveBeenCalledWith({
        where: { userId: 'user-owner' },
        select: { id: true, provider: true, accountEmail: true, createdAt: true },
        orderBy: { createdAt: 'asc' },
      });
    });

    it('scopes account deletion to the authenticated user', async () => {
      hoisted.mockCloudAccountDeleteMany.mockResolvedValue({ count: 1 });

      const res = await request(app)
        .delete('/api/cloud/accounts/acc-1')
        .set('Cookie', [createSessionCookie({ id: 'user-owner', email: 'owner@example.com' })]);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true });
      expect(hoisted.mockCloudAccountDeleteMany).toHaveBeenCalledWith({
        where: { id: 'acc-1', userId: 'user-owner' },
      });
    });
  });

  describe('DELETE /api/accounts/:accountId/files/:fileId', () => {
    it('returns 401 without a JWT session cookie', async () => {
      const res = await request(app).delete('/api/accounts/acc-1/files/file-1');

      expect(res.status).toBe(401);
      expect(hoisted.mockProviderDeleteFile).not.toHaveBeenCalled();
    });

    it('enforces multi-tenant isolation by returning 404 when the account belongs to another user', async () => {
      hoisted.mockCloudAccountFindFirst.mockResolvedValue(null);

      const res = await request(app)
        .delete('/api/accounts/acc-of-user-a/files/file-1')
        .set('Cookie', [createSessionCookie({ id: 'user-b', email: 'userb@example.com' })]);

      expect(res.status).toBe(404);
      expect(res.body.error).toBe('Cloud account not found.');
      expect(hoisted.mockCloudAccountFindFirst).toHaveBeenCalledWith({
        where: { id: 'acc-of-user-a', userId: 'user-b' },
      });
      expect(hoisted.mockProviderDeleteFile).not.toHaveBeenCalled();
    });

    it('deletes the file using the decrypted refresh token for the owning user', async () => {
      const encryptedToken = encrypt('plain-refresh-token');
      hoisted.mockCloudAccountFindFirst.mockResolvedValue({
        id: 'acc-1',
        userId: 'user-a',
        provider: 'google-drive',
        accountEmail: 'usera@example.com',
        refreshTokenEnc: encryptedToken,
      });
      hoisted.mockProviderDeleteFile.mockResolvedValue(undefined);

      const res = await request(app)
        .delete('/api/accounts/acc-1/files/file-42')
        .set('Cookie', [createSessionCookie({ id: 'user-a', email: 'usera@example.com' })]);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true });
      expect(hoisted.mockProviderDeleteFile).toHaveBeenCalledWith('plain-refresh-token', 'file-42');
    });
  });

  describe('GET /api/accounts/:accountId/scan', () => {
    it('returns 404 when another user tries to scan an account they do not own', async () => {
      hoisted.mockCloudAccountFindFirst.mockResolvedValue(null);

      const res = await request(app)
        .get('/api/accounts/acc-of-user-a/scan')
        .set('Cookie', [createSessionCookie({ id: 'user-b', email: 'userb@example.com' })]);

      expect(res.status).toBe(404);
      expect(res.body.error).toBe('Cloud account not found.');
      expect(hoisted.mockScanCreate).not.toHaveBeenCalled();
      expect(hoisted.mockProviderListFiles).not.toHaveBeenCalled();
    });

    it('streams scan progress and completes with grouped duplicates', async () => {
      const account = {
        id: 'acc-1',
        userId: 'user-a',
        provider: 'google-drive',
        accountEmail: 'usera@example.com',
        refreshTokenEnc: encrypt('scan-refresh-token'),
      };
      const files: CloudFile[] = [
        {
          id: 'file-1',
          name: 'vacation-1.jpg',
          mimeType: 'image/jpeg',
          size: '2048',
          nativeHashes: { md5: 'dup-md5' },
          webViewLink: null,
          thumbnailLink: null,
          path: '/Photos/vacation-1.jpg',
        },
        {
          id: 'file-2',
          name: 'vacation-2.jpg',
          mimeType: 'image/jpeg',
          size: '2048',
          nativeHashes: { md5: 'dup-md5' },
          webViewLink: null,
          thumbnailLink: null,
          path: '/Backup/vacation-2.jpg',
        },
        {
          id: 'file-3',
          name: 'package.json',
          mimeType: 'application/json',
          size: '512',
          nativeHashes: { md5: 'ignored-md5' },
          webViewLink: null,
          thumbnailLink: null,
          path: '/Project/package.json',
        },
      ];

      hoisted.mockCloudAccountFindFirst.mockResolvedValue(account);
      hoisted.mockScanCreate.mockResolvedValue({ id: 'scan-1' });
      hoisted.mockScanUpdate.mockResolvedValue({ id: 'scan-1' });
      hoisted.mockProviderListFiles.mockReturnValue(yieldPages([files]));

      const res = await request(app)
        .get('/api/accounts/acc-1/scan')
        .set('Cookie', [createSessionCookie({ id: 'user-a', email: 'usera@example.com' })]);

      expect(res.status).toBe(200);
      expect(String(res.headers['content-type'])).toContain('text/event-stream');

      const events = parseSseEvents(res.text);
      const completeEvent = events.find((event) => event.type === 'complete');

      expect(completeEvent).toBeDefined();
      expect(completeEvent?.totalScanned).toBe(2);
      expect(completeEvent?.cancelled).toBe(false);
      expect(completeEvent?.duplicateGroups).toHaveLength(1);
      expect(hoisted.mockScanCreate).toHaveBeenCalledWith({
        data: { userId: 'user-a', cloudAccountId: 'acc-1' },
      });
      expect(hoisted.mockScanUpdate).toHaveBeenCalledWith({
        where: { id: 'scan-1' },
        data: expect.objectContaining({
          status: 'COMPLETED',
          totalScanned: 2,
          duplicateGroups: 1,
        }),
      });
    });
  });

  describe('GET /api/cloud/scan-all', () => {
    it('sends an error SSE event when the user has no connected accounts', async () => {
      hoisted.mockCloudAccountFindMany.mockResolvedValue([]);

      const res = await request(app)
        .get('/api/cloud/scan-all')
        .set('Cookie', [createSessionCookie({ id: 'user-empty', email: 'empty@example.com' })]);

      expect(res.status).toBe(200);
      const events = parseSseEvents(res.text);
      expect(events.some((event) => event.type === 'started')).toBe(true);
      expect(events.some((event) => event.type === 'error' && event.message === 'No connected accounts found')).toBe(true);
    });
  });
});