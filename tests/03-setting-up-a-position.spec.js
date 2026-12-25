const { test, expect } = require('@playwright/test');
const { openApp, button, square, expectSquare, move } = require('./helpers');

test('put pieces on the board, then play from there', async ({ page }) => {
  await openApp(page);
  await button(page, 'Setup position').click();
  await button(page, 'Clear').click();
  for (const [piece, at] of [['white king', 'a1'], ['white pawn', 'e6'], ['black rook', 'h5'], ['black king', 'b8']]) {
    await button(page, `Place ${piece}s`).click();
    if (piece === 'black king') await expect(page.getByText('Black has no king. Each side needs exactly one.')).toBeVisible();
    await square(page, at).click();
  }
  await button(page, 'Remove pieces').click();
  await square(page, 'h5').click();
  await button(page, 'Move pieces').click();
  await move(page, 'e6 e7'); // pieces go anywhere here
  await expect(page.getByLabel('FEN')).toHaveValue(/^1k6\/4P3\/8\/8\/8\/8\/8\/K7 w/);
  await button(page, 'Analyze this position').click();

  await expect(page.getByText('Starting position (from FEN)')).toBeVisible();
  await move(page, 'e7 e8');
  await button(page, 'Rook').click(); // promote the pawn to…
  await expectSquare(page, 'e8', 'white rook');
});

test('a position that cannot be is not analyzed', async ({ page }) => {
  await openApp(page);
  await button(page, 'Setup position').click();
  await page.getByLabel('FEN').fill('4k3/4R3/8/8/8/8/8/4K3 w - - 0 1');
  await page.getByLabel('FEN').press('Enter');
  await expect(page.getByText(/^Black is in check, so it can’t be White’s move\./)).toBeVisible();
  await page.getByRole('radio', { name: 'Black' }).check({ force: true });
  await expect(page.getByText(/^Black is in check, so it/)).toBeHidden();
  await button(page, 'Analyze this position').click();
  await expect(page.getByText('Starting position (from FEN)')).toBeVisible();
});
