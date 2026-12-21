import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from '../../../contexts/AuthProvider';
import { he } from '../../../languages/he';
import { server } from '../../../test/mswServer';
import LoginPage from './LoginPage';

function renderLoginPage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  server.use(
    http.get('*/api/auth/me', () => HttpResponse.json({ error: 'Not authenticated.' }, { status: 401 })),
  );

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/dashboard" element={<div>Dashboard Page</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('LoginPage', () => {
  it('shows validation errors when submitted with empty fields', async () => {
    const user = userEvent.setup();
    renderLoginPage();

    await user.click(screen.getByRole('button', { name: he.auth.loginSubmit }));

    expect(await screen.findByText('Email is required')).toBeInTheDocument();
    expect(await screen.findByText('Password is required')).toBeInTheDocument();
  });

  it('shows a loading state while logging in and navigates to dashboard on success', async () => {
    const user = userEvent.setup();
    let resolveLogin: (() => void) | undefined;

    renderLoginPage();

    server.use(
      http.post('*/api/auth/login', async () => {
        await new Promise<void>((resolve) => {
          resolveLogin = resolve;
        });

        return HttpResponse.json({
          user: {
            id: 'user-1',
            email: 'user@example.com',
            name: 'Test User',
          },
        });
      }),
    );

    await user.type(screen.getByPlaceholderText(he.auth.email), 'user@example.com');
    await user.type(screen.getByPlaceholderText(he.auth.password), 'password123');
    await user.click(screen.getByRole('button', { name: he.auth.loginSubmit }));

    const busyButton = await screen.findByRole('button', { name: he.auth.loginBusy });
    expect(busyButton).toBeDisabled();

    if (resolveLogin) {
      resolveLogin();
    }

    await waitFor(() => {
      expect(screen.getByText('Dashboard Page')).toBeInTheDocument();
    });
  });

  it('displays the server error message when login fails', async () => {
    const user = userEvent.setup();
    renderLoginPage();

    server.use(
      http.post('*/api/auth/login', () => HttpResponse.json({ error: 'Invalid credentials.' }, { status: 401 })),
    );

    await user.type(screen.getByPlaceholderText(he.auth.email), 'user@example.com');
    await user.type(screen.getByPlaceholderText(he.auth.password), 'wrong-password');
    await user.click(screen.getByRole('button', { name: he.auth.loginSubmit }));

    expect(await screen.findByText('Invalid credentials.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: he.auth.loginSubmit })).not.toBeDisabled();
  });
});