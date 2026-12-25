const { test, expect } = require('@playwright/test');
const { SHORT_GAME, openApp, button, analyze, reviewed } = require('./helpers');

test('a recent game reopens with its review already done', async ({ page }) => {
  await openApp(page);
  await analyze(page, SHORT_GAME);
  await reviewed(page);
  await button(page, 'Load another game').click();
  await page.route('**/vendor/**', (route) => route.abort()); // no engine from here on
  await page.reload();
  await page.getByRole('button', { name: /^Ana vs Ben/ }).click();
  await expect(button(page, '3… Nf6, Blunder')).toBeVisible();

  await page.goto('/');
  await button(page, 'Forget Ana vs Ben').click();
  await expect(page.getByRole('button', { name: /Ana vs Ben/ })).toHaveCount(0);
  await page.reload();
  await expect(button(page, 'Analyze')).toBeVisible();
  await expect(page.getByRole('button', { name: /Ana vs Ben/ })).toHaveCount(0);
});
