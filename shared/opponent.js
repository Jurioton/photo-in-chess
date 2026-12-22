// The computer player: Stockfish, at three levels. Stockfish runs as a program of its own beside the page, and the
// two only send each other lines of text, in the UCI language that chess programs share.
const LEVELS = {
  // Stockfish at its weakest still beats most beginners. So on Easy it scores every move, and the scores are blurred
  // before the best one is picked: small mistakes are common, and big ones happen.
  easy: { name: 'Easy', about: 'Makes mistakes. Good for beginners.', options: { MultiPV: 256, UCI_LimitStrength: false }, go: 'depth 2', blur: 320 },
  medium: { name: 'Medium', about: 'Like a club player.', options: { MultiPV: 1, UCI_LimitStrength: true, UCI_Elo: 1320 }, go: 'depth 10' },
  hard: { name: 'Hard', about: 'Full strength. Stronger than any person.', options: { MultiPV: 1, UCI_LimitStrength: false }, go: 'movetime 1000' },
};

const bell = random => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

// post(line) sends one line to Stockfish. Give every line that comes back to hear(line).
function makeOpponent(post, random = Math.random) {
  let onLine = null, last = Promise.resolve(), level = null, broken = null, fail = () => {};
  const talk = (lines, each) => broken ? Promise.reject(broken) : new Promise((ok, no) => {
    fail = no;
    onLine = line => { const r = each(line); if (r !== undefined) { onLine = null; ok(r); } };
    lines.forEach(post);
  });
  const ready = () => talk(['isready'], line => line === 'readyok' ? true : undefined);

  async function think(name, moves) {
    const { options, go, blur } = LEVELS[name];
    if (level !== name) {
      for (const [k, v] of Object.entries(options)) post(`setoption name ${k} value ${v}`);
      level = name;
    }
    if (moves.length < 2) post('ucinewgame');
    await ready();
    const scores = new Map();                         // move -> its latest score, in hundredths of a pawn
    const best = await talk([`position startpos${moves.length ? ' moves ' + moves.join(' ') : ''}`, `go ${go}`], line => {
      const s = /\bscore (cp|mate) (-?\d+)\b.* pv (\S+)/.exec(line);
      if (s) scores.set(s[3], s[1] === 'cp' ? Math.max(-900, Math.min(900, +s[2])) : +s[2] > 0 ? 1000 : -1000);
      return /^bestmove (\S+)/.exec(line)?.[1];
    });
    if (!blur || !scores.size) return best;
    let pick = best, top = -Infinity;
    for (const [move, score] of scores) { const s = score + blur * bell(random); if (s > top) { top = s; pick = move; } }
    return pick;
  }

  return {
    hear(line) { if (onLine) onLine(line); },
    // The move Stockfish plays after these moves, such as "g1f3" or "e7e8q". One question is answered at a time.
    move(name, moves) { return last = last.catch(() => {}).then(() => think(name, moves)); },
    stop() { post('stop'); },
    broke(error) { broken = error; fail(error); },
  };
}

if (typeof module !== 'undefined') module.exports = { LEVELS, makeOpponent };
