const { test, expect } = require('@playwright/test');
const { SHORT_GAME, openApp, analyze, expectSquare, moves } = require('./helpers');

test('a Lichess link fetches the game', async ({ page }) => {
  await page.route('https://lichess.org/**', (route) => (route.request().url().includes('/game/export/abcd1234')
    ? route.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'application/x-chess-pgn', body: SHORT_GAME })
    : route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } })));
  await openApp(page);
  await analyze(page, 'https://lichess.org/zzzz9999');
  await expect(page.getByText('Lichess has no game at that link.')).toBeVisible();
  await analyze(page, 'https://www.chess.com/game/live/123');
  await expect(page.getByText(/^Chess\.com doesn’t let other sites fetch its games/)).toBeVisible();
  await analyze(page, 'https://lichess.org/abcd1234/black');
  await expect(page).toHaveTitle(/^Ana vs Ben/);
  await expect.poll(() => moves(page)).toBe('e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#');
});

test('a PGN file opens, up to a move that cannot be read', async ({ page }) => {
  await openApp(page);
  await page.getByLabel('Open a PGN file').setInputFiles({ name: 'game.pgn', mimeType: 'text/plain', buffer: Buffer.from('1. e4 e5 2. Nf3 Kd3') });
  await expect(page.getByText(/Showing the game up to there\.$/)).toBeVisible();
  await expect.poll(() => moves(page)).toBe('e4 e5 Nf3');
  await expectSquare(page, 'e2', 'white pawn');
});
