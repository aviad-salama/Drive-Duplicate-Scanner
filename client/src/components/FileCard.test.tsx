import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { CloudFile } from '../types/cloud';
import { he } from '../languages/he';
import FileCard from './FileCard';

function createMockFile(overrides: Partial<CloudFile> = {}): CloudFile {
  return {
    id: 'file-1',
    name: 'vacation.jpg',
    mimeType: 'image/jpeg',
    size: '2097152',
    nativeHashes: { md5: 'abc123' },
    webViewLink: 'https://drive.google.com/file/d/file-1/view',
    thumbnailLink: null,
    path: '/Photos/2026/vacation.jpg',
    accountId: 'acc-google-1',
    accountEmail: 'user@gmail.com',
    provider: 'google-drive',
    ...overrides,
  };
}

describe('FileCard', () => {
  it('renders file name, size, location breadcrumbs, and keep badge', () => {
    const file = createMockFile();

    render(
      <FileCard
        file={file}
        accountId="acc-google-1"
        isRecommendedKeep
        isRecommendedDelete={false}
        onDelete={vi.fn()}
      />,
    );

    expect(screen.getByText('vacation.jpg', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getAllByText('vacation.jpg')).toHaveLength(2);
    expect(screen.getByText('2.00 MB')).toBeInTheDocument();
    expect(screen.getByText(he.files.location)).toBeInTheDocument();
    expect(screen.getByText('Photos')).toBeInTheDocument();
    expect(screen.getByText(he.files.kept)).toBeInTheDocument();
    expect(screen.queryByText(he.files.deletedByPriority)).not.toBeInTheDocument();
  });

  it('renders the delete recommendation badge when marked for deletion', () => {
    const file = createMockFile({ name: 'duplicate.jpg' });

    render(
      <FileCard
        file={file}
        accountId="acc-google-1"
        isRecommendedKeep={false}
        isRecommendedDelete
        onDelete={vi.fn()}
      />,
    );

    expect(screen.getByText(he.files.deletedByPriority)).toBeInTheDocument();
    expect(screen.queryByText(he.files.kept)).not.toBeInTheDocument();
  });

  it('calls onDelete with the file when the delete button is clicked', async () => {
    const user = userEvent.setup();
    const file = createMockFile();
    const onDelete = vi.fn();

    render(
      <FileCard
        file={file}
        accountId="acc-google-1"
        isRecommendedKeep={false}
        isRecommendedDelete
        onDelete={onDelete}
      />,
    );

    await user.click(screen.getByRole('button', { name: he.actions.deleteFile }));

    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onDelete).toHaveBeenCalledWith(file);
  });
});