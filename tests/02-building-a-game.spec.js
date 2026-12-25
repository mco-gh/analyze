const { test, expect } = require('@playwright/test');
const { openApp, button, move, moves, expectSquare } = require('./helpers');

test('with nothing pasted, you make the moves for both sides', async ({ page }) => {
  await openApp(page);
  await button(page, 'Analyze').click();
  await expect(page.getByText('Explorer mode', { exact: true }).filter({ visible: true })).toBeVisible();
  await move(page, 'e2 e4');
  await move(page, 'c7 c5');
  await expect(page.getByText('Sicilian Defense')).toBeVisible();
  await move(page, 'g1 f3');
  await expect(page.getByText(/^Stockfish 19 · depth \d+/)).toBeVisible();
  await expect.poll(() => moves(page)).toBe('e4 c5 Nf3');

  // Step back and play something else.
  await button(page, 'Previous move').click();
  await button(page, 'Previous move').click();
  await move(page, 'e7 e5');
  await expect(page.getByText('A new line from here: replaced the 2 moves that came next.')).toBeVisible();
  await expect.poll(() => moves(page)).toBe('e4 e5');
  await page.reload();
  await expectSquare(page, 'e5', 'black pawn');
  await expect.poll(() => moves(page)).toBe('e4 e5');
});
