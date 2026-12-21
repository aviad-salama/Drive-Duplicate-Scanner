import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CloudAccount, CloudFile, DuplicateGroup } from '../types/cloud';
import { usePriorityManager } from './usePriorityManager';

const accounts: CloudAccount[] = [
  {
    id: 'acc-google',
    provider: 'google-drive',
    accountEmail: 'user@gmail.com',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'acc-onedrive',
    provider: 'onedrive',
    accountEmail: 'user@outlook.com',
    createdAt: '2026-01-02T00:00:00.000Z',
  },
];

function createFile(overrides: Partial<CloudFile> = {}): CloudFile {
  return {
    id: 'file-1',
    name: 'video.mp4',
    mimeType: 'video/mp4',
    size: '1000',
    nativeHashes: {},
    webViewLink: null,
    thumbnailLink: null,
    path: '/Videos/video.mp4',
    ...overrides,
  };
}

describe('usePriorityManager', () => {
  it('initializes priority order from accounts and calculates keep files and savings', () => {
    const googleFile = createFile({ id: 'g1', accountId: 'acc-google', size: '2048' });
    const oneDriveFile = createFile({ id: 'o1', accountId: 'acc-onedrive', size: '2048' });
    const groups: DuplicateGroup[] = [{ type: 'exact', files: [oneDriveFile, googleFile] }];

    const { result } = renderHook(() => usePriorityManager(accounts, groups));

    expect(result.current.priorityOrder).toEqual(['acc-google', 'acc-onedrive']);
    expect(result.current.keepFiles.get(groups[0])).toBe(googleFile);
    expect(result.current.getFilesToDelete()).toEqual([oneDriveFile]);
    expect(result.current.savings).toEqual({
      'acc-google': 0,
      'acc-onedrive': 2048,
    });
  });

  it('reorders accounts with movePriority and recalculates savings', () => {
    const googleFile = createFile({ id: 'g1', accountId: 'acc-google', size: '4096' });
    const oneDriveFile = createFile({ id: 'o1', accountId: 'acc-onedrive', size: '4096' });
    const groups: DuplicateGroup[] = [{ type: 'exact', files: [googleFile, oneDriveFile] }];

    const { result } = renderHook(() => usePriorityManager(accounts, groups));

    act(() => {
      result.current.movePriority(1, 'up');
    });

    expect(result.current.priorityOrder).toEqual(['acc-onedrive', 'acc-google']);
    expect(result.current.keepFiles.get(groups[0])).toBe(oneDriveFile);
    expect(result.current.getFilesToDelete()).toEqual([googleFile]);
    expect(result.current.savings).toEqual({
      'acc-google': 4096,
      'acc-onedrive': 0,
    });

    act(() => {
      result.current.movePriority(0, 'down');
    });

    expect(result.current.priorityOrder).toEqual(['acc-google', 'acc-onedrive']);
    expect(result.current.keepFiles.get(groups[0])).toBe(googleFile);
  });

  it('does not move items out of bounds', () => {
    const { result } = renderHook(() => usePriorityManager(accounts, []));

    act(() => {
      result.current.movePriority(0, 'up');
    });
    expect(result.current.priorityOrder).toEqual(['acc-google', 'acc-onedrive']);

    act(() => {
      result.current.movePriority(1, 'down');
    });
    expect(result.current.priorityOrder).toEqual(['acc-google', 'acc-onedrive']);
  });
});