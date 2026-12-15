import { test as setup, expect } from '@playwright/test';
import { AUTH_FILE } from '../playwright.config';

// P-24 option 1: a human completes the SSO sign-in in the headed browser; this file never
// types, reads or stores credentials. Only the resulting browser storage state is saved
// (gitignored under e2e/.auth/).
setup('manual SSO sign-in, then save storage state', async ({ page }) => {
  setup.setTimeout(5 * 60 * 1000);
  await page.goto('/');
  // Signed-in marker: the platform home header greets the user by first name.
  await expect(page.getByText(/Welcome,\s+\S+/)).toBeVisible({ timeout: 5 * 60 * 1000 });
  await page.context().storageState({ path: AUTH_FILE });
});
