import { expect, test } from '@playwright/test';

const DEMO_PASSWORD = process.env.DEMO_SEED_PASSWORD || 'DemoPass!2026';

test.describe('ClientSphere End-to-End CRM & Auth Lifecycle', () => {
  test('enforces protected routes, rejects invalid credentials, persists session on reload, navigates CRM, and logs out', async ({
    page,
  }) => {
    // 1. Protected route redirects unauthenticated user to /login
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);

    // 2. Invalid credentials show error alert
    await page.getByLabel('Work Email').fill('admin@acme.clientsphere.local');
    await page.getByLabel('Password').fill('WrongPassword999!');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: /Invalid email or password/i })
    ).toBeVisible();

    // 3. Valid demo login via role preset
    await page.getByText('admin@acme.clientsphere.local').click();
    await page.getByLabel('Password').fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: 'Sign In' }).click();

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText('CRM Command Center')).toBeVisible();
    await expect(page.getByText('Acme Global Corp').first()).toBeVisible();
    await page.screenshot({
      path: 'C:/Users/saurabh/.gemini/antigravity/brain/4bd3a99c-f45a-4784-b587-dd13a49b03e4/e2e_dashboard.png',
      fullPage: true,
    });

    // 4. Session persistence across full page reload
    await page.reload();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText('CRM Command Center')).toBeVisible();

    // 5. Navigate through core CRM pages
    await page.getByRole('link', { name: 'Leads', exact: true }).click();
    await expect(page).toHaveURL(/\/leads/);
    await expect(page.getByText('Oliver Grant')).toBeVisible();

    await page.getByRole('link', { name: 'Pipeline Kanban', exact: true }).click();
    await expect(page).toHaveURL(/\/pipeline/);
    await expect(page.getByRole('heading', { name: 'Qualification' })).toBeVisible();
    await expect(page.getByText('Aether Global Enterprise CRM Rollout')).toBeVisible();
    await page.screenshot({
      path: 'C:/Users/saurabh/.gemini/antigravity/brain/4bd3a99c-f45a-4784-b587-dd13a49b03e4/e2e_pipeline.png',
      fullPage: true,
    });

    await page.getByRole('link', { name: 'Forecasting', exact: true }).click();
    await expect(page).toHaveURL(/\/forecasts/);
    await expect(page.getByText('Weighted Forecast')).toBeVisible();

    await page.getByRole('link', { name: 'Analytics', exact: true }).click();
    await expect(page).toHaveURL(/\/analytics/);
    await expect(page.getByText('Won Revenue')).toBeVisible();

    await page.getByRole('link', { name: 'AI Assistant', exact: true }).click();
    await expect(page).toHaveURL(/\/ai/);
    await expect(page.getByText('Ask ClientSphere AI')).toBeVisible();
    await page.screenshot({
      path: 'C:/Users/saurabh/.gemini/antigravity/brain/4bd3a99c-f45a-4784-b587-dd13a49b03e4/e2e_ai.png',
      fullPage: true,
    });

    // 6. Logout returns to /login and clears session
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login/);

    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });
});
