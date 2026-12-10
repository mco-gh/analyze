// Setting up a position: by hand on an editable board, or read from a picture
// of a board by Claude (vision.js) and then checked and fixed by hand. The
// result is a FEN, which app.js opens for analysis.
import * as Chess from './chess.js';
import { Board, pieceEl } from './board.js';

const $ = (id) => document.getElementById(id);
const KEY_STORE = 'analyze-claude-key';
const MAX_SIDE = 1568;            // Claude scales larger pictures down to about this anyway
const EMPTY = () => Array(64).fill(null);
const TOOLS = ['move', 'K', 'Q', 'R', 'B', 'N', 'P', 'k', 'q', 'r', 'b', 'n', 'p', 'erase'];
const NAMES = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };

export function getKey() { try { return localStorage.getItem(KEY_STORE) ?? ''; } catch { return ''; } }
export function setKey(value) {
  try { value ? localStorage.setItem(KEY_STORE, value.trim()) : localStorage.removeItem(KEY_STORE); } catch {}
}

/**
 * Wire up the setup screen. onAnalyze(fen, orient) opens a position for
 * analysis; onBack() leaves. Returns { open }.
 */
export function initSetup({ onAnalyze, onBack, toast }) {
  let squares = EMPTY();
  let turn = 'w';
  let castle = { K: true, Q: true, k: true, q: true };   // what the user allows; the pieces must allow it too
  let view = 'w';
  let tool = 'move';
  let held = null;                // a square picked up in move mode, waiting for where it goes
  let picture = null;             // { bitmap, crop: { x, y, w, h } as fractions, or null }
  let reading = 0;

  // ── The board ──
  const board = new Board($('edit-board'), { press, release });

  function press(sq) {
    if (tool !== 'move') {
      const put = tool === 'erase' ? null : tool;
      squares[sq] = squares[sq] === put ? null : put;   // the same piece again takes it off
      changed();
      return false;
    }
    if (held !== null && held !== sq) {
      squares[sq] = squares[held];
      squares[held] = null;
      held = null;
      changed();
      return false;
    }
    return Boolean(squares[sq]);
  }

  function release(sq, dragged) {
    const from = board.drag?.sq ?? lastPressed;
    if (!dragged) {
      // A tap on a piece picks it up (or puts it back down); the next tap says where it goes.
      held = held === sq ? null : sq;
      hints();
      return false;
    }
    held = null;
    if (sq === from) { hints(); return false; }
    if (sq === null) squares[from] = null;          // dragged off the board: gone
    else { squares[sq] = squares[from]; squares[from] = null; }
    changed();
    return true;
  }
  // Board clears its drag before calling release, so remember which square was pressed.
  let lastPressed = null;
  $('edit-board').addEventListener('pointerdown', (event) => { lastPressed = board.squareAt(event); }, true);
  $('edit-board').addEventListener('keydown', (event) => {
    const cell = event.target.closest('.sq');
    if (cell) lastPressed = Number(cell.dataset.sq);
  }, true);

  function hints() {
    board.setHints({
      movable: new Set(tool === 'move' ? squares.flatMap((p, sq) => (p ? [sq] : [])) : []),
      selected: held,
    });
  }

  // ── Palette ──
  for (const id of TOOLS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tool';
    button.dataset.tool = id;
    if (id === 'move') {
      button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/></svg>';
      button.setAttribute('aria-label', 'Move pieces');
    } else if (id === 'erase') {
      button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg>';
      button.setAttribute('aria-label', 'Remove pieces');
    } else {
      button.append(pieceEl(id));
      button.setAttribute('aria-label', `Place ${id === id.toUpperCase() ? 'white' : 'black'} ${NAMES[id.toLowerCase()]}s`);
    }
    button.addEventListener('click', () => pick(id));
    $('palette').append(button);
  }
  function pick(id) {
    tool = id;
    held = null;
    for (const button of $('palette').children) button.setAttribute('aria-pressed', String(button.dataset.tool === tool));
    $('palette-help').textContent = tool === 'move'
      ? 'Drag a piece to move it, or off the board to remove it. Or tap a piece, then a square.'
      : tool === 'erase' ? 'Tap pieces to remove them.' : 'Tap squares to place this piece. Tap it again to take it off.';
    hints();
  }

  // ── Position details ──
  const can = () => ({
    K: squares[60] === 'K' && squares[63] === 'R', Q: squares[60] === 'K' && squares[56] === 'R',
    k: squares[4] === 'k' && squares[7] === 'r', q: squares[4] === 'k' && squares[0] === 'r',
  });
  const fen = () => {
    const allowed = can();
    const rights = ['K', 'Q', 'k', 'q'].filter((c) => castle[c] && allowed[c]).join('');
    return Chess.toFEN({ board: squares, turn, castle: rights, ep: -1, half: 0, full: 1 });
  };

  /** Why this position can't be analyzed, or '' if it can. */
  function problem() {
    const count = (p) => squares.filter((x) => x === p).length;
    if (count('K') !== 1 || count('k') !== 1) {
      const say = (p, color) => (count(p) === 0 ? `${color} has no king` : count(p) > 1 ? `${color} has ${count(p)} kings` : '');
      return `${[say('K', 'White'), say('k', 'Black')].filter(Boolean).join(' and ')}. Each side needs exactly one.`.replace(/^./, (c) => c.toUpperCase());
    }
    const stray = squares.findIndex((p, sq) => p && p.toLowerCase() === 'p' && (sq < 8 || sq >= 56));
    if (stray >= 0) return `There’s a pawn on ${Chess.squareName(stray)}. Pawns can’t stand on the first or last rank.`;
    const other = turn === 'w' ? 'b' : 'w';
    if (Chess.attacked(squares, Chess.kingSquare(squares, other), turn)) {
      return `${other === 'w' ? 'White' : 'Black'} is in check, so it can’t be ${turn === 'w' ? 'White' : 'Black'}’s move. Switch who’s to move, or fix the position.`;
    }
    return Chess.fromFEN(fen()) ? '' : 'That isn’t a position Analyze can open.';
  }

  function changed({ instant = false } = {}) {
    board.sync(squares, { instant });
    hints();
    const allowed = can();
    for (const input of document.querySelectorAll('[data-castle]')) {
      input.disabled = !allowed[input.dataset.castle];
      input.checked = castle[input.dataset.castle] && allowed[input.dataset.castle];
    }
    for (const input of document.querySelectorAll('input[name="turn"]')) input.checked = input.value === turn;
    if (document.activeElement !== $('fen-input')) $('fen-input').value = fen();
    const why = problem();
    $('fen-problem').hidden = !why;
    $('fen-problem').textContent = why;
    $('analyze-pos').disabled = Boolean(why);
  }

  for (const input of document.querySelectorAll('input[name="turn"]')) {
    input.addEventListener('change', () => { turn = input.value; $('turn-help').hidden = true; changed(); });
  }
  for (const input of document.querySelectorAll('[data-castle]')) {
    input.addEventListener('change', () => { castle[input.dataset.castle] = input.checked; changed(); });
  }

  // A FEN typed or pasted in: take whatever parts of it make sense.
  function readFen(text) {
    const [layout = '', side, rights] = String(text).trim().split(/\s+/);
    const ranks = layout.split('/');
    if (ranks.length !== 8) return false;
    const next = [];
    for (const rank of ranks) {
      const row = rank.replace(/[1-8]/g, (n) => '.'.repeat(Number(n)));
      if (row.length !== 8 || /[^.pnbrqkPNBRQK]/.test(row)) return false;
      next.push(...[...row].map((c) => (c === '.' ? null : c)));
    }
    squares = next;
    if (side === 'w' || side === 'b') turn = side;
    if (rights && /^(-|K?Q?k?q?)$/.test(rights)) castle = { K: rights.includes('K'), Q: rights.includes('Q'), k: rights.includes('k'), q: rights.includes('q') };
    return true;
  }
  $('fen-input').addEventListener('change', () => {
    if (!readFen($('fen-input').value)) toast('That isn’t a FEN. It should start like rnbqkbnr/pppppppp/8/…');
    $('fen-input').value = fen();
    changed();
  });
  $('fen-input').addEventListener('keydown', (event) => { if (event.key === 'Enter') $('fen-input').blur(); });

  $('edit-flip').addEventListener('click', () => { view = view === 'w' ? 'b' : 'w'; board.setView(view); hints(); });
  $('edit-start').addEventListener('click', () => { readFen(Chess.START_FEN); changed(); });
  $('edit-clear').addEventListener('click', () => { squares = EMPTY(); held = null; changed(); });
  $('fen-copy').addEventListener('click', async () => {
    let ok = true;
    try { await navigator.clipboard.writeText(fen()); } catch { ok = false; }
    const tip = $('fen-copy').nextElementSibling;
    tip.textContent = ok ? 'Copied' : 'Copy failed';
    setTimeout(() => { tip.textContent = ''; }, 1800);
  });
  $('analyze-pos').addEventListener('click', () => { if (!problem()) onAnalyze(fen(), view); });
  $('setup-back').addEventListener('click', () => { stopCamera(); cancelRead?.(); reading++; onBack(); });

  // ── The picture ──
  const coarse = matchMedia('(pointer: coarse)').matches;
  // Phones and tablets: the file picker's camera option. Computers: the webcam, if there is one.
  if (coarse) $('shot-camera').hidden = false;
  else navigator.mediaDevices?.enumerateDevices?.().then((devices) => {
    if (devices.some((d) => d.kind === 'videoinput')) $('shot-camera').hidden = false;
  }).catch(() => {});
  if (navigator.clipboard?.read && !coarse) $('shot-paste').hidden = false;

  $('shot-camera').addEventListener('click', () => (coarse ? $('shot-capture').click() : startCamera()));
  for (const id of ['shot-file', 'shot-capture']) {
    $(id).addEventListener('change', () => {
      const file = $(id).files[0];
      $(id).value = '';
      if (file) usePicture(file);
    });
  }
  $('shot-paste').addEventListener('click', async () => {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith('image/'));
        if (type) return usePicture(await item.getType(type));
      }
      toast('There’s no picture on the clipboard. Copy one first.');
    } catch {
      toast('Couldn’t read the clipboard. Try pressing Ctrl+V (⌘V on a Mac) instead.');
    }
  });
  $('shot-clear').addEventListener('click', () => showPicture(null));

  // Pasting or dropping a picture anywhere on this screen.
  document.addEventListener('paste', (event) => {
    if ($('setup').hidden) return;
    const file = [...(event.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
    if (file) { event.preventDefault(); usePicture(file); }
  });
  $('shot').addEventListener('dragover', (event) => { event.preventDefault(); $('shot').classList.add('over'); });
  $('shot').addEventListener('dragleave', () => $('shot').classList.remove('over'));
  $('shot').addEventListener('drop', (event) => {
    event.preventDefault();
    $('shot').classList.remove('over');
    const file = [...(event.dataTransfer?.files ?? [])].find((f) => f.type.startsWith('image/'));
    if (file) usePicture(file);
    else toast('That isn’t a picture.');
  });

  async function usePicture(blob) {
    try {
      showPicture({ bitmap: await createImageBitmap(blob), crop: null, url: URL.createObjectURL(blob) });
    } catch {
      toast('Couldn’t open that picture. Try a PNG or JPEG.');
    }
  }

  function showPicture(next) {
    if (picture?.url) URL.revokeObjectURL(picture.url);
    picture = next;
    cancelRead?.();
    reading++;
    $('drop').hidden = Boolean(picture);
    $('crop-wrap').hidden = !picture;
    $('read-row').hidden = !picture;
    $('shot-clear').hidden = !picture;
    $('reading').hidden = true;
    $('read-btn').disabled = false;
    $('read-error').hidden = true;
    $('crop-box').hidden = true;
    $('key-field').hidden = Boolean(getKey());
    if (picture) $('shot-img').src = picture.url;
  }

  // Cropping: drag a box across the picture.
  {
    const area = $('crop');
    let start = null;
    const at = (event) => {
      const r = area.getBoundingClientRect();
      return [Math.min(1, Math.max(0, (event.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (event.clientY - r.top) / r.height))];
    };
    const draw = (crop) => {
      const box = $('crop-box');
      box.hidden = !crop;
      if (!crop) return;
      Object.assign(box.style, { left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` });
    };
    area.addEventListener('pointerdown', (event) => {
      if (event.button || !picture) return;
      start = at(event);
      area.setPointerCapture(event.pointerId);
    });
    area.addEventListener('pointermove', (event) => {
      if (!start) return;
      const [x, y] = at(event);
      picture.crop = { x: Math.min(x, start[0]), y: Math.min(y, start[1]), w: Math.abs(x - start[0]), h: Math.abs(y - start[1]) };
      draw(picture.crop);
    });
    const end = () => {
      if (!start) return;
      start = null;
      // A tap, or a sliver of a box, clears the crop.
      if (picture.crop && (picture.crop.w < 0.06 || picture.crop.h < 0.06)) picture.crop = null;
      draw(picture.crop);
    };
    area.addEventListener('pointerup', end);
    area.addEventListener('pointercancel', end);
  }

  /** The picture, cropped and scaled down, as base64 JPEG. */
  async function encode() {
    const { bitmap, crop } = picture;
    const c = crop ?? { x: 0, y: 0, w: 1, h: 1 };
    const sx = c.x * bitmap.width;
    const sy = c.y * bitmap.height;
    const sw = c.w * bitmap.width;
    const sh = c.h * bitmap.height;
    const scale = Math.min(1, MAX_SIDE / Math.max(sw, sh));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';             // transparent screenshots read better on white
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.92));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { data: btoa(binary), mediaType: 'image/jpeg' };
  }

  const MESSAGES = {
    badkey: 'Anthropic didn’t accept that key. Check it at platform.claude.com, and paste it again.',
    credit: 'Your Anthropic account is out of credit. Add some at platform.claude.com, then try again.',
    quota: 'Anthropic is busy, or the key has hit its limit. Wait a minute and try again.',
    network: 'Couldn’t reach Anthropic. Check your connection and try again.',
    blocked: 'Claude wouldn’t read this picture. Try another one.',
    noboard: 'Claude couldn’t find a chess board in that picture. Try cropping to the board, or another picture.',
    timeout: 'Claude took too long to answer. Try again, or crop the picture to just the board.',
    cutoff: 'Claude ran out of room before it finished. Try again, or crop the picture to just the board.',
    bad: 'Claude’s answer didn’t make sense. Try again, or crop the picture to just the board.',
  };
  const PHASES = { sending: 'Sending the picture to Claude…', looking: 'Claude is studying the board…', writing: 'Claude is writing down the position…' };
  let cancelRead = null;
  $('read-cancel').addEventListener('click', () => cancelRead?.());

  $('read-btn').addEventListener('click', async () => {
    if (!picture) return;
    if (!getKey()) {
      const typed = $('key-input').value.trim();
      if (!typed) { $('key-field').hidden = false; $('key-input').focus(); return; }
      setKey(typed);
    }
    const run = ++reading;
    const abort = new AbortController();
    // What Claude is doing, and for how long.
    let phase = 'sending';
    const began = Date.now();
    const tick = () => {
      const secs = Math.round((Date.now() - began) / 1000);
      $('reading-text').textContent = `${PHASES[phase]} ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    };
    tick();
    const clock = setInterval(tick, 1000);

    // Cancel puts the screen back at once, without waiting for the connection to close.
    cancelRead = () => {
      abort.abort();
      if (run !== reading) return;
      reading++;
      cancelRead = null;
      clearInterval(clock);
      $('read-btn').disabled = false;
      $('reading').hidden = true;
    };
    $('read-btn').disabled = true;
    $('reading').hidden = false;
    $('read-error').hidden = true;
    try {
      const [{ readBoard }, image] = await Promise.all([import('./vision.js'), encode()]);
      const result = await readBoard({ apiKey: getKey(), image, signal: abort.signal, onPhase: (p) => { phase = p; tick(); } });
      if (run !== reading) return;
      squares = result.board;
      castle = { K: true, Q: true, k: true, q: true };
      turn = result.turn ?? 'w';
      $('turn-help').hidden = Boolean(result.turn);
      view = 'w';                 // always the usual way round, whichever way the picture was taken
      held = null;
      board.setView(view);
      pick('move');
      changed({ instant: true });
      const notes = [result.notes, result.fixed ? 'Some rows didn’t have 8 squares and were filled in or cut short.' : ''].filter(Boolean).join(' ');
      showNotes(notes);
      $('edit-board').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      toast('Done. Check the board against the picture and fix any squares.');
    } catch (error) {
      if (run !== reading) return;
      if (error.kind === 'cancelled') return;
      if (error.kind === 'badkey') { setKey(''); $('key-field').hidden = false; $('key-input').value = ''; }
      console.warn('Analyze: reading the board failed:', error.kind, error.message);
      const detail = ['bad', 'cutoff'].includes(error.kind) && error.message !== error.kind ? ` (${error.message})` : '';
      $('read-error').textContent = (MESSAGES[error.kind] ?? `Something went wrong: ${error.message}`) + detail;
      $('read-error').hidden = false;
    } finally {
      clearInterval(clock);
      if (run === reading) cancelRead = null;
      if (run === reading) {
        $('read-btn').disabled = false;
        $('reading').hidden = true;
      }
    }
  });
  $('key-input').addEventListener('keydown', (event) => { if (event.key === 'Enter') $('read-btn').click(); });

  function showNotes(text) {
    $('read-notes').hidden = !text;
    $('read-notes').textContent = text ? `Claude says: ${text}` : '';
  }

  // ── Webcam ──
  let stream = null;
  async function startCamera() {
    $('camera-error').hidden = true;
    $('camera-snap').disabled = true;
    $('camera').showModal();
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      $('camera-video').srcObject = stream;
      await $('camera-video').play();
      $('camera-snap').disabled = false;
    } catch (error) {
      $('camera-error').textContent = error.name === 'NotAllowedError'
        ? 'The browser wasn’t allowed to use the camera. Allow it in the address bar, or choose a picture instead.'
        : 'Couldn’t start the camera. Choose a picture instead.';
      $('camera-error').hidden = false;
    }
  }
  function stopCamera() {
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = null;
    $('camera-video').srcObject = null;
  }
  $('camera').addEventListener('close', stopCamera);
  $('camera-snap').addEventListener('click', async () => {
    const video = $('camera-video');
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    $('camera').close();
    canvas.toBlob((blob) => blob && usePicture(blob), 'image/jpeg', 0.95);
  });

  /** Show the setup screen: with a position (FEN) to edit, a picture to read, or neither. */
  function open({ fen: start = null, image = null, orient = 'w' } = {}) {
    squares = EMPTY();
    turn = 'w';
    castle = { K: true, Q: true, k: true, q: true };
    if (start) readFen(start);
    view = orient;
    board.setView(view);
    showNotes('');
    $('turn-help').hidden = true;
    pick('move');
    changed({ instant: true });
    showPicture(null);
    if (image) usePicture(image);
  }

  return { open };
}
