import { test, expect } from '@playwright/test';

test('platform home renders the sidebar for a signed-in user', async ({ page }) => {
  await page.goto('/home');
  await page.evaluate(() => document.fonts.ready);

  // Disqualifier guard: a login redirect can still show a sidebar, so assert the signed-in name too.
  await expect(page.getByText(/Welcome,\s+\S+/)).toBeVisible({ timeout: 30_000 });

  // `.sidebar` matches two elements: the layout wrapper in platform.component.html and the
  // panel rendered inside <alliance-sidebar>. The component host is the single stable scope
  // (the host has no box, and the panel starts collapsed where the title is CSS-hidden,
  // so assert the rendered text rather than visibility).
  const sidebar = page.locator('alliance-sidebar');
  await expect(sidebar.locator('.sidebar-header .sidebar-title')).toHaveText('RESOURCES');
});
