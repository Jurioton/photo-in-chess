// Coloured ASCII with one character per pixel, stored the way JPEG does it, but tighter.
// The part is cut into blocks of 8x8 pixels. Each block is guessed from the blocks beside it, and what the
// guess misses is described as a sum of 64 wave patterns (a DCT), for brightness and two colour planes.
// Only the rounded strengths of the patterns are stored. Coarser rounding needs fewer chess moves.
//
// Reading only works if it repeats the exact sums of writing, also in another browser. So the tables made
// with Math functions are rounded, and everything after them is only + - * /, which is the same everywhere.
const { PART_W, PART_H } = require('./split');
const { WAVE_ODDS } = require('./waveodds');

const W = PART_W, H = PART_H, COLS = W / 8, ROWS = H / 8, BLOCKS = COLS * ROWS;
// How coarsely a block is rounded: 64 step sizes, three to a doubling. Colour is stored a little more
// coarsely than brightness, because the eye notices it less.
const STEPS = Array.from({ length: 64 }, (_, i) => Math.round(2 ** (i / 3) * 256) / 512), COLOUR = 1.2;

// --- The wave patterns.
const WAVE = Float64Array.from({ length: 64 }, (_, i) => {
  const u = i >> 3, x = i & 7;
  return Math.round((u ? .5 : Math.sqrt(1 / 8)) * Math.cos((2 * x + 1) * u * Math.PI / 16) * 65536) / 65536;
});
const mid = new Float64Array(64);
function toWaves(src, out) {
  for (let y = 0; y < 8; y++) for (let u = 0; u < 8; u++) { let s = 0; for (let x = 0; x < 8; x++) s += WAVE[u * 8 + x] * src[y * 8 + x]; mid[y * 8 + u] = s; }
  for (let u = 0; u < 8; u++) for (let v = 0; v < 8; v++) { let s = 0; for (let y = 0; y < 8; y++) s += WAVE[v * 8 + y] * mid[y * 8 + u]; out[v * 8 + u] = s; }
}
function fromWaves(src, out) {
  for (let v = 0; v < 8; v++) for (let x = 0; x < 8; x++) { let s = 0; for (let u = 0; u < 8; u++) s += WAVE[u * 8 + x] * src[v * 8 + u]; mid[v * 8 + x] = s; }
  for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) { let s = 0; for (let v = 0; v < 8; v++) s += WAVE[v * 8 + y] * mid[v * 8 + x]; out[y * 8 + x] = s; }
}
// From the broadest pattern to the finest, in zigzags.
const ORDER = Array.from({ length: 64 }, (_, i) => i).sort((p, q) => {
  const s = (p >> 3) + (p & 7), t = (q >> 3) + (q & 7);
  return s - t || (s & 1 ? (p >> 3) - (q >> 3) : (q >> 3) - (p >> 3));
});

// --- Colours <-> brightness and two colour planes.
function wavePlanes(rgb) {
  const planes = [0, 1, 2].map(() => new Float64Array(W * H));
  for (let i = 0; i < W * H; i++) {
    const r = rgb[3 * i], g = rgb[3 * i + 1], b = rgb[3 * i + 2], y = .299 * r + .587 * g + .114 * b;
    planes[0][i] = y - 128; planes[1][i] = (b - y) / 1.772; planes[2][i] = (r - y) / 1.402;
  }
  return planes;
}
const byte = v => v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
function fromPlanes([Y, B, R]) {
  const rgb = new Uint8Array(W * H * 3);
  for (let i = 0; i < W * H; i++) {
    const y = Y[i] + 128;
    rgb[3 * i] = byte(y + 1.402 * R[i]); rgb[3 * i + 1] = byte(y - .344136 * B[i] - .714136 * R[i]); rgb[3 * i + 2] = byte(y + 1.772 * B[i]);
  }
  return rgb;
}

// --- Odds. Three guesses for each bit, from different surroundings, are blended into one, and both the
// guesses and the blend learn as they go.
// STRETCH turns odds into a scale where they can be added up, SQUASH turns the sum back.
const SQUASH = Float64Array.from({ length: 4096 }, (_, i) => Math.max(24, Math.min(65512, Math.round(65536 / (1 + Math.exp((2048 - i) / 256))))));
const STRETCH = Float64Array.from({ length: 4096 }, (_, i) => Math.round(Math.log((i + .5) / (4095.5 - i)) * 256));
// Where each kind of odds starts in the table.
const NEAR = 0, PLACE = NEAR + 3 * 12 * 10 * 16, BOTH = PLACE + 3 * 64 * 8 * 16, LAST = BOTH + 3 * 10 * 6 * 6 * 16,
  STEP = LAST + 2 * 10 * 128, GUESS = STEP + 4 * 64, SIZE = GUESS + 25 * 8, BLENDS = 3 * 16 * 4 * 3;

class Odds {
  constructor() { this.p = START.p.slice(); this.blend = START.blend.slice(); }
  learn(i, bit) { this.p[i] = Math.max(32, Math.min(65503, Math.round(this.p[i] + ((bit ? 65535 : 0) - this.p[i]) / 40))); }
  one(coder, bit, i) { bit = coder.code(bit, this.p[i]); this.learn(i, bit); return bit; }
  mixed(coder, bit, a, b, c, at) {
    const { p, blend } = this, s = STRETCH[p[a] >> 4], t = STRETCH[p[b] >> 4], u = STRETCH[p[c] >> 4];
    const odds = SQUASH[2048 + Math.max(-2047, Math.min(2047, Math.round(blend[at] * s + blend[at + 1] * t + blend[at + 2] * u)))];
    bit = coder.code(bit, odds);
    const miss = ((bit ? 65536 : 0) - odds) * this.rate;
    blend[at] += miss * s; blend[at + 1] += miss * t; blend[at + 2] += miss * u;
    this.learn(a, bit); this.learn(b, bit); this.learn(c, bit);
    return bit;
  }
}
Odds.prototype.rate = 1 / 2 ** 29;
// The starting odds were learned from sample photos (see waveodds.js). '!' and a letter stand for a run of
// places that never came up.
const START = (() => {
  const p = new Float64Array(SIZE).fill(32768), blend = new Float64Array(BLENDS).fill(.4), { odds, blends } = WAVE_ODDS;
  for (let i = 0, at = 0; i < odds.length; i++) {
    if (odds[i] === '!') at += odds.charCodeAt(++i) - 34; else p[at++] = SQUASH[2048 + (odds.charCodeAt(i) - 80) * 45];
  }
  blends.forEach((v, i) => { blend[i] = v / 1000; });
  return { p, blend };
})();

// --- The strengths of one block in one plane: where the last one is, then backwards to the first.
// Groups for sizes, so that similar surroundings share their odds.
const group = limits => { const t = Uint8Array.from({ length: 64 }, (_, v) => limits.filter(l => v >= l).length); return v => t[v > 63 ? 63 : v]; };
const nearGroup = group([1, 2, 3, 4, 6, 8, 11, 15, 21, 31, 46]), sideGroup = group([1, 2, 3, 5, 8, 13, 25]);
const lightGroup = group([1, 2, 3, 4, 7]), placeGroup = group([1, 3, 6, 10, 15, 21, 28, 36, 48]), lastGroup = v => v < 1 ? 0 : v < 4 ? 1 : v < 9 ? 2 : v < 16 ? 3 : v < 26 ? 4 : v < 40 ? 5 : v < 60 ? 6 : v < 85 ? 7 : v < 110 ? 8 : 9;
const bad = () => { throw new Error('These moves do not hold a picture made by this tool.'); };

// `side` is what the blocks to the left and above suggest for each pattern, `light` the sizes in brightness.
function walkBlock(coder, odds, plane, q, last, lastAt, side, light) {
  const { writing } = coder;
  let node = 1;
  for (let j = 6; j >= 0; j--) node = node * 2 + odds.one(coder, last >> j & 1, lastAt + node);
  last = node - 128;
  if (last > 64) bad();
  for (let k = last - 1; k >= 0; k--) {
    const at = ORDER[k], u = at & 7, v = at >> 3, size = i => Math.abs(q[i]);
    const near = nearGroup(2 * ((u < 7 ? size(at + 1) : 0) + (v < 7 ? size(at + 8) : 0)) + (u < 7 && v < 7 ? size(at + 9) : 0) + (u < 6 ? size(at + 2) : 0) + (v < 6 ? size(at + 16) : 0));
    const beside = sideGroup(side[at]), place = placeGroup(k), quarter = Math.min(3, place >> 1);
    const a = NEAR + ((plane * 12 + near) * 10 + place) * 16, b = PLACE + ((plane * 64 + k) * 8 + beside) * 16;
    const c = BOTH + (((plane * 10 + Math.min(9, near)) * 6 + Math.min(5, beside)) * 6 + (plane ? lightGroup(light[at]) : place >> 1)) * 16;
    const want = writing ? size(at) : 0;
    let n = k === last - 1 ? 1 : 0;               // the last one is never 0
    while (n < 15 && odds.mixed(coder, n < want ? 1 : 0, a + n, b + n, c + n, ((plane * 16 + n) * 4 + quarter) * 3)) n++;
    if (n === 15) {                               // rare: a large one, as a bit length and its bits
      const rest = want - 14, bits = writing ? 32 - Math.clz32(rest) : 0;
      let len = 1, r = 1;
      while (coder.code(len < bits ? 1 : 0, 32768)) if (++len > 16) bad();
      for (let j = len - 2; j >= 0; j--) r = r * 2 + coder.code(rest >> j & 1, 32768);
      n = 14 + r;
    }
    if (n) { const minus = coder.code(q[at] < 0 ? 1 : 0, 32768); q[at] = minus ? -n : n; }
  }
  return last;
}

// --- Guessing a block from the pixels to its left and above: 0 their average, 1 straight down,
// 2 straight across, 3 a smooth slope, 4 left + above - corner.
const GUESSES = 5, up = new Float64Array(8), left = new Float64Array(8);
function guess(way, px, bx, by, out) {
  if (!bx && !by) return out.fill(0);
  const at = by * 8 * W + bx * 8;
  for (let i = 0; i < 8; i++) { up[i] = px[by ? at - W + i : at - 1]; left[i] = px[bx ? at + i * W - 1 : at - W]; }
  const corner = px[bx && by ? at - W - 1 : bx ? at - 1 : at - W];
  if (way === 0) {
    let s = 0; for (let i = 0; i < 8; i++) s += (by ? up[i] : 0) + (bx ? left[i] : 0);
    return out.fill(s / (bx && by ? 16 : 8));
  }
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const U = up[x], L = left[y];
    out[y * 8 + x] = way === 1 ? U : way === 2 ? L
      : way === 3 ? ((7 - x) * L + (x + 1) * up[7] + (7 - y) * U + (y + 1) * left[7]) / 16
      : Math.max(Math.min(U, L, corner), Math.min(Math.max(U, L, corner), U + L - corner));
  }
  return out;
}

// Walks the part once. When writing, `source` has the planes and `steps` a step number for each block.
// Both ways it returns the colours as they will be read back, and the step numbers.
function walkWaves(coder, source, steps, odds = new Odds()) {
  const { writing } = coder, make = (n, f) => Array.from({ length: n }, f);
  const px = make(3, () => new Float64Array(W * H)), step = new Uint8Array(BLOCKS), ways = new Uint8Array(BLOCKS);
  const lasts = make(3, () => new Uint8Array(BLOCKS)), sizes = make(3, () => make(BLOCKS, () => new Float64Array(64)));
  const flat = new Float64Array(64), side = new Float64Array(64), sum = new Float64Array(64);
  const whole = make(3, () => new Float64Array(64)), miss = make(3, () => new Float64Array(64)), best = make(3, () => new Float64Array(64));

  for (let i = 0; i < BLOCKS; i++) {
    const bx = i % COLS, by = (i - bx) / COLS, L = bx ? i - 1 : i - COLS, U = by ? i - COLS : L;   // the blocks beside it

    // The step: the first as it is, the others as the difference from their neighbours.
    if (!i) for (let j = 5; j >= 0; j--) step[0] = step[0] * 2 + coder.code(writing ? steps[0] >> j & 1 : 0, 32768);
    else {
      const usual = step[L] + step[U] + 1 >> 1, at = STEP + Math.min(3, Math.abs(step[L] - step[U]) >> 1) * 64, d = writing ? steps[i] - usual : 0;
      let v = usual;
      if (odds.one(coder, d ? 1 : 0, at)) {
        const minus = odds.one(coder, d < 0 ? 1 : 0, at + 1);
        let n = 1; while (n < 63 && odds.one(coder, n < Math.abs(d) ? 1 : 0, at + 1 + Math.min(n, 40))) n++;
        v += minus ? -n : n;
      }
      if (v < 0 || v > 63) bad();
      step[i] = v;
    }
    const size = STEPS[step[i]], stepOf = c => c ? size * COLOUR : size;

    // The guess: the one that leaves the least to store.
    let way = 0;
    if (writing) {
      for (let c = 0; c < 3; c++) {
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) sum[y * 8 + x] = source[c][(by * 8 + y) * W + bx * 8 + x];
        toWaves(sum, whole[c]);
      }
      let least = Infinity;
      for (let k = 0; k < (i ? GUESSES : 1); k++) {
        let cost = k ? 1.5 : 0;
        for (let c = 0; c < 3 && cost < least; c++) {
          toWaves(guess(k, px[c], bx, by, sum), miss[c]);
          for (let j = 0; j < 64; j++) { miss[c][j] = whole[c][j] - miss[c][j]; const a = Math.abs(miss[c][j]) / stepOf(c); cost += a > .5 ? 1.5 + 2 * Math.log2(a + .5) : .8 * a * a; }
        }
        if (cost < least) { least = cost; way = k; for (let c = 0; c < 3; c++) best[c].set(miss[c]); }
      }
    }
    if (i) {
      const at = GUESS + (ways[L] * 5 + ways[U]) * 8;
      let node = 1; for (let j = 2; j >= 0; j--) node = node * 2 + odds.one(coder, way >> j & 1, at + node);
      way = node - 8;
      if (way >= GUESSES) bad();
    }
    ways[i] = way;

    for (let c = 0; c < 3; c++) {
      const q = new Int32Array(64), s = stepOf(c);
      let last = 0;
      if (writing) for (let k = 0; k < 64; k++) {
        // Rounds down a little more often than up, because small strengths cost more than they add.
        const at = ORDER[k], a = Math.abs(best[c][at]) / s, n = Math.floor(a + (k ? a < 1.5 ? .3 : .4 : .5));
        if (n) { q[at] = best[c][at] < 0 ? -n : n; last = k + 1; }
      }
      if (i) for (let j = 0; j < 64; j++) side[j] = Math.round(sizes[c][L][j] * STEPS[step[L]] / size) + Math.round(sizes[c][U][j] * STEPS[step[U]] / size) >> 1;
      const beside = i ? lasts[c][L] + lasts[c][U] : c ? 2 * lasts[c - 1][i] : 40;
      const lastAt = LAST + ((c ? 10 : 0) + lastGroup(c ? (beside + 2 * lasts[c - 1][i]) / 2 : beside)) * 128;
      lasts[c][i] = walkBlock(coder, odds, c, q, last, lastAt, side, c ? sizes[c - 1][i] : flat);

      const own = sizes[c][i], abs = j => Math.abs(q[j]);
      for (let j = 0; j < 64; j++) {
        const u = j & 7, v = j >> 3;
        own[j] = 2 * abs(j) + (u < 7 ? abs(j + 1) : 0) + (v < 7 ? abs(j + 8) : 0) + (u ? abs(j - 1) : 0) + (v ? abs(j - 8) : 0);
        sum[j] = q[j] * s;
      }
      fromWaves(sum, miss[c]); guess(way, px[c], bx, by, sum);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) px[c][(by * 8 + y) * W + bx * 8 + x] = Math.max(-160, Math.min(160, sum[y * 8 + x] + miss[c][y * 8 + x]));
    }
  }
  return { rgb: fromPlanes(px), steps: step };
}

// The step number for a block. `calm` is high where the photo is smooth, so that errors would show there,
// and such blocks get finer steps. `coarse` sets the level for the whole photo.
const stepFor = (coarse, calm) => Math.max(0, Math.min(63, Math.round(3 * Math.log2(2 * coarse / Math.sqrt(58.5 * calm)))));

// --- Softens the edges between blocks in the whole 512x512 picture. An edge is only touched if the jump is
// small enough to come from rounding, so real edges stay sharp. Parts not stored as waves (null) are left alone.
function smoothEdges(square, steps) {
  const S = 512, soft = Uint8Array.from(square);
  const at = (x, y) => { const s = steps[(y >> 5) * 8 + (x >> 6)]; return s ? STEPS[s[(y >> 3 & 3) * 8 + (x >> 3 & 7)]] : 0; };
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const px = Uint8Array.from(soft), d = 3 * (dy * S + dx);
    for (let y = 8 * dy; y < S; y += dy ? 8 : 1) for (let x = 8 * dx; x < S; x += dx ? 8 : 1) {
      const a = at(x - dx, y - dy), b = at(x, y), most = (a + b) / 4;
      if (!a || !b) continue;
      for (let c = 0; c < 3; c++) {
        const i = 3 * (y * S + x) + c, jump = px[i] - px[i - d];
        if (Math.abs(jump) > 2 * most || Math.abs(px[i] - px[i + d]) > most || Math.abs(px[i - d] - px[i - 2 * d]) > most) continue;
        soft[i] = Math.round(px[i] - jump * .25); soft[i - d] = Math.round(px[i - d] + jump * .25);
        soft[i + d] = byte(px[i + d] - jump * .1); soft[i - 2 * d] = byte(px[i - 2 * d] + jump * .1);
      }
    }
  }
  return soft;
}
module.exports = { wavePlanes, walkWaves, stepFor, smoothEdges, Odds, SIZE, BLENDS };
