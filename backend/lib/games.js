// Part 3. 128 parts -> coloured ASCII -> 128 games, and Part 4. the games -> photo.
const { cropSquare } = require('./resize');
const { PARTS, COLS, PART_W, PART_H, joinParts } = require('./split');
const { toAscii, toPixels } = require('./ascii');
const { packPart, unpackPart } = require('./pack');
const { toGame, fromGame } = require('./moves');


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

// The ways a part can be drawn: [pixels per character, colour step]. Smooth parts do well with one
// character per 4 pixels and coarse colours; detailed parts need one per pixel or finer colours.
const WAYS = [[4, 1], [4, 2], [4, 3], [4, 4], [4, 6], [4, 8], [4, 11], [4, 15], [4, 20], [4, 27], [4, 32],
  [1, 1], [1, 3], [1, 5], [1, 7], [1, 9], [1, 12], [1, 16], [1, 21], [1, 27], [1, 32]];

// Draw all parts so that the whole photo scores at least `target` with as few bytes as possible.
// Every part is tried every way; then one exchange rate between bytes and likeness is applied to all.
function* drawParts(parts, w, h, target) {
  const square = joinParts(parts), tries = [];
  for (const [per, step] of WAYS) {
    const drawn = [];
    for (let i = 0; i < PARTS; i++) {
      const ascii = toAscii(PART_W, PART_H, parts[i], per, step);
      drawn.push({ ascii, bytes: packPart(ascii, i, w, h), px: toPixels(ascii) });
      if (i % 16 === 15) yield (tries.length + (i + 1) / PARTS) / WAYS.length;
    }
    const { sum } = likeness(w, h, square, joinParts(drawn.map(d => d.px)));
    drawn.forEach((d, i) => { d.good = sum[i]; });
    tries.push(drawn);
  }
  const pick = rate => parts.map((_, i) => tries.reduce((best, t) => {
    const cost = t[i].bytes.length - rate * t[i].good; return !best || cost < best.cost ? { ...t[i], cost } : best;
  }, null));
  let lo = 0, hi = 1, best = null;
  const score = p => likeness(w, h, square, joinParts(p.map(d => d.px))).score;
  for (;;) { best = pick(hi); if (score(best) >= target || hi > 1e6) break; hi *= 4; }
  for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2, p = pick(mid); if (score(p) >= target) { best = p; hi = mid; } else lo = mid; }
  return { drawn: best, score: score(best) };
}

function pgn(sans, part, w, h, title) {
  const lines = []; let line = '';
  const word = t => { if (line.length + t.length + 1 > 80) { lines.push(line); line = t; } else line += (line ? ' ' : '') + t; };
  sans.forEach((s, k) => { if (k % 2 === 0) word(k / 2 + 1 + '.'); word(s); });
  word('*'); lines.push(line);                    // '*' marks a game without a result
  const tags = { Event: title.replace(/["\\]/g, "'"), Site: '?', Date: '????.??.??', Round: part + 1, White: '?', Black: '?', Result: '*', PhotoWidth: w, PhotoHeight: h };
  return Object.entries(tags).map(([k, v]) => `[${k} "${v}"]\n`).join('') + '\n' + lines.join('\n') + '\n';
}
function readPgn(text) {
  const body = text.replace(/^\s*\[.*\]\s*$/gm, ' ').replace(/\{[^}]*\}/g, ' ');
  const sans = body.split(/\s+/).map(t => t.replace(/^\d+\.+/, '')).filter(t => t && !/^(\*|1-0|0-1|1\/2-1\/2|\d+|\$\d+)$/.test(t));
  if (!sans.length) throw new Error('There are no chess moves in it.');
  return sans;
}
const fileName = part => String(part + 1).padStart(3, '0') + '.pgn';

// Part 3 as a whole. Returns the files of the folder, [{ name, text }], and what was measured.
function* partsToGames(parts, w, h, title, target = .95) {
  const { drawn, score } = yield* (function* () { const g = drawParts(parts, w, h, target); for (;;) { const s = g.next(); if (s.done) return s.value; yield s.value * .8; } })();
  const files = [], moves = [];
  for (let i = 0; i < PARTS; i++) {
    const sans = toGame(drawn[i].bytes);
    moves.push(Math.ceil(sans.length / 2));
    files.push({ name: fileName(i), text: pgn(sans, i, w, h, title) });
    yield .8 + .2 * (i + 1) / PARTS;
  }
  return { files, moves, score, ascii: drawn.map(d => d.ascii) };
}

// Part 4 as a whole. The games may come in any order; each one knows its own place.
function* gamesToPhoto(files) {
  const found = [], damaged = [];
  for (const [i, f] of files.entries()) {
    try { found.push({ name: f.name, ...unpackPart(fromGame(readPgn(f.text))) }); } catch (e) { damaged.push({ name: f.name, why: e.message }); }
    yield (i + 1) / files.length;
  }
  if (!found.length) throw new Error('No part of a photo could be read from these files.');
  const votes = {}; for (const f of found) votes[[f.w, f.h]] = (votes[[f.w, f.h]] || 0) + 1;
  const [w, h] = Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0].split(',').map(Number);
  const parts = Array(PARTS).fill(null), ascii = Array(PARTS).fill(null);
  for (const f of found) {
    if (f.w !== w || f.h !== h) { damaged.push({ name: f.name, why: 'It belongs to a different photo.' }); continue; }
    ascii[f.part] = f.ascii; parts[f.part] = toPixels(f.ascii);
  }
  const missing = parts.flatMap((p, i) => p ? [] : [i]);
  return { w, h, px: cropSquare({ w, h, px: joinParts(parts) }), square: joinParts(parts), ascii, missing, damaged };
}

module.exports = { partsToGames, gamesToPhoto, fileName };
