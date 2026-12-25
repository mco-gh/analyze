const { test, expect } = require('@playwright/test');
const { SHORT_GAME, openApp, button, analyze, reviewed } = require('./helpers');

test.use({ serviceWorkers: 'allow' });

test('after one visit a game can be reviewed without a network', async ({ page, context }) => {
  await openApp(page);
  await page.evaluate(() => navigator.serviceWorker.ready); // the offline copy is saved
  await context.setOffline(true);
  await page.reload();
  await analyze(page, SHORT_GAME);
  await reviewed(page);
  await expect(button(page, '3… Nf6, Blunder')).toBeVisible();
});
