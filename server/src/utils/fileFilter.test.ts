import { describe, expect, it } from 'vitest';
import type { CloudFile } from '../providers/types.js';
import { isSafeFile } from './fileFilter.js';

type CoreCloudFile = Pick<
CloudFile,
'id' | 'name' | 'mimeType' | 'size' | 'nativeHashes' | 'webViewLink' | 'thumbnailLink' | 'path'
>;

function createMockFile(overrides: Partial<CoreCloudFile> = {}): CloudFile {
  return {
    id: 'file-1',
    name: 'vacation.jpg',
    mimeType: 'image/jpeg',
    size: '2048',
    nativeHashes: { md5: 'abc123' },
    webViewLink: null,
    thumbnailLink: null,
    path: '/Photos/2026/vacation.jpg',
    ...overrides,
  };
}

describe('isSafeFile', () => {
  it('allows a standard user file in a safe path', () => {
    const file = createMockFile();

    expect(isSafeFile(file)).toBe(true);
  });

  it('allows a file when size is null', () => {
    const file = createMockFile({ size: null });

    expect(isSafeFile(file)).toBe(true);
  });

  it('allows a file without an extension', () => {
    const file = createMockFile({ name: 'README', path: '/Docs/README' });

    expect(isSafeFile(file)).toBe(true);
  });

  it('allows a file when path is null', () => {
    const file = createMockFile({ path: null });

    expect(isSafeFile(file)).toBe(true);
  });

  it('allows a file with multiple dots when the final extension is safe', () => {
    const file = createMockFile({ name: 'archive.exe.pdf', path: '/Docs/archive.exe.pdf' });

    expect(isSafeFile(file)).toBe(true);
  });

  it('rejects zero-byte files', () => {
    const file = createMockFile({ size: '0' });

    expect(isSafeFile(file)).toBe(false);
  });

  it('rejects dangerous exact filenames regardless of casing', () => {
    expect(isSafeFile(createMockFile({ name: 'package.json' }))).toBe(false);
    expect(isSafeFile(createMockFile({ name: '.DS_Store' }))).toBe(false);
    expect(isSafeFile(createMockFile({ name: 'THUMBS.DB' }))).toBe(false);
  });

  it('rejects dangerous extensions regardless of casing', () => {
    expect(isSafeFile(createMockFile({ name: 'installer.exe' }))).toBe(false);
    expect(isSafeFile(createMockFile({ name: 'SECRET.PEM' }))).toBe(false);
    expect(isSafeFile(createMockFile({ name: 'report.pdf.dll' }))).toBe(false);
  });

  it('rejects files inside dangerous Unix path segments', () => {
    const file = createMockFile({
      name: 'logo.png',
      path: '/workspace/project/node_modules/pkg/logo.png',
    });

    expect(isSafeFile(file)).toBe(false);
  });

  it('rejects files inside dangerous Windows path segments regardless of casing', () => {
    const file = createMockFile({
      name: 'photo.jpg',
      path: 'C:\\Projects\\App\\.GIT\\objects\\photo.jpg',
    });

    expect(isSafeFile(file)).toBe(false);
  });
});