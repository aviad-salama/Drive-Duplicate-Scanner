import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import app from '../app.js';

const hoisted = vi.hoisted(() => ({
  TEST_JWT_SECRET: 'test-jwt-secret-for-integration-tests',
  TEST_TOKEN_ENC_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  mockUserFindUnique: vi.fn(),
  mockUserCreate: vi.fn(),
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
      findUnique: hoisted.mockUserFindUnique,
      create: hoisted.mockUserCreate,
    },
    cloudAccount: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    scan: {
      create: vi.fn(),
      update: vi.fn(),
    },
  },
}));

function createSessionCookie(payload: { id: string; email: string }): string {
  const token = jwt.sign(payload, hoisted.TEST_JWT_SECRET, { expiresIn: '1h' });
  return `session=${token}`;
}

describe('Auth API integration tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('POST /api/auth/register', () => {
    it('returns 400 from Zod when email is invalid', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Test User',
          email: 'not-an-email',
          password: 'password123',
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Invalid email.');
      expect(hoisted.mockUserFindUnique).not.toHaveBeenCalled();
    });

    it('returns 400 from Zod when password is shorter than 8 characters', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Test User',
          email: 'user@example.com',
          password: 'short',
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Password must be at least 8 characters.');
      expect(hoisted.mockUserCreate).not.toHaveBeenCalled();
    });

    it('returns 409 when the email is already registered', async () => {
      hoisted.mockUserFindUnique.mockResolvedValue({
        id: 'user-existing',
        email: 'user@example.com',
        name: 'Existing User',
        passwordHash: 'hash',
      });

      const res = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Test User',
          email: 'user@example.com',
          password: 'password123',
        });

      expect(res.status).toBe(409);
      expect(res.body.error).toBe('Email address is already in use.');
    });

    it('returns 201, sets a session cookie, and returns public user fields', async () => {
      hoisted.mockUserFindUnique.mockResolvedValue(null);
      hoisted.mockUserCreate.mockResolvedValue({
        id: 'user-1',
        name: 'New User',
        email: 'new@example.com',
        passwordHash: 'hashed-password',
      });

      const res = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'New User',
          email: 'NEW@EXAMPLE.COM',
          password: 'password123',
        });

      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        user: {
          id: 'user-1',
          email: 'new@example.com',
          name: 'New User',
        },
      });
      const setCookie = res.headers['set-cookie'];
      expect(Array.isArray(setCookie)).toBe(true);
      expect(String(setCookie)).toContain('session=');
    });
  });

  describe('POST /api/auth/login', () => {
    it('returns 400 from Zod when password is missing', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'user@example.com', password: '' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Password is required.');
    });

    it('returns 401 when credentials are invalid', async () => {
      const passwordHash = await bcrypt.hash('correct-password', 10);
      hoisted.mockUserFindUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        name: 'Test User',
        passwordHash,
      });

      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'user@example.com', password: 'wrong-password' });

      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Invalid credentials.');
    });

    it('returns 200 and sets a session cookie for valid credentials', async () => {
      const passwordHash = await bcrypt.hash('correct-password', 10);
      hoisted.mockUserFindUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        name: 'Test User',
        passwordHash,
      });

      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'user@example.com', password: 'correct-password' });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        user: {
          id: 'user-1',
          email: 'user@example.com',
          name: 'Test User',
        },
      });
      expect(String(res.headers['set-cookie'])).toContain('session=');
    });
  });

  describe('GET /api/auth/me', () => {
    it('returns 401 when no JWT session cookie is provided', async () => {
      const res = await request(app).get('/api/auth/me');

      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Not authenticated.');
    });

    it('returns 401 when the JWT session cookie is invalid', async () => {
      const res = await request(app)
        .get('/api/auth/me')
        .set('Cookie', ['session=invalid-jwt-token']);

      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Invalid or expired session.');
    });

    it('returns 401 when the user in the JWT no longer exists', async () => {
      hoisted.mockUserFindUnique.mockResolvedValue(null);

      const res = await request(app)
        .get('/api/auth/me')
        .set('Cookie', [createSessionCookie({ id: 'deleted-user', email: 'gone@example.com' })]);

      expect(res.status).toBe(401);
      expect(res.body.error).toBe('User no longer exists.');
    });

    it('returns 200 with the authenticated user', async () => {
      hoisted.mockUserFindUnique.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        name: 'Test User',
        passwordHash: 'secret-hash',
      });

      const res = await request(app)
        .get('/api/auth/me')
        .set('Cookie', [createSessionCookie({ id: 'user-1', email: 'user@example.com' })]);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        user: {
          id: 'user-1',
          email: 'user@example.com',
          name: 'Test User',
        },
      });
    });
  });

  describe('POST /api/auth/logout', () => {
    it('clears the session cookie and returns success', async () => {
      const res = await request(app).post('/api/auth/logout');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true });
      expect(String(res.headers['set-cookie'])).toContain('session=;');
    });
  });
});