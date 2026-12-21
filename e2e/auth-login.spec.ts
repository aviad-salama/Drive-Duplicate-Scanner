import { expect, test } from '@playwright/test';

test('redirects unauthenticated user to login and navigates to dashboard after sign in', async ({ page }) => {
  let isAuthenticated = false;

  await page.route('**/api/auth/me', async (route) => {
    if (!isAuthenticated) {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Not authenticated.' }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        user: {
          id: 'user-1',
          email: 'user@example.com',
          name: 'E2E Tester',
        },
      }),
    });
  });

  await page.route('**/api/auth/login', async (route) => {
    isAuthenticated = true;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        user: {
          id: 'user-1',
          email: 'user@example.com',
          name: 'E2E Tester',
        },
      }),
    });
  });

  await page.route('**/api/cloud/accounts', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ accounts: [] }),
    });
  });

  await page.goto('/');

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'התחברות' })).toBeVisible();

  await page.getByPlaceholder('אימייל').fill('user@example.com');
  await page.getByPlaceholder('סיסמה').fill('password123');
  await page.getByRole('button', { name: 'התחבר' }).click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText('שלום E2E Tester')).toBeVisible();
  await expect(page.getByText('חבר ענן כדי להתחיל לסרוק כפילויות.')).toBeVisible();
});