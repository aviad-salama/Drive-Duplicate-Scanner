import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../test/mswServer';
import type { CloudFile, DuplicateGroup } from '../types/cloud';
import { useDuplicateGroups } from './useDuplicateGroups';

function createFile(overrides: Partial<CloudFile> = {}): CloudFile {
  return {
    id: 'file-1',
    name: 'photo.jpg',
    mimeType: 'image/jpeg',
    size: '2048',
    nativeHashes: { md5: 'same-md5' },
    webViewLink: null,
    thumbnailLink: null,
    path: '/Photos/photo.jpg',
    accountId: 'acc-1',
    accountEmail: 'user@gmail.com',
    provider: 'google-drive',
    ...overrides,
  };
}

function createInitialGroups(): DuplicateGroup[] {
  return [
    {
      type: 'exact',
      files: [
        createFile({ id: 'file-1', name: 'photo-1.jpg' }),
        createFile({ id: 'file-2', name: 'photo-2.jpg' }),
      ],
    },
  ];
}

describe('useDuplicateGroups', () => {
  it('replaces groups, computes duplicate count, and resets state', () => {
    const { result } = renderHook(() => useDuplicateGroups());
    const initialGroups = createInitialGroups();

    act(() => {
      result.current.replaceGroups(initialGroups);
    });

    expect(result.current.groups).toEqual(initialGroups);
    expect(result.current.duplicateFilesCount).toBe(1);

    act(() => {
      result.current.resetGroups();
    });

    expect(result.current.groups).toEqual([]);
    expect(result.current.duplicateFilesCount).toBe(0);
    expect(result.current.cloudAuthIssue).toBeNull();
  });

  it('optimistically removes a deleted file and keeps the update when API succeeds', async () => {
    let resolveDelete: (() => void) | undefined;

    server.use(
      http.delete('*/api/accounts/:accountId/files/:fileId', async () => {
        await new Promise<void>((resolve) => {
          resolveDelete = resolve;
        });

        return HttpResponse.json({ success: true });
      }),
    );

    const { result } = renderHook(() => useDuplicateGroups());
    const initialGroups = createInitialGroups();
    const targetFile = initialGroups[0].files[1];

    act(() => {
      result.current.replaceGroups(initialGroups);
    });

    let deletePromise: Promise<boolean> | undefined;
    act(() => {
      deletePromise = result.current.deleteFile(targetFile);
    });

    await waitFor(() => {
      expect(result.current.groups).toEqual([]);
    });

    if (resolveDelete) {
      resolveDelete();
    }

    let deleted = false;
    await act(async () => {
      deleted = await deletePromise!;
    });

    expect(deleted).toBe(true);
    expect(result.current.groups).toEqual([]);
    expect(result.current.cloudAuthIssue).toBeNull();
  });

  it('rolls back groups when the server returns an error', async () => {
    server.use(
      http.delete('*/api/accounts/:accountId/files/:fileId', () => HttpResponse.json({ error: 'Server failure' }, { status: 500 })),
    );

    const { result } = renderHook(() => useDuplicateGroups());
    const initialGroups = createInitialGroups();
    const targetFile = initialGroups[0].files[0];

    act(() => {
      result.current.replaceGroups(initialGroups);
    });

    let deleted = true;
    await act(async () => {
      deleted = await result.current.deleteFile(targetFile);
    });

    expect(deleted).toBe(false);
    expect(result.current.groups).toEqual(initialGroups);
    expect(result.current.cloudAuthIssue).toBeNull();
  });

  it('sets cloudAuthIssue and rolls back when re-authentication is required', async () => {
    server.use(
      http.delete('*/api/accounts/:accountId/files/:fileId', () => HttpResponse.json(
        {
          code: 'CLOUD_REAUTH_REQUIRED',
          error: 'Cloud authorization expired or was revoked.',
          provider: 'google-drive',
          accountId: 'acc-1',
          accountEmail: 'user@gmail.com',
        },
        { status: 401 },
      )),
    );

    const { result } = renderHook(() => useDuplicateGroups());
    const initialGroups = createInitialGroups();
    const targetFile = initialGroups[0].files[0];

    act(() => {
      result.current.replaceGroups(initialGroups);
    });

    let deleted = true;
    await act(async () => {
      deleted = await result.current.deleteFile(targetFile);
    });

    expect(deleted).toBe(false);
    expect(result.current.groups).toEqual(initialGroups);
    expect(result.current.cloudAuthIssue).toEqual({
      accountId: 'acc-1',
      provider: 'google-drive',
      accountEmail: 'user@gmail.com',
    });
  });

  it('returns false immediately when the file has no accountId', async () => {
    const { result } = renderHook(() => useDuplicateGroups());
    const fileWithoutAccount = createFile({ accountId: undefined });

    let deleted = true;
    await act(async () => {
      deleted = await result.current.deleteFile(fileWithoutAccount);
    });

    expect(deleted).toBe(false);
  });
});