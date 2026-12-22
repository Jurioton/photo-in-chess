// The Play screen: a game of chess against Stockfish. It fills <section id="p5">, and Play.back() closes an open choice.
// Needs chess.js, opponent.js and theme.js. Stockfish itself is loaded the first time the screen is opened.
const Play = (() => {
const NAMES = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'], WORTH = [0, 1, 3, 3, 5, 9, 0];
const root = document.getElementById('p5'), folder = 'stockfish/', draw = Theme.pieceOf;
const square = s => 'abcdefgh'[s & 7] + ((s >> 3) + 1);
const uci = m => square(m.from) + square(m.to) + (m.promo ? ' nbrq'[m.promo - 1] : '');
const sleep = ms => new Promise(r => setTimeout(r, ms));

root.classList.add('choosing');               // on phones, the board waits until the game starts
root.innerHTML = `
<div class="two">
  <div class="panel">
    <form id="play-setup">
      <h2>Play chess</h2>
      <p>You against Stockfish, a chess program. It works without the internet.</p>
      <fieldset><legend>Level</legend>${Object.entries(LEVELS).map(([k, l], i) => `<label class="choice"><input type="radio" name="level" value="${k}"${i ? '' : ' checked'}><span><b>${l.name}</b><small>${l.about}</small></span></label>`).join('')}</fieldset>
      <fieldset class="sides"><legend>Your pieces</legend>${[['white', 'White', draw(6)], ['random', 'Random', '<i aria-hidden="true">?</i>'], ['black', 'Black', draw(-6)]].map(([k, n, d], i) => `<label class="choice"><input type="radio" name="side" value="${k}"${i ? '' : ' checked'}><span>${d}<b>${n}</b></span></label>`).join('')}</fieldset>
      <button class="go wide" id="play-start">Start game</button>
    </form>
    <div id="play-game" hidden>
      <p class="msg" id="play-said" role="status"></p>
      <ol id="play-moves" tabindex="0" aria-label="Moves so far"></ol>
      <div class="row"><button type="button" id="play-undo">Take back</button><button type="button" id="play-resign">Resign</button><button type="button" id="play-new">New game</button></div>
    </div>
    <details class="credit"><summary>About Stockfish</summary><p>Stockfish 19 is a free chess program by the Stockfish developers, in the Stockfish.js version by Nathan Rugg and Chess.com. Its license is the GNU GPL version 3, and its source code is at <span class="src">github.com/nmrugg/stockfish.js</span>.</p><pre id="play-license" tabindex="0" aria-label="The license" hidden></pre></details>
  </div>
  <div class="boardside">
    <div class="player" id="play-them"><b>Stockfish</b><span class="won"></span></div>
    <div class="playframe"><div class="board" id="play-board" role="group" aria-label="Chess board. Use the arrow keys to move between squares and Enter to choose one."></div></div>
    <div class="player" id="play-you"><b>You</b><span class="won"></span></div>
  </div>
</div>
<dialog id="play-promo" aria-label="Choose the new piece"><h3>Turn the pawn into</h3><div class="row"></div></dialog>`;

const $ = id => root.querySelector('#play-' + id), board = $('board'), promo = $('promo');
let game = new Chess(), legal = game.moves(), log = [], seen = [game.key()], me = 1, level = 'easy';
let state = 'setup', turn = 0;                     // turn changes whenever an answer from Stockfish would be too late
let picked = -1, focus = 12, drag = null, opponent = null;
const cells = [], pieces = Array(64).fill(null);

// ---- Stockfish ----
function engine() {
  if (opponent) return opponent;
  const w = new Worker(folder + 'stockfish-19-lite-single.js'), o = opponent = makeOpponent(line => w.postMessage(line));
  w.onmessage = e => { if (typeof e.data === 'string') e.data.split('\n').forEach(o.hear); };
  w.onerror = e => { e.preventDefault(); w.terminate(); if (opponent === o) opponent = null; o.broke(new Error('Stockfish stopped.')); };
  return o;
}

// ---- The board ----
const spot = s => me > 0 ? [s & 7, 7 - (s >> 3)] : [7 - (s & 7), s >> 3];
const place = (el, s) => { const [x, y] = spot(s); el.style.transform = `translate(${x * 100}%,${y * 100}%)`; };
const take = s => { if (pieces[s]) pieces[s].remove(); pieces[s] = null; };
function put(s, p) {
  take(s); if (!p) return;
  board.insertAdjacentHTML('beforeend', draw(p)); pieces[s] = board.lastElementChild; place(pieces[s], s);
}
function layBoard() {
  board.textContent = ''; pieces.fill(null);
  for (let i = 0; i < 64; i++) {
    const s = me > 0 ? (7 - (i >> 3)) * 8 + (i & 7) : (i >> 3) * 8 + 7 - (i & 7), c = document.createElement('div');
    c.setAttribute('role', 'button'); c.dataset.square = square(s); c.className = 'sq' + (((s >> 3) + s) & 1 ? '' : ' d');
    c.innerHTML = (i & 7 ? '' : `<b class="rank">${square(s)[1]}</b>`) + (i >> 3 < 7 ? '' : `<b class="file">${square(s)[0]}</b>`);
    cells[s] = c; board.append(c);
  }
  game.b.forEach((p, s) => put(s, p));
  mark();
}
const mine = () => state === 'play' && game.turn === me;
function mark() {
  const last = log.length ? log[log.length - 1].m : null, check = game.inCheck() ? game.kings[game.turn > 0 ? 0 : 1] : -1;
  const to = new Map(legal.filter(m => mine() && m.from === picked).map(m => [m.to, m]));
  cells.forEach((c, s) => {
    const p = game.b[s];
    c.classList.toggle('last', !!last && (last.from === s || last.to === s));
    c.classList.toggle('picked', s === picked); c.classList.toggle('check', s === check);
    c.classList.toggle('to', to.has(s) && !to.get(s).captured); c.classList.toggle('hit', to.has(s) && !!to.get(s).captured);
    c.tabIndex = s === focus ? 0 : -1;
    c.setAttribute('aria-label', `${square(s)}, ${p ? `${p > 0 ? 'white' : 'black'} ${NAMES[Math.abs(p)]}` : 'empty'}${s === picked ? ', chosen' : to.has(s) ? ', can move here' : ''}`);
  });
  board.classList.toggle('mine', mine());
}

// Shows a move that was just made on the board, or puts everything back where it belongs.
function showMove(m) {
  const by = -game.turn, el = pieces[m.from];
  if (m.flag === 'ep') take(m.to - 8 * by);
  take(m.to); pieces[m.from] = null; pieces[m.to] = el;
  board.append(el); el.getBoundingClientRect(); place(el, m.to);          // on top while it travels
  if (m.flag === 'short' || m.flag === 'long') {
    const [a, b] = m.flag === 'short' ? [m.from + 3, m.from + 1] : [m.from - 4, m.from - 1];
    pieces[b] = pieces[a]; pieces[a] = null; place(pieces[b], b);
  }
  if (m.promo) put(m.to, m.promo * by);
}

// ---- The game ----
const say = (text, end = '') => { $('said').textContent = text; $('said').className = 'msg ' + end; };
function result() {
  const won = game.turn !== me;
  if (!legal.length) return game.inCheck() ? won ? ['Checkmate. You won!', 'win'] : ['Checkmate. Stockfish won.', 'over'] : ['Draw. There is no legal move left, which is called stalemate.', 'over'];
  if (game.dead()) return ['Draw. Neither side has enough pieces left to win.', 'over'];
  if (seen.filter(k => k === seen[seen.length - 1]).length > 2) return ['Draw. The same position came up three times.', 'over'];
  if (game.clock >= 100) return ['Draw. Fifty moves went by without a capture or a pawn move.', 'over'];
  return null;
}
function refresh() {
  legal = game.moves();
  const over = state === 'play' && result();
  if (over) { state = 'over'; say(...over); if (over[1] === 'win') Theme.cheer(board.parentElement); }
  else if (state === 'play') say(game.turn !== me ? 'Stockfish is thinking.' : game.inCheck() ? 'Check! Your move.' : 'Your move.');
  mark();
  const list = $('moves'); list.textContent = '';
  for (let i = 0; i < log.length; i += 2) { const li = document.createElement('li'); for (const x of log.slice(i, i + 2)) { const b = document.createElement('span'); b.textContent = x.san; li.append(b, ' '); } list.append(li); }
  list.scrollTop = list.scrollHeight;
  // What each side has taken, and who is ahead.
  const lost = side => log.map(x => x.m.captured).filter(p => p * side > 0).sort((a, b) => Math.abs(a) - Math.abs(b));
  const sum = game.b.reduce((t, p) => t + Math.sign(p) * WORTH[Math.abs(p)], 0) * me;
  for (const [id, side, ahead] of [['you', me, sum], ['them', -me, -sum]]) {
    const gone = lost(-side);
    $(id).lastElementChild.innerHTML = gone.map(draw).join('') + (ahead > 0 ? `<i>+${ahead}</i>` : '');
    $(id).lastElementChild.setAttribute('aria-label', gone.length ? 'Has taken: ' + gone.map(p => NAMES[Math.abs(p)]).join(', ') : '');
    $(id).classList.toggle('on', state === 'play' && game.turn === side);
  }
  $('undo').disabled = log.length < (me > 0 ? 1 : 2); $('resign').disabled = state !== 'play';
}
function play(m) {
  const san = game.san(m, legal);
  log.push({ m, san, u: game.make(m) });
  // Being able to take en passant makes a position different from the same one later.
  seen.push(game.key() + (game.moves().some(o => o.flag === 'ep') ? 'ep' : ''));
  picked = -1; showMove(m); refresh();
  if (state === 'play' && game.turn !== me) answer();
}
async function answer() {
  const now = ++turn;
  try {
    const [move] = await Promise.all([engine().move(level, log.map(x => uci(x.m))), sleep(500)]);
    if (now !== turn) return;
    const m = legal.find(o => uci(o) === move);
    if (!m) throw new Error(`Stockfish played ${move}.`);
    if (promo.open) promo.close();
    play(m);
  } catch (e) {
    if (now !== turn) return;
    console.error(e); state = 'over'; say('Stockfish stopped working. Take back your move to try again, or start a new game.', 'bad'); mark(); $('resign').disabled = true;
  }
}
const leave = () => { turn++; if (opponent) opponent.stop(); picked = -1; if (promo.open) promo.close(); };

$('setup').onsubmit = e => {
  e.preventDefault(); leave();
  const f = new FormData($('setup')), side = f.get('side');
  level = f.get('level'); me = side === 'white' ? 1 : side === 'black' ? -1 : Math.random() < .5 ? 1 : -1;
  game = new Chess(); log = []; seen = [game.key()]; state = 'play'; focus = me > 0 ? 12 : 52;
  $('them').firstElementChild.textContent = `Stockfish, ${LEVELS[level].name.toLowerCase()}`;
  root.classList.remove('choosing'); $('setup').hidden = true; $('game').hidden = false;
  layBoard(); refresh(); root.querySelector('.boardside').scrollIntoView({ block: 'nearest' });
  if (game.turn !== me) answer();
};
$('new').onclick = () => { leave(); state = 'setup'; root.classList.add('choosing'); $('game').hidden = true; $('setup').hidden = false; mark(); $('start').focus(); };
$('resign').onclick = () => { leave(); state = 'over'; refresh(); say('You resigned. Stockfish won.', 'over'); };
$('undo').onclick = () => {
  leave(); state = 'play';
  do { game.undo(log.pop().u); seen.pop(); } while (game.turn !== me);
  game.b.forEach((p, s) => put(s, p)); refresh();
};

// ---- Choosing a move ----
async function go(from, to) {
  const all = legal.filter(m => m.from === from && m.to === to);
  if (!all.length) return false;
  let m = all[0];
  if (all.length > 1) {
    const row = promo.querySelector('.row'); row.innerHTML = [5, 4, 3, 2].map(n => `<button type="button" value="${n}" aria-label="${NAMES[n]}">${draw(n * me)}</button>`).join('');
    const now = turn;
    const n = await new Promise(ok => { promo.returnValue = ''; promo.onclose = () => ok(+promo.returnValue); row.onclick = e => { const b = e.target.closest('button'); if (b) promo.close(b.value); }; promo.showModal(); });
    if (!n || now !== turn || !mine()) { if (pieces[from]) place(pieces[from], from); picked = -1; mark(); return true; }
    m = all.find(o => o.promo === n);
  }
  play(m); return true;
}
function choose(s) {
  if (!mine()) return;
  if (picked >= 0 && picked !== s && legal.some(m => m.from === picked && m.to === s)) { go(picked, s); return; }
  picked = game.b[s] * me > 0 && s !== picked ? s : -1; mark();
}
const at = e => { const r = board.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / r.width * 8), y = Math.floor((e.clientY - r.top) / r.height * 8); return x < 0 || x > 7 || y < 0 || y > 7 ? -1 : me > 0 ? (7 - y) * 8 + x : y * 8 + 7 - x; };
board.onpointerdown = e => {
  const s = at(e); if (e.button || drag || s < 0 || !mine()) return;
  focus = s;
  if (game.b[s] * me > 0) {
    drag = { id: e.pointerId, s, el: pieces[s], x: e.clientX, y: e.clientY, moved: false, was: picked === s };
    picked = s; board.setPointerCapture(e.pointerId); mark();
  } else choose(s);
};
board.onpointermove = e => {
  if (!drag || e.pointerId !== drag.id) return;
  if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
  if (!drag.moved) { drag.moved = true; drag.el.classList.add('held'); board.append(drag.el); }
  const r = board.getBoundingClientRect(), q = r.width / 8;
  drag.el.style.transform = `translate(${e.clientX - r.left - q / 2}px,${e.clientY - r.top - q / 2}px)`;
};
const drop = e => {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag, to = e.type === 'pointerup' ? at(e) : -1; drag = null;
  if (!d.moved) { if (d.was) { picked = -1; mark(); } return; }
  if (pieces[d.s] !== d.el) return;                        // the board changed while the piece was held
  if (to >= 0 && to !== d.s && mine() && legal.some(m => m.from === d.s && m.to === to)) { go(d.s, to); requestAnimationFrame(() => d.el.classList.remove('held')); }
  else { d.el.classList.remove('held'); place(d.el, d.s); }
};
board.onpointerup = board.onpointercancel = drop;
// Pointers are handled above; this is for screen readers.
board.onclick = e => { const c = e.target.closest('.sq'); if (c && !e.detail) { focus = cells.indexOf(c); choose(focus); } };
board.onkeydown = e => {
  const d = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); return choose(focus); }
  if (!d) return;
  e.preventDefault();
  const f = (focus & 7) + d[0] * me, r = (focus >> 3) + d[1] * me;
  if (f >= 0 && f < 8 && r >= 0 && r < 8) { focus = r * 8 + f; mark(); cells[focus].focus(); }
};

root.querySelector('.credit').ontoggle = async e => {
  const pre = $('license'); if (!e.target.open || pre.textContent) return;
  try { pre.textContent = await (await fetch(folder + 'Copying.txt')).text(); pre.hidden = false; } catch { }
};
layBoard(); refresh();
Theme.whenShown(5, engine);                          // so that the first move doesn't have to wait
return { back() { if (!promo.open) return false; promo.close(); return true; } };
})();
