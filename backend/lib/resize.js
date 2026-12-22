// Part 1. Photo of any size -> 512x512 square.
// The longest side becomes 512 and the proportions stay. Smaller photos are not enlarged. The rest of
// the square is black, and { w, h } remembers the photo's own size inside it.
const SIDE = 512;

function shrink(w, h, px, W, H) {                 // area average
  if (W === w && H === h) return Uint8Array.from(px);
  const pass = (src, n, m, lines, at, to) => {    // n -> m samples along one axis
    const out = new Float32Array(m * lines * 3);
    for (let j = 0; j < m; j++) {
      const a = j * n / m, b = (j + 1) * n / m;
      for (let i = Math.floor(a); i < Math.min(n, Math.ceil(b)); i++) {
        const part = (Math.min(b, i + 1) - Math.max(a, i)) / (b - a);
        for (let l = 0; l < lines; l++) for (let c = 0; c < 3; c++) out[to(j, l) * 3 + c] += part * src[at(i, l) * 3 + c];
      }
    }
    return out;
  };
  const mid = pass(px, w, W, h, (i, l) => l * w + i, (j, l) => l * W + j);
  const out = pass(mid, h, H, W, (i, l) => i * W + l, (j, l) => j * W + l);
  return Uint8Array.from(out, v => Math.round(v));
}

function toSquare(w, h, px) {
  const k = Math.min(1, SIDE / Math.max(w, h)), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
  const small = shrink(w, h, px, W, H), square = new Uint8Array(SIDE * SIDE * 3), x = (SIDE - W) >> 1, y = (SIDE - H) >> 1;
  for (let r = 0; r < H; r++) square.set(small.subarray(r * W * 3, (r + 1) * W * 3), ((y + r) * SIDE + x) * 3);
  return { w: W, h: H, px: square };
}
// The photo without its black border.
function cropSquare({ w, h, px }) {
  const x = (SIDE - w) >> 1, y = (SIDE - h) >> 1, out = new Uint8Array(w * h * 3);
  for (let r = 0; r < h; r++) out.set(px.subarray(((y + r) * SIDE + x) * 3, ((y + r) * SIDE + x + w) * 3), r * w * 3);
  return out;
}

module.exports = { SIDE, toSquare, cropSquare };
