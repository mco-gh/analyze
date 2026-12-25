const { test, expect } = require('@playwright/test');
const { SHORT_GAME, openApp, button, analyze, moves, expectSquare } = require('./helpers');

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

test('a link opens the same game at the same move, seen from the same side', async ({ page, browser }) => {
  await openApp(page);
  await analyze(page, SHORT_GAME);
  await page.getByRole('button', { name: /^3\. Qh5/ }).click();
  await button(page, 'Flip the board').click();
  await button(page, 'Copy link').click();
  await expect(page.getByText('Copied')).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  await button(page, 'Copy FEN').click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3');

  const friend = await (await browser.newContext()).newPage();
  await openApp(friend, link);
  await expect(friend).toHaveTitle(/^Ana vs Ben/);
  await expect.poll(() => moves(friend)).toBe('e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#');
  await expectSquare(friend, 'h5', 'white queen');
  const top = async (name) => (await friend.getByRole('button', { name: new RegExp(`^${name}(,|$)`) }).boundingBox()).y;
  expect(await top('e1')).toBeLessThan(await top('e8')); // White is at the top
  await friend.context().close();
});
