// Part 3. 128 parts -> coloured ASCII -> 128 games, and Part 4. the games -> photo.
const { cropSquare } = require('./resize');
const { PARTS, COLS, PART_W, PART_H, joinParts } = require('./split');
const { toAscii, toPixels } = require('./ascii');
const { packPart, unpackPart, checkSum } = require('./pack');
const { toGame, fromGame } = require('./moves');
const { checkPassword, lockParts, isLocked, saltOf, unlockParts, shuffled } = require('./lock');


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

// The headers say nothing about the photo: no name, no size and no place in the picture.
function pgn(sans, number) {
  const lines = []; let line = '';
  const word = t => { if (line.length + t.length + 1 > 80) { lines.push(line); line = t; } else line += (line ? ' ' : '') + t; };
  sans.forEach((s, k) => { if (k % 2 === 0) word(k / 2 + 1 + '.'); word(s); });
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
async function partsToGames(parts, w, h, password, target, run) {
  checkPassword(password);
  const { drawn, score } = await run(scaled(drawParts(parts, w, h, target), 0, .8));
  const locked = await lockParts(drawn.map(d => d.bytes), password), numbers = shuffled(PARTS);
  return run((function* () {
    const files = [], moves = [];
    for (let i = 0; i < PARTS; i++) {
      const sans = toGame(locked[i]);
      moves.push(Math.ceil(sans.length / 2));
      files.push({ name: fileName(numbers[i]), text: pgn(sans, numbers[i]) });
      yield .8 + .2 * (i + 1) / PARTS;
    }
    return { files, moves, score, ascii: drawn.map(d => d.ascii) };
  })());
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
  const parts = Array(PARTS).fill(null);
  for (const f of found) {
    if (f.w !== w || f.h !== h) { bad(f, 'It belongs to a different photo.'); continue; }
    parts[f.part] = toPixels(f.ascii);
  }
  const missing = parts.flatMap((p, i) => p ? [] : [i]);
  // Names of the games that are not there. A locked game's name does not tell its part, so there the names are compared.
  const names = new Set(files.map(f => f.name.toLowerCase())), gone = Array.from({ length: PARTS }, (_, i) => fileName(i)).filter(n => !names.has(n));
  const lost = !sealed ? missing.map(fileName) : gone.length <= missing.length ? gone : [];
  return { w, h, px: cropSquare({ w, h, px: joinParts(parts) }), missing, lost, damaged, sealed };
}

module.exports = { partsToGames, gamesToPhoto, byName, checkPassword };
