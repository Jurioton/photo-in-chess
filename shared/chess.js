// Small chess engine: legal move generation, FEN-free start position, SAN writing and reading.
// Squares are 0..63 with a1 = 0, h8 = 63. Pieces: 1 P, 2 N, 3 B, 4 R, 5 Q, 6 K; black is negative.
const LETTER = ['', '', 'N', 'B', 'R', 'Q', 'K'];
const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const LINE = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const ALL8 = [...DIAG, ...LINE];

const step = dirs => Array.from({ length: 64 }, (_, s) => dirs.flatMap(([df, dr]) => {
  const f = (s & 7) + df, r = (s >> 3) + dr;
  return f >= 0 && f < 8 && r >= 0 && r < 8 ? [r * 8 + f] : [];
}));
const rays = dirs => Array.from({ length: 64 }, (_, s) => dirs.map(([df, dr]) => {
  const out = [];
  for (let f = (s & 7) + df, r = (s >> 3) + dr; f >= 0 && f < 8 && r >= 0 && r < 8; f += df, r += dr) out.push(r * 8 + f);
  return out;
}));
const N_TO = step(KNIGHT), K_TO = step(ALL8), B_RAY = rays(DIAG), R_RAY = rays(LINE), Q_RAY = rays(ALL8);
// Squares from which a white / black pawn attacks square s.
const WP_FROM = step([[-1, -1], [1, -1]]), BP_FROM = step([[-1, 1], [1, 1]]);

const name = s => 'abcdefgh'[s & 7] + ((s >> 3) + 1);

class Chess {
  constructor() {
    const back = [4, 2, 3, 5, 6, 3, 2, 4];
    this.b = new Int8Array(64);
    for (let f = 0; f < 8; f++) {
      this.b[f] = back[f]; this.b[8 + f] = 1; this.b[48 + f] = -1; this.b[56 + f] = -back[f];
    }
    this.turn = 1;
    this.castle = 15;          // 1 white short, 2 white long, 4 black short, 8 black long
    this.ep = -1;
    this.clock = 0;            // half-moves since the last pawn move or capture
    this.kings = [4, 60];
  }

  attacked(s, by) {            // is square s attacked by side `by`?
    const b = this.b;
    for (const t of by > 0 ? WP_FROM[s] : BP_FROM[s]) if (b[t] === by) return true;
    for (const t of N_TO[s]) if (b[t] === 2 * by) return true;
    for (const t of K_TO[s]) if (b[t] === 6 * by) return true;
    for (const ray of B_RAY[s]) for (const t of ray) if (b[t]) { if (b[t] === 3 * by || b[t] === 5 * by) return true; break; }
    for (const ray of R_RAY[s]) for (const t of ray) if (b[t]) { if (b[t] === 4 * by || b[t] === 5 * by) return true; break; }
    return false;
  }

  inCheck() { return this.attacked(this.kings[this.turn > 0 ? 0 : 1], -this.turn); }

  // Every legal move, always in the same order. The order is part of the file format.
  moves(onlyOne = false) {
    const b = this.b, me = this.turn, out = [];
    const add = (from, to, promo = 0, flag = '') => {
      if (onlyOne && out.length) return;
      const m = { from, to, promo, flag, piece: Math.abs(b[from]), captured: flag === 'ep' ? -me : b[to] };
      const u = this.make(m);
      if (!this.attacked(this.kings[me > 0 ? 0 : 1], -me)) out.push(m);
      this.undo(u);
    };
    for (let s = 0; s < 64; s++) {
      const p = b[s] * me;
      if (p <= 0) continue;
      if (onlyOne && out.length) return out;
      if (p === 1) {
        const r = s >> 3, f = s & 7, last = me > 0 ? 6 : 1, first = me > 0 ? 1 : 6;
        const push = (to, flag) => { if (r === last) for (const q of [2, 3, 4, 5]) add(s, to, q, flag); else add(s, to, 0, flag); };
        const one = s + 8 * me;
        if (!b[one]) { push(one, ''); if (r === first && !b[one + 8 * me]) add(s, one + 8 * me, 0, 'double'); }
        for (const df of [-1, 1]) {
          if (f + df < 0 || f + df > 7) continue;
          const to = one + df;
          if (b[to] * me < 0) push(to, ''); else if (to === this.ep) add(s, to, 0, 'ep');
        }
      } else if (p === 2 || p === 6) {
        for (const t of (p === 2 ? N_TO : K_TO)[s]) if (b[t] * me <= 0) add(s, t);
        if (p === 6) {
          const short = me > 0 ? 1 : 4, long = me > 0 ? 2 : 8;
          if (this.castle & (short | long) && !this.attacked(s, -me)) {
            if (this.castle & short && !b[s + 1] && !b[s + 2] && !this.attacked(s + 1, -me)) add(s, s + 2, 0, 'short');
            if (this.castle & long && !b[s - 1] && !b[s - 2] && !b[s - 3] && !this.attacked(s - 1, -me)) add(s, s - 2, 0, 'long');
          }
        }
      } else {
        for (const ray of (p === 3 ? B_RAY : p === 4 ? R_RAY : Q_RAY)[s])
          for (const t of ray) { if (b[t] * me <= 0) add(s, t); if (b[t]) break; }
      }
    }
    return out;
  }

  make(m) {
    const b = this.b, me = this.turn;
    const u = { m, moved: b[m.from], taken: b[m.to], castle: this.castle, ep: this.ep, clock: this.clock };
    b[m.to] = m.promo ? m.promo * me : b[m.from];
    b[m.from] = 0;
    if (m.flag === 'ep') b[m.to - 8 * me] = 0;
    if (m.flag === 'short') { b[m.from + 1] = b[m.from + 3]; b[m.from + 3] = 0; }
    if (m.flag === 'long') { b[m.from - 1] = b[m.from - 4]; b[m.from - 4] = 0; }
    if (u.moved === 6 * me) this.kings[me > 0 ? 0 : 1] = m.to;
    for (const s of [m.from, m.to]) {
      if (s === 4) this.castle &= ~3; else if (s === 60) this.castle &= ~12;
      else if (s === 7) this.castle &= ~1; else if (s === 0) this.castle &= ~2;
      else if (s === 63) this.castle &= ~4; else if (s === 56) this.castle &= ~8;
    }
    this.ep = m.flag === 'double' ? m.from + 8 * me : -1;
    this.clock = m.piece === 1 || m.captured ? 0 : this.clock + 1;
    this.turn = -me;
    return u;
  }

  undo(u) {
    const b = this.b, m = u.m, me = this.turn = -this.turn;
    b[m.from] = u.moved; b[m.to] = u.taken;
    if (m.flag === 'ep') b[m.to - 8 * me] = -me;
    if (m.flag === 'short') { b[m.from + 3] = b[m.from + 1]; b[m.from + 1] = 0; }
    if (m.flag === 'long') { b[m.from - 4] = b[m.from - 1]; b[m.from - 1] = 0; }
    if (u.moved === 6 * me) this.kings[me > 0 ? 0 : 1] = m.from;
    this.castle = u.castle; this.ep = u.ep; this.clock = u.clock;
  }

  key() { return this.b.join() + this.turn + '/' + this.castle; }

  // Not enough pieces left for anyone to mate.
  dead() {
    let minor = 0, knights = 0, light = 0, dark = 0;
    for (let s = 0; s < 64; s++) {
      const p = Math.abs(this.b[s]);
      if (p === 1 || p === 4 || p === 5) return false;
      if (p === 2) { knights++; minor++; }
      if (p === 3) { minor++; ((s >> 3) + s) & 1 ? light++ : dark++; }
    }
    return minor <= 1 || (!knights && (!light || !dark));
  }

  san(m, legal) {
    let s;
    if (m.flag === 'short') s = 'O-O';
    else if (m.flag === 'long') s = 'O-O-O';
    else {
      s = LETTER[m.piece];
      if (m.piece === 1) { if (m.captured) s += name(m.from)[0]; }
      else {
        const same = legal.filter(o => o !== m && o.piece === m.piece && o.to === m.to);
        if (same.length) {
          const file = same.some(o => (o.from & 7) === (m.from & 7)), rank = same.some(o => o.from >> 3 === m.from >> 3);
          s += !file ? name(m.from)[0] : !rank ? name(m.from)[1] : name(m.from);
        }
      }
      s += (m.captured ? 'x' : '') + name(m.to) + (m.promo ? '=' + LETTER[m.promo] : '');
    }
    const u = this.make(m);
    if (this.inCheck()) s += this.moves(true).length ? '+' : '#';
    this.undo(u);
    return s;
  }

  // Find the legal move that a SAN string names.
  read(san, legal) {
    const t = san.replace(/[+#!?]+$/, '');
    let hit;
    if (/^[O0]-[O0]$/.test(t)) hit = legal.filter(m => m.flag === 'short');
    else if (/^[O0]-[O0]-[O0]$/.test(t)) hit = legal.filter(m => m.flag === 'long');
    else {
      const x = /^([NBRQK]?)([a-h]?)([1-8]?)x?([a-h][1-8])(?:=?([NBRQ]))?$/.exec(t);
      if (!x) return null;
      const piece = x[1] ? LETTER.indexOf(x[1]) : 1, promo = x[5] ? LETTER.indexOf(x[5]) : 0;
      hit = legal.filter(m => m.piece === piece && m.promo === promo && name(m.to) === x[4] && !/short|long/.test(m.flag)
        && (!x[2] || name(m.from)[0] === x[2]) && (!x[3] || name(m.from)[1] === x[3]));
    }
    return hit.length === 1 ? hit[0] : null;
  }
}

// The server loads this file too.
if (typeof module !== 'undefined') module.exports = { Chess };
