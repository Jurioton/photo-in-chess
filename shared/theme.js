// The moving parts of the look, shared by the computer and phone apps: the four screens, the chess boards,
// and the viewer that plays a game. Nothing here makes games or reads them, and the boards rest while hidden.
const Theme = (() => {
const $ = id => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion: reduce)');
document.body.insertAdjacentHTML('beforeend', `<svg width="0" height="0" class="defs" aria-hidden="true">
  <symbol id="piece1" viewBox="0 0 45 45"><path d="M18.5 22h8c0 5.500 2.500 8.500 5 11h-18c2.500-2.500 5-5.500 5-11z"/><rect x="14.500" y="19.500" width="16" height="4" rx="2"/><circle cx="22.500" cy="13.500" r="6.800"/><path d="M11 39.500h23a2 2 0 0 0 2-2c0-3-3-4.500-5-5.500H14c-2 1-5 2.500-5 5.500a2 2 0 0 0 2 2z"/></symbol>
  <symbol id="piece2" viewBox="0 0 45 45"><path d="M13.500 33c0-7 6-9 7.500-14.500-3 .5-5 2-7 4-1.500 1.500-4.300 1-5.300-1-.8-1.600-.2-2.900.8-4.200 1.900-2.500 3-5 5-7 1.500-1.500 3-2.300 4.800-2.800l1.200-4 4.300 3.200C31.500 8.500 35 15 35 22c0 5-1.500 8-3 11z"/><circle class="eye" cx="18.500" cy="13" r="1.500"/><path class="line" d="M26.500 11.500c3.500 3 5 7.500 4.500 13"/><path d="M11 39.500h23a2 2 0 0 0 2-2c0-3-3-4.500-5-5.500H14c-2 1-5 2.500-5 5.500a2 2 0 0 0 2 2z"/></symbol>
  <symbol id="piece3" viewBox="0 0 45 45"><path d="M19 25h7l4.500 8h-16z"/><path d="M22.500 8c5.500 4 8.500 8 8.500 12 0 3-2.500 5-5 5.500h-7c-2.500-.5-5-2.500-5-5.500 0-4 3-8 8.500-12z"/><circle cx="22.500" cy="6.500" r="2.700"/><path class="line" d="M25.500 12.500l-4 6.500"/><path d="M11 39.500h23a2 2 0 0 0 2-2c0-3-3-4.500-5-5.500H14c-2 1-5 2.500-5 5.500a2 2 0 0 0 2 2z"/></symbol>
  <symbol id="piece4" viewBox="0 0 45 45"><path d="M16 19h13l1.500 14h-16z"/><path d="M12 7.500h5v3.500h3.300V7.500h4.400V11H28V7.500h5V16l-3 3.500H15L12 16z"/><path d="M11 39.500h23a2 2 0 0 0 2-2c0-3-3-4.500-5-5.500H14c-2 1-5 2.500-5 5.500a2 2 0 0 0 2 2z"/></symbol>
  <symbol id="piece5" viewBox="0 0 45 45"><path d="M14 26h17l1 7H13z"/><path d="M8.500 13l5.500 14h17l5.500-14-6 6.500-1.500-10-4.500 8.500-2-10-2 10-4.500-8.500-1.500 10z"/><circle cx="8.300" cy="12" r="2.200"/><circle cx="15.800" cy="8.500" r="2.200"/><circle cx="22.500" cy="7" r="2.200"/><circle cx="29.200" cy="8.500" r="2.200"/><circle cx="36.700" cy="12" r="2.200"/><path d="M11 39.500h23a2 2 0 0 0 2-2c0-3-3-4.500-5-5.500H14c-2 1-5 2.500-5 5.500a2 2 0 0 0 2 2z"/></symbol>
  <symbol id="piece6" viewBox="0 0 45 45"><path d="M21 2.500h3v3h3v3h-3v5h-3v-5h-3v-3h3z"/><path d="M14 27h17l1 6H13z"/><path d="M22.500 13.500c6-4.500 13.500-1.500 13.500 4.500 0 5-4 6.500-5 10H14c-1-3.500-5-5-5-10 0-6 7.500-9 13.500-4.500z"/><path class="line" d="M22.500 14v13"/><path d="M11 39.500h23a2 2 0 0 0 2-2c0-3-3-4.500-5-5.500H14c-2 1-5 2.500-5 5.500a2 2 0 0 0 2 2z"/></symbol>
</svg>`);

// ---- The screens: a section p1, p2, ... in <main>, each with a button data-go="1", "2", ... ----
let shown = 1;
const waiting = {}, tabs = [...document.querySelectorAll('.tab')];
function show(n) {
  shown = n;
  for (const s of document.querySelectorAll('main>section')) s.classList.toggle('on', s.id === 'p' + n);
  tabs.forEach((t, i) => { if (i + 1 === n) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current'); });
  scrollTo(0, 0);
  const now = waiting[n]; delete waiting[n]; now?.();
}
// An animation for a screen that isn't open waits until it is. Only the newest one is kept.
const whenShown = (n, play) => { if (n === shown) play(); else waiting[n] = play; };
for (const b of document.querySelectorAll('[data-go]')) b.onclick = () => show(+b.dataset.go);
const mark = (n, done) => tabs[n - 1].classList.toggle('done', !!done);
const busy = n => tabs.forEach((t, i) => t.classList.toggle('busy', i + 1 === n));

// Calls draw(0..1) for a while. A new one for the same screen takes over from the last.
const turns = {};
function tween(n, ms, draw) {
  draw(1); if (calm.matches) return;
  whenShown(n, () => {
    const turn = turns[n] = {}, began = performance.now();
    const next = now => { if (turns[n] !== turn) return; const t = Math.max(0, Math.min(1, (now - began) / ms)); draw(1 - (1 - t) ** 3); if (t < 1) requestAnimationFrame(next); };
    requestAnimationFrame(next);
  });
}

// ---- Boards ----
const pieceOf = p => `<svg viewBox="0 0 45 45" class="${p > 0 ? 'w' : 'b'}" aria-hidden="true"><use href="#piece${Math.abs(p)}"/></svg>`;
// Shows any position, given as in chess.js. Pieces slide from where they were to where they are now.
function makeBoard(el) {
  el.classList.add('board');
  const squares = [], at = Array(64).fill(null);
  let last = [], black = false;
  for (let s = 0; s < 64; s++) { squares[s] = document.createElement('div'); squares[s].className = (s >> 3) + s & 1 ? 'sq' : 'sq d'; el.append(squares[s]); }
  const col = s => black ? 7 - (s & 7) : s & 7, row = s => black ? s >> 3 : 7 - (s >> 3);
  const put = (piece, s) => { piece.style.transform = `translate(${col(s) * 100}%,${row(s) * 100}%)`; };
  function flip(on) {                             // on: seen from Black's side
    black = on;
    squares.forEach((c, s) => {
      const x = col(s), y = row(s);
      c.style.cssText = `grid-area:${y + 1}/${x + 1};--x:${x / 7 * 100}%;--y:${y / 7 * 100}%;--d:${(x + y) * 40}ms`;
      c.innerHTML = (x ? '' : `<b class="rank">${(s >> 3) + 1}</b>`) + (y < 7 ? '' : `<b class="file">${'abcdefgh'[s & 7]}</b>`);
      if (at[s]) put(at[s].el, s);
    });
  }
  flip(false);
  const far = (a, b) => Math.abs((a & 7) - (b & 7)) + Math.abs((a >> 3) - (b >> 3));
  function position(b, move = [], fast = false) {
    el.classList.toggle('fast', fast);
    const loose = [];
    for (let s = 0; s < 64; s++) if (at[s] && at[s].p !== b[s]) { loose.push({ ...at[s], s }); at[s] = null; }
    for (let s = 0; s < 64; s++) {
      if (!b[s] || at[s]) continue;
      const near = loose.filter(l => l.p === b[s]).sort((x, y) => far(x.s, s) - far(y.s, s))[0];
      if (near) { loose.splice(loose.indexOf(near), 1); at[s] = { p: b[s], el: near.el }; put(near.el, s); continue; }
      const t = document.createElement('template'); t.innerHTML = pieceOf(b[s]);
      const piece = t.content.firstChild; put(piece, s); el.append(piece); at[s] = { p: b[s], el: piece };
    }
    for (const l of loose) { l.el.classList.add('taken'); setTimeout(() => l.el.remove(), 200); }
    last.forEach(s => squares[s].classList.remove('last')); last = move; last.forEach(s => squares[s].classList.add('last'));
  }
  return { squares, position, flip };
}

// ---- The board over a picture ----
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
// While the app works, random legal moves are played on it, and one square after another shows the photo.
function makeStage(n, canvas) {
  const frame = canvas.parentElement, cover = document.createElement('div');
  cover.className = 'cover plain'; cover.setAttribute('aria-hidden', 'true'); frame.append(cover);
  const board = makeBoard(cover), order = shuffle([...Array(64).keys()]);
  let game = new Chess(), timer = 0, moves = 0, lit = 0;
  function move() {
    if (shown !== n || document.hidden) return;
    const all = game.moves(), takes = all.filter(m => m.captured), from = takes.length && Math.random() < .5 ? takes : all;
    if (!all.length || game.dead() || ++moves > 160) { game = new Chess(); moves = 0; return board.position(game.b); }
    const m = from[Math.random() * from.length | 0]; game.make(m); board.position(game.b, [m.from, m.to]);
  }
  function setUp() {
    clearInterval(timer); game = new Chess(); moves = lit = 0;
    board.squares.forEach(s => s.classList.remove('lit')); board.position(game.b);
  }
  setUp();
  return {
    start(photo) {                                // an address of the 512 x 512 photo, if there is one
      setUp(); delete waiting[n];
      cover.classList.remove('gone'); cover.classList.toggle('plain', !photo); cover.style.setProperty('--photo', photo ? `url("${photo}")` : 'none');
      if (!calm.matches) timer = setInterval(move, 450);
      // On a phone the board is above the button; on a computer the progress bar may be below the window.
      const see = innerWidth <= 760 ? frame : $('b' + n);
      if (shown === n) see.scrollIntoView({ block: innerWidth <= 760 ? 'start' : 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
    },
    progress(p) { for (const to = Math.floor(p * 64); lit < to; lit++) board.squares[order[lit]].classList.add('lit'); },
    stop(clear) { setUp(); cover.classList.toggle('gone', !!clear); },          // clear: there is still a picture to see
    reveal(well) { clearInterval(timer); whenShown(n, () => { cover.classList.add('gone'); if (well) cheer(frame); }); },
  };
}
// The squares of a board fly off a new picture.
function reveal(n, canvas) {
  if (calm.matches) return;
  whenShown(n, () => {
    const cover = document.createElement('div'); cover.className = 'cover'; makeBoard(cover);
    canvas.parentElement.append(cover); cover.offsetWidth; cover.classList.add('gone');
    setTimeout(() => cover.remove(), 1200);
  });
}
function cheer(frame) {
  if (calm.matches) return;
  for (let i = 0; i < 16; i++) {
    const t = document.createElement('template'); t.innerHTML = pieceOf((i % 6 + 1) * (i % 2 ? 1 : -1));
    const el = t.content.firstChild; el.classList.add('cheer'); frame.append(el);
    const x = (i / 15 - .5) * 760 + Math.random() * 60, up = 380 + Math.random() * 380, turn = Math.random() * 500 - 250;
    el.animate([{ transform: 'translate(-50%,110%)' }, { transform: `translate(${x * .6 - 50}%,-${up}%) rotate(${turn * .6}deg)`, offset: .45, easing: 'cubic-bezier(.5,0,.8,.5)' }, { transform: `translate(${x - 50}%,120%) rotate(${turn}deg)` }],
      { duration: 1500 + Math.random() * 500, delay: 250 + i * 25, easing: 'cubic-bezier(.2,.6,.4,1)', fill: 'both' }).onfinish = () => el.remove();
  }
}

// ---- The viewer, which plays one game ----
const viewer = (() => {
  const board = makeBoard($('board')), slider = $('ply'), list = $('moves');
  let name = '', positions = [], played = [], cells = [], at = 0, timer = 0, inView = false;
  const ICON = { first: 'M5 4h3v16H5zM19 4v16L9 12z', back: 'M17 4v16L6 12z', play: 'M7 4v16l12-8z', pause: 'M6 4h4v16H6zM14 4h4v16h-4z', next: 'M7 4v16l11-8z', last: 'M16 4h3v16h-3zM5 4v16l10-8z' };
  const picture = k => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]}"/></svg>`;
  slider.insertAdjacentHTML('afterend', `<div class="keys">${[['first', 'First move'], ['back', 'Back one move'], ['play', 'Play'], ['next', 'Next move'], ['last', 'Last move']].map(([k, t]) => `<button type="button" id="v${k}" aria-label="${t}" title="${t}">${picture(k)}</button>`).join('')}</div>`);

  function go(n) {
    n = Math.max(0, Math.min(positions.length - 1, n));
    board.position(positions[n], played[n], Math.abs(n - at) > 1);
    cells[at]?.classList.remove('now'); at = n; slider.value = n;
    const c = cells[n]; c?.classList.add('now');
    if (c && (c.offsetTop < list.scrollTop || c.offsetTop + 28 > list.scrollTop + list.clientHeight)) list.scrollTop = c.offsetTop - list.clientHeight / 2;
    if (!n) list.scrollTop = 0;
    $('lm').textContent = `${name} after ${n} of ${positions.length - 1} half-moves`;
    if (n === positions.length - 1) play(false);
  }
  function play(on) {
    clearInterval(timer); timer = on ? setInterval(() => { if (inView && !document.hidden) go(at + 1); }, 600) : 0;
    const b = $('vplay'), t = on ? 'Pause' : 'Play'; b.innerHTML = picture(on ? 'pause' : 'play'); b.title = t; b.setAttribute('aria-label', t);
  }
  const step = n => () => { play(false); go(n()); };
  slider.oninput = step(() => +slider.value);
  $('vfirst').onclick = step(() => 0); $('vback').onclick = step(() => at - 1);
  $('vnext').onclick = step(() => at + 1); $('vlast').onclick = step(() => positions.length - 1);
  $('vplay').onclick = () => { if (timer) return play(false); if (at === positions.length - 1) go(0); play(true); };
  list.onclick = e => { const n = cells.indexOf(e.target); if (n > 0) { play(false); go(n); } };
  new IntersectionObserver(es => { inView = es[es.length - 1].isIntersecting; }).observe($('board'));

  return {
    open(file, sans) {                            // the game starts by itself
      const g = new Chess(); name = file; positions = [[...g.b]]; played = [[]];
      for (const s of sans) { const m = g.read(s, g.moves()); g.make(m); positions.push([...g.b]); played.push([m.from, m.to]); }
      list.innerHTML = sans.map((s, k) => (k % 2 ? '' : `<span class="no">${k / 2 + 1}.</span>`) + `<span>${s}</span>`).join('');
      cells = [null, ...list.querySelectorAll('span:not(.no)')]; at = 0;
      slider.max = sans.length; $('look').hidden = false;
      go(calm.matches ? Math.min(40, sans.length) : 0); play(!calm.matches);
    },
  };
})();

show(1);
return { show, whenShown, mark, busy, tween, pieceOf, makeBoard, makeStage, reveal, cheer, viewer, calm };
})();
