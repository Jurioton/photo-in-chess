// Part 3. 128 parts -> coloured ASCII -> 128 games, and Part 4. the games -> photo.
const { cropSquare } = require('./resize');
const { PARTS, COLS, PART_W, PART_H, joinParts } = require('./split');
const { toAscii, toPixels } = require('./ascii');
const { packPart, packWaves, unpackPart, checkSum } = require('./pack');
const { wavePlanes, stepFor, smoothEdges } = require('./waves');
const { toGame, fromGame } = require('./moves');
const { checkPassword, makeLock, isLocked, saltOf, unlockParts, shuffled, LOCK } = require('./lock');

// Structural similarity (SSIM), 1 = identical: the mean over red, green and blue, in 7x7 windows. Only
// the photo is scored, never the black border. Returns the total and window count for each part.
function likeness(w, h, a, b) {                   // a and b are 512x512
  const N = Math.min(7, w, h), x0 = (512 - w) >> 1, y0 = (512 - h) >> 1, S = w + 1;
  const sum = new Float64Array(PARTS), count = new Float64Array(PARTS), T = Array.from({ length: 5 }, () => new Float64Array(S * (h + 1)));
  const k = N > 1 ? N * N / (N * N - 1) : 1;
  for (let c = 0; c < 3; c++) {
    for (let y = 0; y < h; y++) {
      let r0 = 0, r1 = 0, r2 = 0, r3 = 0, r4 = 0;
      for (let x = 0; x < w; x++) {
        const i = 3 * ((y0 + y) * 512 + x0 + x) + c, p = a[i], q = b[i], o = (y + 1) * S + x + 1;
        T[0][o] = T[0][o - S] + (r0 += p); T[1][o] = T[1][o - S] + (r1 += q);
        T[2][o] = T[2][o - S] + (r2 += p * p); T[3][o] = T[3][o - S] + (r3 += q * q); T[4][o] = T[4][o - S] + (r4 += p * q);
      }
    }
    for (let y = 0; y + N <= h; y++) for (let x = 0; x + N <= w; x++) {
      const i = y * S + x, j = i + N * S, m = t => (t[j + N] - t[j] - t[i + N] + t[i]) / (N * N);
      const A = m(T[0]), B = m(T[1]), va = k * (m(T[2]) - A * A), vb = k * (m(T[3]) - B * B), cov = k * (m(T[4]) - A * B);
      const v = (2 * A * B + 6.5025) * (2 * cov + 58.5225) / ((A * A + B * B + 6.5025) * (va + vb + 58.5225));
      // A window can lie across parts, so each of its corners gives a quarter to the part it is in.
      for (const cy of [y0 + y, y0 + y + N - 1]) for (const cx of [x0 + x, x0 + x + N - 1]) {
        const part = (cy >> 5) * COLS + (cx >> 6);
        sum[part] += v / 4; count[part] += .25;
      }
    }
  }
  return { sum, count, score: sum.reduce((s, v) => s + v, 0) / count.reduce((s, v) => s + v, 0) };
}

// How calm the photo is around each 8x8 block: 1 / (2 x variance + 58.5), as in SSIM. An error of the same
// size costs that much more likeness in a calm place than in a busy one. Returns [part][block].
function calmness(w, h, px) {
  const x0 = (512 - w) >> 1, y0 = (512 - h) >> 1, S = w + 1, sum = new Float64Array(64 * 64), count = new Float64Array(64 * 64);
  for (let c = 0; c < 3; c++) {
    const one = new Float64Array(S * (h + 1)), two = new Float64Array(S * (h + 1));
    for (let y = 0; y < h; y++) for (let x = 0, a = 0, b = 0; x < w; x++) {
      const v = px[3 * ((y0 + y) * 512 + x0 + x) + c], o = (y + 1) * S + x + 1;
      one[o] = one[o - S] + (a += v); two[o] = two[o - S] + (b += v * v);
    }
    for (let y = 0; y + 7 <= h; y++) for (let x = 0; x + 7 <= w; x++) {
      const i = y * S + x, j = i + 7 * S, m = t => (t[j + 7] - t[j] - t[i + 7] + t[i]) / 49, mean = m(one);
      const calm = 1 / (2 * Math.max(0, m(two) - mean * mean) + 58.5);
      for (const cy of [0, 3, 6]) for (const cx of [0, 3, 6]) { const at = (y0 + y + cy >> 3) * 64 + (x0 + x + cx >> 3); sum[at] += calm; count[at]++; }
    }
  }
  return Array.from({ length: PARTS }, (_, i) => Array.from({ length: 32 }, (_, b) => {
    const at = ((i >> 3) * 4 + (b >> 3)) * 64 + (i & 7) * 8 + (b & 7);
    return count[at] > 50 ? sum[at] / count[at] : 1 / 4000;       // the black border needs no care
  }));
}

// The ways a part can be drawn. Plain: [pixels per character, colour step]. These are best for text and
// drawings. Waves: how coarse, from almost exact to rough. These are best for photos.
const PLAIN = [[4, 1], [4, 2], [4, 3], [4, 4], [4, 6], [4, 8], [4, 11], [4, 15], [4, 20], [4, 27], [4, 32],
  [1, 1], [1, 3], [1, 5], [1, 7], [1, 9], [1, 12], [1, 16], [1, 21], [1, 27], [1, 32]];
const COARSE = [.7, 1, 1.4, 2, 2.8, 4, 5.6, 8, 12, 18, 30];

// Letters in a game that stores n bytes: [n, with move numbers, without], measured on random bytes.
// LONGEST is about the most that one game can hold: later on there are too few pieces left to choose from.
const LONGEST = 2800, NUMBERED = 1, BARE = 2;
const LETTERS = [[50, 487, 328], [100, 1011, 679], [200, 2199, 1418], [300, 3380, 2150], [500, 5742, 3615], [700, 8200, 5143],
  [1000, 11914, 7453], [1250, 15102, 9341], [1600, 19958, 12150], [2000, 26699, 16024], [2500, 39442, 23275], [3000, 47540, 27911]];
const lettersFor = (n, col) => {
  const j = Math.max(1, LETTERS.findIndex(l => l[0] >= n)), [a, b] = [LETTERS[j - 1], LETTERS[j]];
  return a[col] + (b[col] - a[col]) * (n - a[0]) / (b[0] - a[0]);
};

// Draw all parts, either with a likeness of at least `goal` in as little space as possible, or, if `goal` is
// 'size', as well as possible in the usual space. The usual space is what the first version of this app
// needed for 95%: plain ASCII only, and move numbers in the games.
// Every part is tried every way; then one exchange rate between space and likeness is applied to all.
function* drawParts(parts, w, h, goal) {
  const square = joinParts(parts), calm = calmness(w, h, square), planes = parts.map(wavePlanes), tries = [];
  const paint = list => smoothEdges(joinParts(list.map(d => toPixels(d.ascii))), list.map(d => d.steps));
  for (const way of [...PLAIN, ...COARSE]) {
    const drawn = [];
    for (let i = 0; i < PARTS; i++) {
      if (Array.isArray(way)) { const ascii = toAscii(PART_W, PART_H, parts[i], ...way); drawn.push({ ascii, bytes: packPart(ascii, i, w, h) }); }
      else drawn.push(packWaves(planes[i], calm[i].map(c => stepFor(way, c)), i, w, h));
      if (i % 16 === 15) yield (tries.length + (i + 1) / PARTS) / (PLAIN.length + COARSE.length);
    }
    const { sum } = likeness(w, h, square, paint(drawn));
    drawn.forEach((d, i) => { d.good = sum[i]; d.size = d.bytes.length + LOCK; });
    tries.push(drawn);
  }
  const fits = d => d.size <= LONGEST, space = (list, col) => list.reduce((s, d) => s + lettersFor(d.size, col), 0);
  const score = list => likeness(w, h, square, paint(list)).score;
  // The cheapest choice that is good enough, and the best one before that.
  function search(ways, col, enough) {
    const pick = rate => parts.map((_, i) => {
      let best = null, least = Infinity;
      for (const t of ways) { const d = t[i], cost = lettersFor(d.size, col) - rate * d.good; if (fits(d) && cost < least) { best = d; least = cost; } }
      return best;
    });
    let lo = 0, hi = 4, under = pick(0), over;
    for (;;) { over = pick(hi); if (enough(over) || hi > 1e7) break; lo = hi; under = over; hi *= 4; }
    for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2, list = pick(mid); if (enough(list)) { over = list; hi = mid; } else { under = list; lo = mid; } }
    return { under, over };
  }
  let drawn;
  if (goal === 'size') {
    const first = search(tries.slice(0, PLAIN.length), NUMBERED, list => score(list) >= .95).over;
    const usual = space(first, NUMBERED) * .985;  // a little less, because the length of a game varies
    drawn = search(tries, BARE, list => space(list, BARE) > usual).under;
  } else drawn = search(tries, BARE, list => score(list) >= goal).over;
  return { drawn, score: score(drawn) };
}

// The headers say nothing about the photo: no name, no size and no place in the picture.
function pgn(sans, number) {
  const lines = []; let line = '';
  const word = t => { if (line.length + t.length + 1 > 80) { lines.push(line); line = t; } else line += (line ? ' ' : '') + t; };
  sans.forEach(word);                             // no move numbers: they are optional, and a third of the file
  word('*'); lines.push(line);                    // '*' marks a game without a result
  const tags = { Event: '?', Site: '?', Date: '????.??.??', Round: number + 1, White: '?', Black: '?', Result: '*' };
  return Object.entries(tags).map(([k, v]) => `[${k} "${v}"]\n`).join('') + '\n' + lines.join('\n') + '\n';
}
function readPgn(text) {
  const body = text.replace(/^\s*\[.*\]\s*$/gm, ' ').replace(/\{[^}]*\}/g, ' ');
  const sans = body.split(/\s+/).map(t => t.replace(/^\d+\.+/, '')).filter(t => t && !/^(\*|1-0|0-1|1\/2-1\/2|\d+|\$\d+)$/.test(t));
  if (!sans.length) throw new Error('There are no chess moves in it.');
  return sans;
}
const fileName = number => String(number + 1).padStart(3, '0') + '.pgn';
function* scaled(gen, from, to) {                 // the same work, with its progress moved to from..to
  for (;;) { const s = gen.next(); if (s.done) return s.value; yield from + (to - from) * s.value; }
}

// Part 3 as a whole. `run` carries out a generator in slices. Returns one entry per part, in the order of
// the parts, and what was measured. The file numbers are shuffled, because the length of a game shows how
// much detail its part has: in order, the lengths alone would draw a rough outline of the photo.
async function partsToGames(parts, w, h, password, goal, run) {
  checkPassword(password);
  const { drawn, score } = await run(scaled(drawParts(parts, w, h, goal), 0, .8));
  const lock = await makeLock(password), numbers = shuffled(PARTS), games = Array(PARTS).fill(null);
  // Now and then a game with a lot to store loses its pieces too early. Locking the part again gives other moves.
  for (let round = 0; games.includes(null); round++) {
    if (round === 20) throw new Error('A part has too much detail for one game.');
    const todo = games.flatMap((g, i) => g ? [] : [i]), locked = await lock(todo.map(i => drawn[i].bytes));
    await run((function* () {
      for (const [k, i] of todo.entries()) { games[i] = toGame(locked[k]); yield 1 - .2 * (todo.length - k - 1) / PARTS; }
    })());
  }
  return {
    files: games.map((sans, i) => ({ name: fileName(numbers[i]), text: pgn(sans, numbers[i]) })),
    moves: games.map(sans => Math.ceil(sans.length / 2)), score, ascii: drawn.map(d => d.ascii),
  };
}
// The games in the order of their file names, so that a saved folder does not give away the order of the parts.
const byName = files => [...files].sort((a, b) => a.name < b.name ? -1 : 1);

// Part 4 as a whole. The games may come in any order; each one knows its own place.
// Returns { locked: 'ask' } if a password is needed, and { locked: 'wrong' } if the given one is wrong.
// Games made before there were passwords open without one.
async function gamesToPhoto(files, password, run) {
  const damaged = [], bad = (f, why) => { damaged.push({ name: f.name, why }); };
  let read = await run((function* () {
    const out = [];
    for (const [i, f] of files.entries()) {
      try {
        const bytes = fromGame(readPgn(f.text)), locked = isLocked(bytes);
        checkSum(bytes);
        out.push({ name: f.name, bytes, locked });
        if (locked && !password) return null;
      } catch (e) { bad(f, e.message); }
      yield .7 * (i + 1) / files.length;
    }
    return out;
  })());
  if (!read) return { locked: 'ask' };

  const sealed = read.some(f => f.locked);
  if (sealed) {
    const groups = {};                            // one folder has one salt; the largest group is the photo
    for (const f of read) if (f.locked) (groups[saltOf(f.bytes)] ||= []).push(f);
    const mine = Object.values(groups).reduce((a, b) => b.length > a.length ? b : a);
    for (const f of read) if (!mine.includes(f)) bad(f, 'It belongs to a different folder of games.');
    const open = await unlockParts(mine.map(f => f.bytes), password);
    if (!open.some(Boolean)) return { locked: 'wrong' };
    read = mine.flatMap((f, i) => { if (open[i]) return [{ ...f, bytes: open[i] }]; bad(f, 'The moves were changed.'); return []; });
  }

  const found = await run((function* () {
    const out = [];
    for (const [i, f] of read.entries()) {
      try { out.push({ name: f.name, ...unpackPart(f.bytes) }); } catch (e) { bad(f, e.message); }
      yield .7 + .3 * (i + 1) / read.length;
    }
    return out;
  })());
  if (!found.length) throw new Error('No part of a photo could be read from these files.');
  const votes = {}; for (const f of found) votes[[f.w, f.h]] = (votes[[f.w, f.h]] || 0) + 1;
  const [w, h] = Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0].split(',').map(Number);
  const parts = Array(PARTS).fill(null), steps = Array(PARTS).fill(null);
  for (const f of found) {
    if (f.w !== w || f.h !== h) { bad(f, 'It belongs to a different photo.'); continue; }
    parts[f.part] = toPixels(f.ascii); steps[f.part] = f.steps;
  }
  const missing = parts.flatMap((p, i) => p ? [] : [i]);
  // Names of the games that are not there. A locked game's name does not tell its part, so there the names are compared.
  const names = new Set(files.map(f => f.name.toLowerCase())), gone = Array.from({ length: PARTS }, (_, i) => fileName(i)).filter(n => !names.has(n));
  const lost = !sealed ? missing.map(fileName) : gone.length <= missing.length ? gone : [];
  return { w, h, px: cropSquare({ w, h, px: smoothEdges(joinParts(parts), steps) }), missing, lost, damaged, sealed };
}

module.exports = { calmness, partsToGames, gamesToPhoto, byName, checkPassword };
