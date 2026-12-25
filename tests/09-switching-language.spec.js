const { test, expect } = require('@playwright/test');
const { SHORT_GAME, openApp, button, analyze, reviewed, expectSquare } = require('./helpers');

test('the review changes language in place', async ({ page }) => {
  await openApp(page);
  await analyze(page, SHORT_GAME);
  await reviewed(page);
  await button(page, '3… Nf6, Blunder').click();
  await button(page, 'Settings').click();
  await page.getByLabel('Language').selectOption('Français');
  await page.getByRole('dialog').getByRole('button', { name: 'Terminé' }).click();
  await expect(button(page, 'Charger une autre partie')).toBeVisible();
  await expect(page.getByText('Allows a forced mate in 1.')).toBeHidden();
  await expect(page.getByRole('button', { name: /^f6, / })).not.toHaveAccessibleName('f6, black knight');
  await page.reload();
  await expect(button(page, 'Charger une autre partie')).toBeVisible();
});
