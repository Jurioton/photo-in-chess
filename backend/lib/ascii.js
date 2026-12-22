// Pixels <-> coloured ASCII.
// An ASCII picture is { per, step, w, h, cw, ch, chars, rgb, planes }: a grid of cw x ch characters,
// each with one colour, for a photo of w x h pixels. `per` is how many pixels a character covers: 1 or 4.
// `step` rounds the colours: 1 keeps them exact, larger steps need fewer chess moves.

// per = 1: the colour is the pixel, and the character only shows its brightness.
const RAMP = " .'`^,:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$";
const charFor = (r, g, b) => RAMP[Math.floor((r * 299 + g * 587 + b * 114) / 1000 * (RAMP.length - 1) / 255)];

// per = 4: the colour is the average of a 2x2 block, and the character says which of the 4 pixels are
// lighter (14 patterns) and by how much (6 steps). '@' means all four are the same.
const GAPS = [8, 18, 32, 52, 80, 120];
const FLAT = '@';
const SHAPES = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).filter(c => !"@.'`,:-_\"~".includes(c)).join('');
const shapeOf = c => c === FLAT ? null : { mask: SHAPES.indexOf(c) % 14 + 1, gap: Math.floor(SHAPES.indexOf(c) / 14) };
const COUNT = Array.from({ length: 16 }, (_, m) => (m & 1) + (m >> 1 & 1) + (m >> 2 & 1) + (m >> 3));
const lift = (mask, gap, k) => Math.round(GAPS[gap] * (mask >> k & 1 ? 4 - COUNT[mask] : -COUNT[mask]) / 4);
const LIFT = Array.from({ length: 84 }, (_, i) => [0, 1, 2, 3].map(k => lift(i % 14 + 1, Math.floor(i / 14), k)));
const clamp = v => v < 0 ? 0 : v > 255 ? 255 : v;

// Colours are held as three planes: green, red - green and blue - green, each counted in steps.
const hueStep = step => step === 1 ? 1 : 2 * step;
function toPlanes(rgb, step) {
  const n = rgb.length / 3, q = hueStep(step), planes = [0, 1, 2].map(() => new Uint8Array(n));
  for (let i = 0; i < n; i++) {
    const G = Math.round(rgb[3 * i + 1] / step), g = Math.min(255, G * step);
    planes[0][i] = G;
    planes[1][i] = Math.round((rgb[3 * i] - g) / q) + 128;
    planes[2][i] = Math.round((rgb[3 * i + 2] - g) / q) + 128;
  }
  return planes;
}
function fromPlanes([G, R, B], step) {
  const q = hueStep(step), rgb = new Uint8Array(G.length * 3);
  // With step 1 the differences wrap round at 256, which the byte array undoes by itself.
  const fit = step === 1 ? v => v : clamp;
  for (let i = 0; i < G.length; i++) {
    const g = Math.min(255, G[i] * step);
    rgb[3 * i] = fit(g + (R[i] - 128) * q); rgb[3 * i + 1] = g; rgb[3 * i + 2] = fit(g + (B[i] - 128) * q);
  }
  return rgb;
}
function pixelChars(w, h, rgb) {
  let chars = '';
  for (let i = 0; i < rgb.length; i += 3) chars += charFor(rgb[i], rgb[i + 1], rgb[i + 2]);
  return { per: 1, w, h, cw: w, ch: h, chars, rgb };
}
const onePerPixel = (w, h, planes, step) => ({ ...pixelChars(w, h, fromPlanes(planes, step)), step, planes });

function toAscii(w, h, px, per, step = 1) {
  if (per === 1) return onePerPixel(w, h, toPlanes(px, step), step);
  const cw = Math.ceil(w / 2), ch = Math.ceil(h / 2), avgs = new Uint8Array(cw * ch * 3), cells = [];
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const at = [0, 1, 2, 3].map(k => 3 * (Math.min(h - 1, 2 * y + (k >> 1)) * w + Math.min(w - 1, 2 * x + (k & 1))));
    cells.push(at);
    for (let c = 0; c < 3; c++) avgs[3 * (y * cw + x) + c] = Math.round(at.reduce((s, i) => s + px[i + c], 0) / 4);
  }
  const planes = toPlanes(avgs, step), rgb = fromPlanes(planes, step), cost = 6 * step * step;
  let chars = '';
  cells.forEach((at, i) => {
    const avg = rgb.subarray(3 * i, 3 * i + 3);
    const miss = lifts => { let s = 0; for (let k = 0; k < 4; k++) for (let c = 0; c < 3; c++) s += (clamp(avg[c] + lifts[k]) - px[at[k] + c]) ** 2; return s; };
    let best = FLAT, least = miss([0, 0, 0, 0]);
    if (step > 1) least -= cost;               // with rounded colours, skip shapes that barely help
    for (let k = 0; k < 84; k++) { const e = miss(LIFT[k]); if (e < least) { least = e; best = SHAPES[k]; } }
    chars += best;
  });
  return { per, step, w, h, cw, ch, chars, rgb, planes };
}

// Paint the picture back from nothing but the characters and their colours.
function toPixels({ per, w, h, cw, chars, rgb }) {
  if (per === 1) return Uint8Array.from(rgb);
  const px = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y >> 1) * cw + (x >> 1), c = chars[i], up = c === FLAT ? 0 : LIFT[SHAPES.indexOf(c)][(y & 1) * 2 + (x & 1)];
    for (let k = 0; k < 3; k++) px[3 * (y * w + x) + k] = clamp(rgb[3 * i + k] + up);
  }
  return px;
}

module.exports = { toAscii, toPixels, onePerPixel, pixelChars, fromPlanes, shapeOf, FLAT, SHAPES };
