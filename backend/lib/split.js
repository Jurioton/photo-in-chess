// Part 2. 512x512 square <-> 128 parts of 64x32 pixels, numbered 1 to 128 from the top left, row by row.
const PARTS = 128, COLS = 8, PART_W = 64, PART_H = 32;

function splitSquare(px) {
  return Array.from({ length: PARTS }, (_, i) => {
    const out = new Uint8Array(PART_W * PART_H * 3), x = i % COLS * PART_W, y = Math.floor(i / COLS) * PART_H;
    for (let r = 0; r < PART_H; r++) out.set(px.subarray(((y + r) * 512 + x) * 3, ((y + r) * 512 + x + PART_W) * 3), r * PART_W * 3);
    return out;
  });
}
// A missing part (null) stays black.
function joinParts(parts) {
  const px = new Uint8Array(512 * 512 * 3);
  parts.forEach((p, i) => {
    if (!p) return;
    const x = i % COLS * PART_W, y = Math.floor(i / COLS) * PART_H;
    for (let r = 0; r < PART_H; r++) px.set(p.subarray(r * PART_W * 3, (r + 1) * PART_W * 3), ((y + r) * 512 + x) * 3);
  });
  return px;
}

module.exports = { PARTS, COLS, PART_W, PART_H, splitSquare, joinParts };
