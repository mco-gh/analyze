const { test, expect } = require('@playwright/test');
const { SHORT_GAME, openApp, button, analyze, move, moves, expectSquare } = require('./helpers');

test('try another move, follow the engine, and return to the game', async ({ page }) => {
  await openApp(page);
  await analyze(page, SHORT_GAME);
  await page.getByRole('button', { name: /^3\. Qh5/ }).click();
  await move(page, 'g7 g6'); // instead of the blunder
  await expect(page.getByText('Off the game, after 3. Qh5')).toBeVisible();
  await expect(page.getByText('Not the move played in the game. The engine follows your line.')).toBeVisible();
  await page.getByRole('button', { name: /Play it out\.$/ }).first().click();
  await expect(page.getByText('A line of your own. The engine follows along.')).toBeVisible();
  await button(page, 'Previous move').click();
  await expectSquare(page, 'g6', 'black pawn');
  await button(page, 'Back to the game').click();
  await expectSquare(page, 'g7', 'black pawn');
  await expectSquare(page, 'h5', 'white queen');
  await button(page, 'Next move').click();
  await expectSquare(page, 'f6', 'black knight');
  await expect.poll(() => moves(page)).toBe('e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#');
});
