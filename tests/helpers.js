const { expect } = require('@playwright/test');

// Black's third move lets White mate on the spot.
const SHORT_GAME = `[Event "Club night"]
[White "Ana"]
[Black "Ben"]
[Result "1-0"]

1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0`;

/** Open the app, with Stockfish set to its quickest. The engine itself is the real one. */
async function openApp(page, at = '/') {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('analyze-depth', 'quick');
  });
  await page.goto(at);
}

const button = (page, name) => page.getByRole('button', { name, exact: true });

async function analyze(page, text) {
  await page.getByRole('textbox', { name: /^Game/ }).fill(text);
  await button(page, 'Analyze').click();
}

/** A square of the board: buttons are named like "e2, white pawn" or just "e4". */
const square = (page, name) => page.getByRole('button', { name: new RegExp(`^${name}(,|$)`) }).filter({ visible: true });
const expectSquare = (page, name, piece) => expect(square(page, name)).toHaveAccessibleName(piece ? `${name}, ${piece}` : name);

/** Tap a piece, then where it goes: move(page, 'e2 e4'). */
async function move(page, fromTo) {
  const [from, to] = fromTo.split(' ');
  await square(page, from).click();
  await square(page, to).click();
}

/** The moves of the game, as listed: "e4 e5 Bc4". */
const moves = async (page) => (await page.locator('[data-ply]').evaluateAll((list) => list.map((b) => b.firstChild.textContent))).join(' ');

/** Wait for the engine to have been through the whole game. */
const reviewed = (page) => expect(page.getByText(/^Accuracy \d+ · \d+$/).filter({ visible: true })).toBeVisible({ timeout: 20000 });

module.exports = { SHORT_GAME, openApp, button, analyze, square, expectSquare, move, moves, reviewed };
