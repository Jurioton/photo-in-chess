// Coloured ASCII <-> bytes, without loss.
// Each colour is predicted from its neighbours and only the error is stored,
// through an adaptive binary range coder. With 4 pixels per character the
// characters are stored too; with 1 the character follows from the colour.
// Colours can also be stored as waves, which takes less space in most photos: see waves.js.
const { PART_W, PART_H } = require('./split');
const { ODDS } = require('./odds');
const { walkWaves } = require('./waves');
const { onePerPixel, pixelChars, fromPlanes, shapeOf, FLAT, SHAPES } = require('./ascii');

const learn = (bit, p, i) => { if (bit) p[i] += (65536 - p[i]) >> 5; else p[i] -= p[i] >> 5; };
class BitOut {
  constructor() { this.lo = 0; this.hi = 0xffffffff; this.out = []; this.writing = true; }
  put(bit, p, i) { bit = this.code(bit, p[i]); learn(bit, p, i); return bit; }
  code(bit, odds) {                            // odds of a 1, out of 65536; returns the bit, as BitIn does
    const mid = this.lo + Math.floor((this.hi - this.lo) / 65536) * odds;
    if (bit) this.hi = mid; else this.lo = mid + 1;
    while (((this.lo ^ this.hi) >>> 24) === 0) {
      this.out.push(this.hi >>> 24);
      this.lo = (this.lo << 8) >>> 0; this.hi = ((this.hi << 8) | 255) >>> 0;
    }
    return bit;
  }
  end() { this.out.push(this.hi >>> 24); return this.out; }   // missing bytes are read back as 0
}
class BitIn {
  constructor(src) { this.src = src; this.at = 0; this.lo = 0; this.hi = 0xffffffff; this.x = 0; this.writing = false; for (let i = 0; i < 4; i++) this.next(); }
  next() { this.x = ((this.x << 8) | (this.src[this.at++] ?? 0)) >>> 0; }
  put(_, p, i) { const bit = this.code(_, p[i]); learn(bit, p, i); return bit; }
  code(_, odds) {
    const mid = this.lo + Math.floor((this.hi - this.lo) / 65536) * odds, bit = this.x <= mid ? 1 : 0;
    if (bit) this.hi = mid; else this.lo = mid + 1;
    while (((this.lo ^ this.hi) >>> 24) === 0) {
      this.lo = (this.lo << 8) >>> 0; this.hi = ((this.hi << 8) | 255) >>> 0; this.next();
    }
    return bit;
  }
}

// Walks the colours once. With a BitOut it reads the planes; with a BitIn it fills them.
function walk(coder, w, h, plane, writing, probs) {
  const near = new Uint8Array(3 * w * h);     // size of the error already seen at each pixel
  for (let i = 0; i < w * h; i++) {
    const x = i % w, y = (i - x) / w;
    for (let c = 0; c < 3; c++) {
      const P = plane[c], E = c * w * h;
      const L = x ? P[i - 1] : y ? P[i - w] : 128, U = y ? P[i - w] : L, UL = x && y ? P[i - w - 1] : U, UR = y && x < w - 1 ? P[i - w + 1] : U;
      const lo = Math.min(L, U), hi = Math.max(L, U);
      const pred = UL >= hi ? lo : UL <= lo ? hi : L + U - UL;
      const busy = Math.abs(L - UL) + Math.abs(U - UL) + Math.abs(U - UR) + (x ? 2 * near[E + i - 1] : 0) + (y ? 2 * near[E + i - w] : 0)
        + (c ? 2 * near[i] : 0) + (c === 2 ? 2 * near[w * h + i] : 0);
      const p = probs[c][Math.min(11, busy ? Math.floor(Math.log2(busy) * 1.35) + 1 : 0)];
      // Error folded to 0, -1, 1, -2, ... then coded as a bit length followed by the low bits.
      let e = writing ? (P[i] - pred) << 24 >> 24 : 0, z = e < 0 ? -2 * e - 1 : 2 * e;
      let n = writing ? 32 - Math.clz32(z) : 0, k = 0;
      while (k < 8 && coder.put(k < n ? 1 : 0, p, k)) k++;
      n = k;
      let v = n ? 1 : 0;
      for (let j = n - 2; j >= 0; j--) {
        const slot = j === n - 2 ? 8 + n : j === n - 3 ? 18 + 2 * n + (v & 1) : 40 + j;
        v = v * 2 + coder.put((z >> j) & 1, p, slot);
      }
      if (!writing) { e = v & 1 ? -(v + 1) / 2 : v / 2; P[i] = pred + e; }
      near[E + i] = Math.abs(e);
    }
  }
}

// The characters: first how strong the step is (0 = flat), then which pixels are lighter.
function walkChars(coder, cw, ch, chars, writing, gapP, maskP) {
  const gaps = new Uint8Array(cw * ch), masks = new Uint8Array(cw * ch);
  let out = '';
  for (let i = 0; i < cw * ch; i++) {
    const s = writing ? shapeOf(chars[i]) : null, want = s ? s.gap + 1 : 0;
    const left = i % cw ? i - 1 : -1, up = i >= cw ? i - cw : -1;
    const p = gapP[(left < 0 ? 0 : gaps[left]) + (up < 0 ? 0 : gaps[up])];
    let g = 0;
    while (g < 6 && coder.put(g < want ? 1 : 0, p, g)) g++;
    gaps[i] = g;
    if (g) {
      // The pixels that touch the left and upper neighbour hint at this pattern.
      const l = left < 0 ? 0 : masks[left], u = up < 0 ? 0 : masks[up];
      const hint = (l >> 1 & 1) | (l >> 3 & 1) << 1 | (u >> 2 & 1) << 2 | (u >> 3 & 1) << 3;
      let node = 1;
      for (let k = 3; k >= 0; k--) node = node * 2 + coder.put(writing ? s.mask >> k & 1 : 0, maskP[hint], node);
      masks[i] = node - 16;
    }
    if (!writing) {
      if (g && (masks[i] < 1 || masks[i] > 14)) throw new Error('These moves do not hold a picture made by this tool.');
      out += g ? SHAPES[(g - 1) * 14 + masks[i] - 1] : FLAT;
    }
  }
  return out;
}

// Starting odds for the coder, learned from sample photos. Each part of the photo is packed on its own,
// so it can't learn from its neighbours, and good starting odds matter.
const ODDS_SIZE = 3 * 12 * 64 + 13 * 8 + 16 * 16;
const startOdds = () => {
  const all = new Uint16Array(ODDS_SIZE).fill(32768);
  if (typeof ODDS === 'string') for (let i = 0; i < ODDS_SIZE; i++) all[i] = (ODDS.charCodeAt(i) - 35 + .5) / 90 * 65536;
  let at = 0;
  const take = (n, size) => Array.from({ length: n }, () => all.subarray(at, at += size));
  return { all, colour: [take(12, 64), take(12, 64), take(12, 64)], gap: take(13, 8), mask: take(16, 16) };
};

// One part of the photo. It carries everything needed to put it back: how it was made, the photo's size
// and its own number, plus a checksum that shows if a move was changed.
const checksum = bytes => { let c = 0xffff; for (const b of bytes) { c ^= b << 8; for (let i = 0; i < 8; i++) c = (c & 0x8000 ? c << 1 ^ 0x1021 : c << 1) & 0xffff; } return c; };
const HEAD = [1, 5, 9, 9, 7];                     // bits for: 4 pixels per character?, step, width, height, part
const number = (coder, bits, v) => { let out = 0; for (let j = bits - 1; j >= 0; j--) out = out * 2 + coder.put(v >> j & 1, [32768], 0); return out; };

// Waves are marked as one character per pixel with step 2, which plain colours never use.
const WAVES = 2;
const head = (c, four, step, w, h, part) => [four, step - 1, w - 1, h - 1, part].forEach((v, i) => number(c, HEAD[i], v));
const seal = c => { const bytes = c.end(), sum = checksum(bytes); return Uint8Array.from([...bytes, sum >> 8, sum & 255]); };

function packPart(ascii, part, w, h) {            // part is 0..127, w x h the photo's size in the square
  const c = new BitOut(), odds = startOdds();
  head(c, ascii.per === 4 ? 1 : 0, ascii.step, w, h, part);
  walk(c, ascii.cw, ascii.ch, ascii.planes, true, odds.colour);
  if (ascii.per === 4) walkChars(c, ascii.cw, ascii.ch, ascii.chars, true, odds.gap, odds.mask);
  return seal(c);
}
// Here the colours change a little on the way, so it returns the ASCII too. `planes` come from wavePlanes()
// in waves.js, `steps` has a number from stepFor() for each block.
function packWaves(planes, steps, part, w, h) {
  const c = new BitOut();
  head(c, 0, WAVES, w, h, part);
  const drawn = walkWaves(c, planes, steps);
  return { ascii: pixelChars(PART_W, PART_H, drawn.rgb), steps: drawn.steps, bytes: seal(c) };
}
function checkSum(all) {                          // throws if the checksum at the end does not fit
  if (all.length < 6 || checksum(all.subarray(0, -2)) !== all[all.length - 2] * 256 + all[all.length - 1]) throw new Error('The moves were changed or cut short.');
}
function unpackPart(all) {
  checkSum(all);
  const bytes = all.subarray(0, -2);
  const c = new BitIn(bytes), odds = startOdds(), [four, s, w, h, part] = HEAD.map(b => number(c, b, 0));
  if (!four && s + 1 === WAVES) {
    const drawn = walkWaves(c);
    return { ascii: pixelChars(PART_W, PART_H, drawn.rgb), steps: drawn.steps, part, w: w + 1, h: h + 1 };
  }
  const step = s + 1, side = four ? 2 : 1, cw = PART_W / side, ch = PART_H / side;
  const planes = [0, 1, 2].map(() => new Uint8Array(cw * ch));
  walk(c, cw, ch, planes, false, odds.colour);
  const ascii = four
    ? { per: 4, step, w: PART_W, h: PART_H, cw, ch, chars: walkChars(c, cw, ch, '', false, odds.gap, odds.mask), rgb: fromPlanes(planes, step), planes }
    : onePerPixel(PART_W, PART_H, planes, step);
  return { ascii, part, w: w + 1, h: h + 1 };
}

module.exports = { packPart, packWaves, unpackPart, checksum, checkSum };
