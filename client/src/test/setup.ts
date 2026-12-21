import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import {
  afterAll,
  afterEach,
  beforeAll,
} from 'vitest';
import { server } from './mswServer';

beforeAll(() => {
  server.listen();
});

afterEach(() => {
  server.resetHandlers();
  cleanup();
});

afterAll(() => {
  server.close();
});