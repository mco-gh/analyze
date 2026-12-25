const { test, expect } = require('@playwright/test');
const { SHORT_GAME, openApp, button, analyze, expectSquare, moves, reviewed } = require('./helpers');

test('a pasted game is stepped through, with its blunders pointed out', async ({ page }) => {
  await openApp(page);
  await analyze(page, 'my notes from Tuesday');
  await expect(page.getByText(/^That doesn’t look like a chess game/)).toBeVisible();
  await analyze(page, SHORT_GAME);
  await expect(page).toHaveTitle(/^Ana vs Ben/);
  await expect(page.getByText('1-0 · Ana won by checkmate')).toBeVisible();
  await expect.poll(() => moves(page)).toBe('e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#');
  await reviewed(page);

  await button(page, 'Next move').click();
  await expectSquare(page, 'e4', 'white pawn');
  await button(page, '3… Nf6, Blunder').click(); // in the list of moves
  await expectSquare(page, 'f6', 'black knight');
  await expect(page.getByText('Allows a forced mate in 1.')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expectSquare(page, 'f7', 'white queen');
  await expect(page.getByText('Checkmate. White wins.')).toBeVisible();
  await expect(button(page, 'Next move')).toBeDisabled();
  await button(page, 'Start of the game').click();
  await expectSquare(page, 'e2', 'white pawn');
});
