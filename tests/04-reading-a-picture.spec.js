const { test, expect } = require('@playwright/test');
const path = require('path');
const { openApp, button, expectSquare } = require('./helpers');

const PICTURE = path.join(__dirname, '..', 'icons', 'icon-192.png');

/** Stands in for Claude, which streams its answer. No test reaches the real one. */
async function fakeClaude(page, answers) {
  const keys = [];
  await page.route('https://api.anthropic.com/**', (route) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    keys.push(route.request().headers().authorization);
    const answer = answers.shift();
    if (!answer) return route.fulfill({ status: 401, headers, json: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } });
    const events = [
      { type: 'message_start', message: { id: 'msg_test', type: 'message', role: 'assistant', model: 'claude', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: JSON.stringify(answer) } },
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 9 } },
      { type: 'message_stop' },
    ];
    return route.fulfill({ headers: { ...headers, 'content-type': 'text/event-stream' }, body: events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('') });
  });
  return keys;
}

test('Claude reads the board in a picture, whichever way up it is', async ({ page }) => {
  const keys = await fakeClaude(page, [null, {
    // Seen from Black's side: White is at the top.
    board_found: true, rows: ['...K....', '....P...', '........', '........', '........', '........', '........', '...k....'],
    white_side: 'top', side_to_move: 'black', notes: 'Not sure about d2.',
  }]);
  await openApp(page);
  await button(page, 'From picture').click();
  await page.getByLabel('Choose a picture').setInputFiles(PICTURE);
  await page.getByLabel('Your Claude API key').filter({ visible: true }).fill('sk-ant-wrong');
  await button(page, 'Read the board').click();
  await expect(page.getByText(/^Anthropic didn’t accept that key/)).toBeVisible();
  await page.getByLabel('Your Claude API key').filter({ visible: true }).fill('sk-ant-right');
  await button(page, 'Read the board').click();
  await expect(page.getByText('Claude says: Not sure about d2.')).toBeVisible();
  expect(keys).toEqual(['Bearer sk-ant-wrong', 'Bearer sk-ant-right']);
  await expectSquare(page, 'e1', 'white king');
  await expectSquare(page, 'd2', 'white pawn');
  await expectSquare(page, 'e8', 'black king');
  await expect(page.getByRole('radio', { name: 'Black' })).toBeChecked();
  await button(page, 'Analyze this position').click();
  await expect(page.getByText('Starting position (from FEN)')).toBeVisible();
});

test('a picture without a board is turned down', async ({ page }) => {
  await fakeClaude(page, [{ board_found: false, rows: [], white_side: 'bottom', side_to_move: 'unknown', notes: '' }]);
  await openApp(page);
  await button(page, 'From picture').click();
  await page.getByLabel('Choose a picture').setInputFiles(PICTURE);
  await page.getByLabel('Your Claude API key').filter({ visible: true }).fill('sk-ant-right');
  await button(page, 'Read the board').click();
  await expect(page.getByText(/^Claude couldn’t find a chess board in that picture/)).toBeVisible();
});
