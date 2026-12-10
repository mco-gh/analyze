// Reading a chess position from a picture, with Anthropic's Claude, called
// straight from the browser with the user's own API key (as in Quiz and
// Bookshelf). Nothing goes through a server of ours: the picture and the key
// go only to Anthropic. The SDK is bundled into vendor/ (see build/) and only
// downloaded the first time someone reads a picture.
//
// Claude is asked to copy the board down exactly as it appears, row by row from
// the top of the picture, and to say separately which way round it is. Copying
// what it sees is easier to get right than turning the board in its head, and
// the turning is done here.

export const MODEL = 'claude-opus-5-5';
export const KEY_URL = 'https://platform.claude.com/settings/keys';

export class AiError extends Error {
  // kind: 'badkey' | 'credit' | 'quota' | 'network' | 'timeout' | 'cutoff' | 'cancelled' | 'blocked' | 'bad' | 'noboard'
  constructor(kind, detail) { super(detail || kind); this.kind = kind; }
}

let sdk = null;
const loadSdk = () => (sdk ??= import('./vendor/anthropic.js'));

const PROMPT = `This picture shows a chess position: a screenshot, a diagram from a book or magazine, or a photo of a real board, possibly at an angle. Copy the position down exactly.

1. Find the board's 8×8 grid of squares. Ignore anything around it (move lists, clocks, captured pieces, arrows, menus).
2. Write the board as you see it, as 8 rows from the TOP of the picture to the BOTTOM, each read LEFT to RIGHT, exactly 8 characters per row:
   K Q R B N P for white pieces, k q r b n p for black pieces, and . for an empty square.
   Don't rotate or flip anything: if the board is shown with black at the bottom, still copy it as it appears.
3. Say whether white's side of the board is at the bottom of the picture. Coordinate letters and numbers along the edges decide it when they show (a1 is at the bottom left when white is at the bottom). Otherwise go by the position: where the kings are, which way the pawns have advanced. Diagrams nearly always have white at the bottom.
4. Say whose turn it is only if the picture shows it: a caption like "White to play" or "Black to move", a highlighted last move (the side that didn't just move is to play), or a turn indicator. Otherwise say unknown.

Take care to:
- Look at every square, one by one. Count the empty squares in each row so every row has exactly 8 characters.
- Tell pieces apart carefully: bishops from pawns, kings from queens, and white from black, even when a piece sits on a square of the same color.
- In a photo, follow the grid lines, not the bottoms of pieces that lean into the next square.

If there is no chess board in the picture, say so and leave the rows empty. Use notes, in a sentence or two, for any squares you weren't sure of (name them, like e4); leave it empty if you were sure of everything.`;

// How long one attempt may take before giving up, and how many times to try again.
// (The SDK's own defaults, 10 minutes and two retries, can leave the page
// waiting for half an hour on a stalled connection.)
const TIMEOUT_MS = 180_000;
const RETRIES = 1;

/**
 * Ask Claude to read a board. image: { data (base64), mediaType }.
 * onPhase('sending' | 'looking' | 'writing') reports progress as the reply
 * streams in; signal (an AbortSignal) cancels.
 */
export async function readBoard({ apiKey, image, onPhase = () => {}, signal }) {
  const { Anthropic, betaZodOutputFormat, z } = await loadSdk();
  // dangerouslyAllowBrowser: the SDK refuses to run in a page by default, because a
  // key shipped with a site is exposed to every visitor. Here the key is the
  // user's own, typed in by them, so the usual objection does not apply.
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, timeout: TIMEOUT_MS, maxRetries: RETRIES });
  const schema = z.object({
    board_found: z.boolean(),
    rows: z.array(z.string()).describe('8 rows, top of the picture first, each exactly 8 characters from KQRBNPkqrbnp.'),
    white_at_bottom: z.boolean(),
    side_to_move: z.enum(['white', 'black', 'unknown']),
    notes: z.string(),
  });
  const started = performance.now();
  let response;
  try {
    onPhase('sending');
    // Streamed, so the page can show what's happening instead of waiting in silence.
    const stream = client.beta.messages.stream({
      model: MODEL,
      max_tokens: 32000,          // room to think and still answer; streaming keeps a big budget safe
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.data } },
          { type: 'text', text: PROMPT },
        ],
      }],
      // Medium effort (Opus 5.5's default): at high effort it can deliberate over
      // every square for minutes, for little gain on a task that is mostly seeing.
      output_config: { effort: 'medium', format: betaZodOutputFormat(schema) },
      // If the model declines for policy reasons, let the API retry on its default fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    }, { signal });
    for await (const event of stream) {
      if (event.type === 'content_block_start') onPhase(event.content_block.type === 'text' ? 'writing' : 'looking');
    }
    response = await stream.finalMessage();
  } catch (error) {
    if (error instanceof Anthropic.APIUserAbortError || signal?.aborted) throw new AiError('cancelled');
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) throw new AiError('badkey', error.message);
    if (error instanceof Anthropic.RateLimitError) throw new AiError('quota', error.message);
    if (error instanceof Anthropic.BadRequestError && /credit balance/i.test(error.message)) throw new AiError('credit', error.message);
    if (error instanceof Anthropic.APIConnectionTimeoutError) throw new AiError('timeout', error.message);
    if (error instanceof Anthropic.APIConnectionError) throw new AiError('network', error.message);
    if (error instanceof Anthropic.APIError) throw new AiError('bad', `${error.status ?? ''} ${error.message}`.trim());
    // The SDK checks the streamed answer against the schema itself.
    if (/structured output/i.test(error?.message ?? '')) throw new AiError('bad', 'its reply wasn’t the expected JSON');
    throw error;
  } finally {
    console.info(`Analyze: Claude took ${((performance.now() - started) / 1000).toFixed(1)}s`, response?.usage ?? '');
  }
  if (response.stop_reason === 'refusal') throw new AiError('blocked');
  if (response.stop_reason === 'max_tokens') throw new AiError('cutoff', `stopped after ${response.usage?.output_tokens} tokens`);
  // Read the JSON answer and check it against the schema ourselves.
  const text = response.content.filter((block) => block.type === 'text').map((block) => block.text).join('');
  let out;
  try { out = schema.parse(JSON.parse(text)); } catch { console.warn('Analyze: Claude replied', text); throw new AiError('bad', 'its reply wasn’t the expected JSON'); }
  if (!out.board_found) throw new AiError('noboard');
  return toPosition(out);
}

/**
 * Turn Claude's rows into a board (64 squares from a8, as in chess.js).
 * Rows that are too long or short are padded or cut, so one miscounted row
 * still gives a position to fix by hand.
 */
export function toPosition({ rows, white_at_bottom: whiteAtBottom, side_to_move: side, notes }) {
  const seen = [];
  let fixed = 0;
  for (let r = 0; r < 8; r++) {
    let row = String(rows?.[r] ?? '').replace(/\s/g, '').replace(/[1-8]/g, (n) => '.'.repeat(Number(n)));
    row = row.replace(/[^KQRBNPkqrbnp.]/g, '.');
    if (row.length !== 8) fixed++;
    seen.push(...row.padEnd(8, '.').slice(0, 8));
  }
  const pictured = seen.map((c) => (c === '.' ? null : c));
  // With black at the bottom, the picture is the board turned half way round.
  const board = whiteAtBottom ? pictured : pictured.reverse();
  return {
    board,
    orient: whiteAtBottom ? 'w' : 'b',
    turn: side === 'black' ? 'b' : side === 'white' ? 'w' : null,
    notes: String(notes ?? '').trim(),
    fixed,
  };
}
