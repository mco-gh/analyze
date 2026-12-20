# Analyze

Chess game analysis in the browser, at [mco.dev/analyze](https://mco.dev/analyze/). Paste a game and step through it with Stockfish: who was winning at every point, the engine's best moves, and every great move, inaccuracy, mistake and blunder, with an accuracy score for each player.

It is a static app with no build step: open `index.html` from any web server. It is made of plain HTML, CSS and JavaScript modules, and nothing leaves the browser, except a picture of a board that you ask Claude to read (see below).

## Loading a game

- **PGN**, as Lichess, Chess.com and most chess programs export it. Comments, side lines and NAGs are skipped; a `[FEN]` tag sets the starting position. A file with several games opens the first.
- **A list of moves** in SAN (`1. e4 e5 2. Nf3`), long algebraic (`Ng1-f3`) or UCI (`e2e4 e7e5`).
- **A FEN**, alone or followed by moves.
- **A Lichess game link**: the game is fetched from Lichess's public export API.
- **A PGN file**, opened from disk.
- **Nothing**: clicking Analyze with nothing pasted opens **Explorer mode**, the starting position with no moves, where you build a game move by move for both sides (for studying openings, say). Each move is graded as it's played; a move played earlier in the line replaces the moves after it. Its address is `?explore=<id>&moves=…`, and it's kept in Recent games.
- **A picture of a board**: a screenshot, a book diagram or a photo, taken with the camera, chosen from disk, or pasted or dropped onto the page. Claude reads it (see below) and the position opens in the editor to check.
- **A position set up by hand**, in the editor: "Setup position" on the start screen, or "Edit this position" under any game.
- **The address**: `?pgn=…`, `?moves=…` or `?fen=…` (with optional `&moves=…`) load a game, `?ply=N` opens it after N half-moves, and `?orient=black` turns the board, and `?setup` (with an optional `&fen=…`) opens the position editor. [Chess](https://mco.dev/chess/) uses this for its "Analyze this game" button.

## How it works

- **The engine** is [Stockfish](https://stockfishchess.org/) 19, the free, open-source engine, in the lite single-threaded WebAssembly build from [Stockfish.js](https://github.com/nmrugg/stockfish.js) (vendored, unmodified, in `vendor/stockfish/` with its GPL v3 license, as in Chess). `engine.js` talks to it over UCI.
- **Two engines run at once**, each in its own Web Worker. One sweeps through every position of the game in order (depth 12, 16 or 20, chosen in Settings, with its top two moves). The other thinks about whichever position is on the board, up to depth 22 with its top three lines, and restarts whenever you move. When it sees deeper than the sweep did, its evaluation replaces the sweep's and the moves on either side are graded again.
- **Grading** (`review.js`) turns each evaluation into white's winning chances, using the same curve as Lichess, and grades a move by how many points of its player's chances it gave away: 5 is an inaccuracy, 10 a mistake, 15 a blunder. A move that matches the engine is Best; a best move whose alternatives were all at least 15 points worse (and which isn't a recapture, in a game not yet decided) is Great. Accuracy per move follows Lichess's formula, and a player's accuracy is the average of the plain and harmonic means of theirs. Missed, found and allowed forced mates are called out.
- **Exploring**: move a piece, or tap one of the engine's lines, to try something else. The engine follows along, and "Back to the game" returns to what was played.
- **Opening names** come from Lichess's [chess-openings](https://github.com/lichess-org/chess-openings) tables (CC0, public domain). `node build/openings.mjs <folder with a.tsv … e.tsv>` turns them into `openings.json`, keyed by position (without en passant or move counters) so transpositions are named too; `openings.js` fetches it the first time a game opens and names the last position in the line that has a name.
- **Saved in the browser**: the last dozen games reviewed, with their evaluations, so reopening one is instant, plus settings. Colors and piece style default to whatever was chosen in Chess.

`chess.js` (the rules, plus FEN and SAN), `board.js` and `pieces.js` come from Chess, extended here with FEN, SAN parsing, arrows and move badges.

## Reading pictures of boards

`setup.js` is the position editor: an editable board (pick a piece and tap squares; drag pieces, or drag them off the board to remove them), who's to move, castling rights and a live FEN, with the reason when a position can't be analyzed (no king, a pawn on the back rank, the side not to move in check). It also takes the picture: the camera (the phone's own camera through the file picker; a webcam through `getUserMedia` on a computer), a file, the clipboard, or a drop. Drag across the picture to crop it to the board.

`vision.js` sends the picture, cropped and scaled to at most 1568 px, to Claude Opus 5.5 with the user's own Anthropic API key, straight from the browser (as in Quiz and Bookshelf): there is no server of ours in between, and the key is kept in localStorage (`analyze-claude-key`) and can be changed in Settings. Structured output asks for the 8 rows exactly as they appear in the picture, top to bottom, plus which edge of the picture White sits at (bottom, top, or left or right for a photo taken from beside the board; the prompt points out that each player's right-hand corner square is light) and whose turn the picture shows, if it shows one. Copying what it sees is more reliable than asking the model to turn the board round; `toPosition()` does that, so the board always opens the usual way round, White at the bottom (Flip turns it). Claude's notes about squares it wasn't sure of are shown beside the board. The reply is streamed at medium effort with room for 32,000 tokens, so the page can show what Claude is doing and for how long; each attempt gives up after 3 minutes and is tried once more, and Cancel stops it. (Non-streamed at high effort, a read could think through its whole token budget for minutes and return nothing.)

The Anthropic SDK and Zod are bundled into `vendor/anthropic.js` by `build/` (`cd build && npm install && npm run build`), and the page only downloads it the first time a picture is read.

## Languages

The app is in English, French, Spanish and German. All the text is in `languages/`; `i18n.js` puts
it on the page. Run `node build/check-i18n.mjs` after changing any text: it finds missing or
mismatched translations. Opening names stay in English, as in Lichess's tables, and moves keep the
English piece letters.

## Install on a phone

The app is an installable web app: `manifest.webmanifest` describes it, and `sw.js` is a network-first service worker, so it is always current when online and still opens offline (Stockfish included). The icons in `icons/` are rendered from the SVG sources by `bash build/icons/render.sh` (needs Google Chrome).

This repo is mounted in [mco-gh/mco.dev](https://github.com/mco-gh/mco.dev) as a git submodule at `static/analyze`. After pushing a change here, update the submodule pointer there to publish it:

```bash
cd mco.dev
git submodule update --remote static/analyze
git commit -am "Update analyze"
git push
```

## License

Code by Marc Cohen is licensed under the [Apache License 2.0](LICENSE). If you
redistribute it or build on it, keep the [NOTICE](NOTICE) file with your copy, as the
license requires. I'd also appreciate a credit in your README and on any website or app
you make from it, such as: *Based on [Analyze](https://github.com/mco-gh/analyze) by Marc Cohen.*
Third-party code and data keep their own licenses, as noted above and in `vendor/`.
