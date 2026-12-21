import { describe, expect, it, vi } from 'vitest';
import type { CloudFile } from '../providers/types.js';
import { findDuplicateGroups } from './duplicate.service.js';

type TestCloudFile = Pick<CloudFile, 'id' | 'name' | 'mimeType' | 'size' | 'nativeHashes' | 'webViewLink' | 'thumbnailLink' | 'path' | 'accountId'
>;

function createMockFile(overrides: Partial<TestCloudFile> = {}): CloudFile {
  return {
    id: 'file-1',
    name: 'photo.jpg',
    mimeType: 'image/jpeg',
    size: '1024',
    nativeHashes: {},
    webViewLink: null,
    thumbnailLink: null,
    path: '/Photos/photo.jpg',
    accountId: 'acc-google-1',
    ...overrides,
  };
}

describe('findDuplicateGroups', () => {
  it('returns an empty array when given no files', async () => {
    const calculateSha256 = vi.fn<() => Promise<string>>();

    const groups = await findDuplicateGroups([], calculateSha256);

    expect(groups).toEqual([]);
    expect(calculateSha256).not.toHaveBeenCalled();
  });

  it('groups files with matching MD5 hashes without calling SHA-256', async () => {
    const fileA = createMockFile({ id: '1', nativeHashes: { md5: 'same-md5' } });
    const fileB = createMockFile({ id: '2', nativeHashes: { md5: 'same-md5' } });
    const unique = createMockFile({ id: '3', nativeHashes: { md5: 'unique-md5' } });
    const calculateSha256 = vi.fn<() => Promise<string>>();

    const groups = await findDuplicateGroups([fileA, fileB, unique], calculateSha256);

    expect(groups).toHaveLength(1);
    expect(groups[0]?.type).toBe('exact');
    expect(groups[0]?.files).toEqual([fileA, fileB]);
    expect(calculateSha256).not.toHaveBeenCalled();
  });

  it('treats identical file IDs from different accounts as distinct files', async () => {
    const fileA = createMockFile({
      id: 'shared-id',
      accountId: 'acc-1',
      nativeHashes: { md5: 'same-md5' },
    });
    const fileB = createMockFile({
      id: 'shared-id',
      accountId: 'acc-2',
      nativeHashes: { md5: 'same-md5' },
    });
    const calculateSha256 = vi.fn<() => Promise<string>>();

    const groups = await findDuplicateGroups([fileA, fileB], calculateSha256);

    expect(groups).toHaveLength(1);
    expect(groups[0]?.files).toEqual([fileA, fileB]);
    expect(calculateSha256).not.toHaveBeenCalled();
  });

  it('skips SHA-256 when all files in a same-size bucket share a common algorithm with different hashes', async () => {
    const fileA = createMockFile({
      id: '1',
      size: '5000',
      nativeHashes: { md5: 'hash-a' },
    });
    const fileB = createMockFile({
      id: '2',
      size: '5000',
      nativeHashes: { md5: 'hash-b' },
    });
    const calculateSha256 = vi.fn<() => Promise<string>>();

    const groups = await findDuplicateGroups([fileA, fileB], calculateSha256);

    expect(groups).toEqual([]);
    expect(calculateSha256).not.toHaveBeenCalled();
  });

  it('ignores files with null size when building SHA-256 size buckets', async () => {
    const fileA = createMockFile({ id: '1', size: null, nativeHashes: { md5: 'a' } });
    const fileB = createMockFile({ id: '2', size: null, nativeHashes: { sha1: 'b' } });
    const calculateSha256 = vi.fn<() => Promise<string>>();

    const groups = await findDuplicateGroups([fileA, fileB], calculateSha256);

    expect(groups).toEqual([]);
    expect(calculateSha256).not.toHaveBeenCalled();
  });

  it('ignores empty native hash strings', async () => {
    const fileA = createMockFile({ id: '1', size: '100', nativeHashes: { md5: '' } });
    const fileB = createMockFile({ id: '2', size: '200', nativeHashes: { md5: '' } });
    const calculateSha256 = vi.fn<() => Promise<string>>();

    const groups = await findDuplicateGroups([fileA, fileB], calculateSha256);

    expect(groups).toEqual([]);
    expect(calculateSha256).not.toHaveBeenCalled();
  });

  it('groups cross-cloud duplicates with the same size using streamed SHA-256', async () => {
    const googleFile = createMockFile({
      id: 'gd-1',
      accountId: 'acc-google',
      size: '4096',
      nativeHashes: { md5: 'gd-md5' },
    });
    const oneDriveFile = createMockFile({
      id: 'od-1',
      accountId: 'acc-onedrive',
      size: '4096',
      nativeHashes: { sha1: 'od-sha1', quickxor: 'od-qx' },
    });
    const calculateSha256 = vi.fn().mockResolvedValue('matching-sha256');

    const groups = await findDuplicateGroups([googleFile, oneDriveFile], calculateSha256);

    expect(groups).toHaveLength(1);
    expect(groups[0]?.files).toEqual([googleFile, oneDriveFile]);
    expect(calculateSha256).toHaveBeenCalledTimes(2);
  });

  it('does not group cross-cloud files with the same size when SHA-256 differs', async () => {
    const googleFile = createMockFile({
      id: 'gd-1',
      accountId: 'acc-google',
      size: '4096',
      nativeHashes: { md5: 'gd-md5' },
    });
    const oneDriveFile = createMockFile({
      id: 'od-1',
      accountId: 'acc-onedrive',
      size: '4096',
      nativeHashes: { sha1: 'od-sha1' },
    });
    const calculateSha256 = vi.fn()
      .mockResolvedValueOnce('sha-1')
      .mockResolvedValueOnce('sha-2');

    const groups = await findDuplicateGroups([googleFile, oneDriveFile], calculateSha256);

    expect(groups).toEqual([]);
    expect(calculateSha256).toHaveBeenCalledTimes(2);
  });

  it('calculates SHA-256 only once per already-linked group representative', async () => {
    const gdFile1 = createMockFile({
      id: 'gd-1',
      accountId: 'acc-google',
      size: '8192',
      nativeHashes: { md5: 'shared-md5' },
    });
    const gdFile2 = createMockFile({
      id: 'gd-2',
      accountId: 'acc-google',
      size: '8192',
      nativeHashes: { md5: 'shared-md5' },
    });
    const odFile = createMockFile({
      id: 'od-1',
      accountId: 'acc-onedrive',
      size: '8192',
      nativeHashes: { sha1: 'od-sha1' },
    });
    const calculateSha256 = vi.fn().mockResolvedValue('cross-cloud-sha');

    const groups = await findDuplicateGroups([gdFile1, gdFile2, odFile], calculateSha256);

    expect(groups).toHaveLength(1);
    expect(groups[0]?.files).toEqual([gdFile1, gdFile2, odFile]);
    expect(calculateSha256).toHaveBeenCalledTimes(2);
  });

  it('sorts files within each duplicate group by size descending', async () => {
    const smaller = createMockFile({
      id: '1',
      size: '100',
      nativeHashes: { md5: 'same-md5' },
    });
    const larger = createMockFile({
      id: '2',
      size: '500',
      nativeHashes: { md5: 'same-md5' },
    });
    const calculateSha256 = vi.fn<() => Promise<string>>();

    const groups = await findDuplicateGroups([smaller, larger], calculateSha256);

    expect(groups).toHaveLength(1);
    expect(groups[0]?.files).toEqual([larger, smaller]);
  });
});