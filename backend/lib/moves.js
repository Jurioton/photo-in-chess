// Bytes <-> chess moves.
// The bytes are one big number. At each turn there are n moves to choose from;
// the remainder after dividing by n picks the move and the quotient carries on to the next turn.
// Moves that would end the game are never offered, so a game can't stop before its part is stored.
//
// Three styles keep pieces on the board for different lengths of time, because more pieces means more
// moves to choose from, and so more data per move:
//   short   every move is offered
//   medium  captures are held back until the 75-move rule gets close
//   long    pawn moves are held back too
// White's first move tells which style it is: a pawn on files a-d, a pawn on files e-h, or a knight.
const { Chess } = require('../../shared/chess');

const RESET_AT = 140;
class Track {
  constructor(style) { this.style = style; this.g = new Chess(); this.start = true; this.seen = new Map([[this.g.key(), 1]]); }
  ends(m) {
    const g = this.g, u = g.make(m);
    const end = g.clock >= 150 || !g.moves(true).length || (m.captured && g.dead()) || (this.tight && this.seen.get(g.key()) >= 4);
    g.undo(u);
    return end;
  }
  options() {
    const legal = this.legal = this.g.moves();
    const quiet = [], push = [], take = [];
    for (const m of legal) (m.captured ? take : m.piece === 1 ? push : quiet).push(m);
    const late = this.g.clock >= RESET_AT, calm = [...push, ...quiet];
    const order = this.start && this.style !== 'long' ? [push.filter(m => (m.from & 7) < 4 === (this.style === 'short'))]
      : late ? [push, take, quiet]
      : this.style === 'short' ? [legal] : this.style === 'medium' ? [calm, take] : [quiet, push, take];
    for (const list of order) {
      const ok = list.filter(m => !this.ends(m));
      if (ok.length) return ok;
    }
    return [];
  }
  play(m) {
    this.start = false;
    this.g.make(m);
    if (!this.g.clock) { this.seen.clear(); this.tight = false; }
    const k = this.g.key(); const n = (this.seen.get(k) || 0) + 1; this.seen.set(k, n);
    if (n >= 4) this.tight = true;           // a fifth repeat would end the game
  }
}

const toBig = bytes => { let s = '0x01'; for (const b of bytes) s += b.toString(16).padStart(2, '0'); return BigInt(s); };
const fromBig = n => { const s = n.toString(16); if (s[0] !== '1' || s.length % 2 === 0) throw new Error('The moves are incomplete or were changed, so the picture cannot be rebuilt.'); return Uint8Array.from({ length: (s.length - 1) / 2 }, (_, i) => parseInt(s.substr(1 + 2 * i, 2), 16)); };


function play(bytes, style) {                     // the moves for one part, or null if the game runs dry
  const t = new Track(style), sans = [];
  for (let n = toBig(bytes); n > 0n;) {
    const o = t.options();
    if (!o.length) return null;
    const size = BigInt(o.length), m = o[Number(n % size)];
    n /= size;
    sans.push(t.g.san(m, t.legal)); t.play(m);
  }
  return sans;
}
function toGame(bytes) {                          // tries the styles that suit the length, keeps the shortest
  const styles = bytes.length < 200 ? ['short', 'medium'] : bytes.length < 1000 ? ['medium'] : ['medium', 'long'];
  const tries = styles.map(s => play(bytes, s)).filter(Boolean);
  if (!tries.length) throw new Error('A part has too much detail for one game.');
  return tries.reduce((a, b) => b.length < a.length ? b : a);
}
function fromGame(sans) {
  const t = new Track(/^N/.test(sans[0]) ? 'long' : /^[a-d]/.test(sans[0]) ? 'short' : 'medium'), digits = [];
  for (const [i, san] of sans.entries()) {
    const o = t.options(), m = t.g.read(san, t.legal), at = o.indexOf(m);
    if (at < 0) throw new Error(`Move ${(i >> 1) + 1} (${san}) does not fit.`);
    digits.push([o.length, at]); t.play(m);
  }
  let n = 0n;
  for (let i = digits.length - 1; i >= 0; i--) n = n * BigInt(digits[i][0]) + BigInt(digits[i][1]);
  return fromBig(n);
}

module.exports = { toGame, fromGame };
