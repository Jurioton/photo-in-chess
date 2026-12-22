{
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const use = (n, white) => `<svg viewBox="0 0 45 45" class="${white ? 'w' : 'b'}" aria-hidden="true"><use href="#p${n}"/></svg>`;
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------- Downloads ----------
// Set `live` to true once the files are in the latest GitHub release.
const RELEASE = 'https://github.com/Jurioton/photo-in-chess/releases/latest/download/';
const APPS = [
  { id: 'windows', name: 'Windows', piece: 4, needs: 'Windows 10 or 11, 64-bit. 130\u00a0MB', live: true, files: [['Download', 'Photo-in-Chess-Windows.exe']] },
  { id: 'mac', name: 'Mac', piece: 3, needs: 'macOS 13 or newer. Apple silicon means M1 or later. 130 to 138\u00a0MB', live: true, files: [['Apple silicon', 'Photo-in-Chess-Mac-arm64.dmg'], ['Intel', 'Photo-in-Chess-Mac-x64.dmg']] },
  { id: 'linux', name: 'Linux', piece: 2, needs: '.deb for Ubuntu, Debian and Mint, AppImage for others. 117 to 136\u00a0MB', live: true, files: [['Get the .deb', 'Photo-in-Chess-Linux.deb'], ['Get the AppImage', 'Photo-in-Chess-Linux.AppImage']] },
  { id: 'android', name: 'Android', piece: 1, needs: 'Android 10 or newer. For phones and tablets. 1.8\u00a0MB', live: true, files: [['Download', 'Photo-in-Chess-Android.apk']] },
];
const ua = navigator.userAgent;
const mine = /Android/.test(ua) ? 'android' : /iPhone|iPad/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1) ? '' : /Windows/.test(ua) ? 'windows' : /Mac/.test(ua) ? 'mac' : /Linux/.test(ua) && !/CrOS/.test(ua) ? 'linux' : '';
$('#apps').innerHTML = APPS.map(a => `<article class="app${a.id === mine ? ' mine' : ''}">
  <div class="art">${use(a.piece, true)}</div>${a.id === mine ? '<span class="you">Your device</span>' : ''}
  <h3>${a.name}</h3><p>${a.needs}</p>
  <div class="get">${a.live ? a.files.map(([t, f]) => `<a class="btn" href="${RELEASE + f}" aria-label="${t} for ${a.name}">${t}</a>`).join('') : '<span class="soon">Coming soon</span>'}</div></article>`).join('');
const ready = APPS.filter(a => a.live).length;
$('#ready').textContent = ready === APPS.length ? 'Free for all four systems. No account needed.' : ready ? `Free, with no account needed. ${APPS.filter(a => !a.live).map(a => a.name).join(' and ')} is on its way.` : 'The apps are being finished now. Each download appears here as soon as it is ready.';
if (APPS.some(a => a.id === mine && !a.live)) $('#get small').textContent = 'Coming soon for your device';
const help = mine && $('#help-' + mine);
if (help) help.open = true;
const my = APPS.find(a => a.id === mine && a.live);
if (my) {
  $('#get b').textContent = 'Download for ' + my.name;
  $('#get small').textContent = my.files.length > 1 ? 'Choose your version' : 'Free, no account needed';
  if (my.files.length === 1) $('#get').href = RELEASE + my.files[0][1];
}
// A new release gets its files one by one. Until a file is there, its button gives the one from the release before.
fetch('https://api.github.com/repos/Jurioton/photo-in-chess/releases?per_page=10').then(r => r.ok ? r.json() : []).then(list => {
  const files = list.filter(r => !r.draft && !r.prerelease).flatMap(r => r.assets);
  $$(`a[href^="${RELEASE}"]`).forEach(a => {
    const hit = files.find(f => RELEASE + f.name === a.href);
    if (hit) a.href = hit.browser_download_url;
  });
}).catch(() => {});                               // the ordinary links stay

// ---------- Playing and pausing ----------
let playing = !calm.matches;
const shown = new Set();
const watch = new IntersectionObserver(es => es.forEach(e => e.isIntersecting ? shown.add(e.target.id) : shown.delete(e.target.id)));
const setPlaying = on => {
  playing = on;
  document.body.classList.toggle('still', !on);
  $$('.pause').forEach(b => b.textContent = on ? 'Pause' : 'Play');
};
$$('.pause').forEach(b => b.onclick = () => setPlaying(!playing));

// ---------- Chess boards ----------
const BACK = [4, 2, 3, 5, 6, 3, 2, 4];
// The moves are known to be legal, so the board only has to carry them out.
function makeBoard(el) {
  const cells = [], pieces = Array(64).fill(null);
  let lit = [];
  for (let row = 0; row < 8; row++) for (let f = 0; f < 8; f++) {
    const c = document.createElement('div');
    c.className = 'sq' + ((row + f) % 2 ? ' d' : '');
    cells[(7 - row) * 8 + f] = c; el.append(c);
  }
  const place = (p, s) => p.el.style.transform = `translate(${(s & 7) * 100}%,${(7 - (s >> 3)) * 100}%)`;
  const take = s => { pieces[s]?.el.remove(); pieces[s] = null; };
  const shift = (from, to) => { take(to); pieces[to] = pieces[from]; pieces[from] = null; place(pieces[to], to); };
  const light = list => { lit.forEach(s => cells[s].classList.remove('last')); lit = list; lit.forEach(s => cells[s].classList.add('last')); };
  return {
    el, cells, light,
    setUp() {
      for (let s = 0; s < 64; s++) take(s);
      light([]);
      const put = (s, n, white) => { el.insertAdjacentHTML('beforeend', use(n, white)); pieces[s] = { el: el.lastElementChild, n, white }; place(pieces[s], s); };
      for (let f = 0; f < 8; f++) { put(f, BACK[f], true); put(8 + f, 1, true); put(48 + f, 1, false); put(56 + f, BACK[f], false); }
    },
    move(from, to, promo) {
      const p = pieces[from], side = (to & 7) - (from & 7);
      if (p.n === 1 && side && !pieces[to]) take(to + (p.white ? -8 : 8));            // en passant
      if (p.n === 6 && Math.abs(side) === 2) side > 0 ? shift(from + 3, from + 1) : shift(from - 4, from - 1);
      shift(from, to);
      if (promo) { p.n = promo; p.el.querySelector('use').setAttribute('href', '#p' + promo); }
      light([from, to]);
    },
  };
}

// ---------- The first board, where the photo shows through ----------
const board = makeBoard($('#board'));
board.cells.forEach((c, s) => {
  // The photo is 12 squares wide and 8 high; the board shows columns 2.5 to 10.5, where the eyes are.
  c.style.setProperty('--x', ((s & 7) + 2.5) / 11 * 100 + '%');
  c.style.setProperty('--y', (7 - (s >> 3)) / 7 * 100 + '%');
});
let ply = 0, wait = 0;
function move() {
  const [san, from, to] = GAME[ply++];
  board.move(+from, +to);
  for (const s of [from, to]) board.cells[s].classList.add('on');
  $('#now').textContent = `Move ${Math.ceil(ply / 2)}: ${san}`;
}
board.setUp();
for (let i = 0; i < 26; i++) move();
setInterval(() => {
  if (!playing || !shown.has('board') || document.hidden) return;
  if (wait) {
    if (!--wait) { board.setUp(); ply = 0; board.el.classList.remove('done'); board.cells.forEach(c => c.classList.remove('on')); $('#now').textContent = 'A new game'; }
    return;
  }
  move();
  if (ply === GAME.length) { board.el.classList.add('done'); board.light([]); $('#now').textContent = 'The whole photo is back'; wait = 9; }
}, 520);
watch.observe(board.el);

// ---------- The folder of games ----------
const list = OPENINGS.slice(0, 40).map((g, i) => `<p><b>${String(i + 1).padStart(3, '0')}.pgn</b>${g}</p>`).join('');
$('#files').innerHTML = list + list;

// ---------- The steps ----------
const stage = $('#stage'), ctx = stage.getContext('2d'), S = 1024, TW = 128, TH = 64;
const steps = $$('#steps button'), LONG = [3200, 2600, 4200, 4800, 4200], HOLD = 1500;
const layer = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c; };
const ease = t => t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);
const order = shuffle([...Array(128).keys()]);
const rank = []; order.forEach((t, i) => rank[t] = i);
const RAMP = ' .:-=+*coaexzUOQ8%B@#';
const PW = 902, PH = 600, PX = (S - PW) / 2, PY = (S - PH) / 2;       // the photo inside the square
let photo, plain, ascii, chess, step = 0, clock = 0, before = 0;

function makeLayers() {
  plain = layer(); let c = plain.getContext('2d');
  c.fillStyle = '#000'; c.fillRect(0, 0, S, S); c.drawImage(photo, PX, PY, PW, PH);
  // Coloured characters, drawn larger than in the app so they can be read.
  const N = 64, q = S / N, small = document.createElement('canvas'); small.width = small.height = N;
  const sc = small.getContext('2d'); sc.imageSmoothingQuality = 'high'; sc.drawImage(plain, 0, 0, N, N);
  const px = sc.getImageData(0, 0, N, N).data;
  ascii = layer(); c = ascii.getContext('2d'); c.fillStyle = '#100e0d'; c.fillRect(0, 0, S, S);
  c.font = '800 17px ui-monospace,Menlo,Consolas,monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let i = 0; i < N * N; i++) {
    const [r, g, b] = [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]], light = (r * .3 + g * .59 + b * .11) / 255;
    c.fillStyle = `rgb(${r * .45},${g * .45},${b * .45})`; c.fillRect(i % N * q, (i / N | 0) * q, q, q);
    c.fillStyle = `rgb(${Math.min(255, r * 1.35)},${Math.min(255, g * 1.35)},${Math.min(255, b * 1.35)})`;
    c.fillText(RAMP[Math.min(RAMP.length - 1, light * 1.3 * RAMP.length | 0)], (i % N + .5) * q, ((i / N | 0) + .5) * q);
  }
  // One small board and the first moves of a real game for every part.
  chess = layer(); c = chess.getContext('2d'); c.font = '700 13px ui-monospace,Menlo,Consolas,monospace'; c.textBaseline = 'middle';
  for (let t = 0; t < 128; t++) {
    const x = t % 8 * TW, y = (t / 8 | 0) * TH;
    c.fillStyle = '#4a453f'; c.fillRect(x, y, TW, TH);
    for (let k = 0; k < 64; k++) { c.fillStyle = ((k & 7) + (k >> 3)) % 2 ? '#709150' : '#eeecd3'; c.fillRect(x + 4 + (k & 7) * 7, y + 4 + (k >> 3) * 7, 7, 7); }
    for (let k = 0; k < 16; k++) for (const [white, r] of [[0, k >> 3], [1, 7 - (k >> 3)]]) {
      const shift = (t * 7 + k * 5) % 3 === 0 && k > 7 ? (white ? -2 : 2) : 0;
      c.fillStyle = white ? '#fff' : '#1d1b18'; c.beginPath(); c.arc(x + 7.5 + (k & 7) * 7, y + 7.5 + (r + shift) * 7, 2.7, 0, 7); c.fill();
      if (white) { c.strokeStyle = '#33302b'; c.lineWidth = .8; c.stroke(); }
    }
    c.fillStyle = '#f7f4ec';
    OPENINGS[t].split(' ').slice(0, 4).forEach((m, i) => c.fillText(m, x + 67, y + 11 + i * 14.5));
  }
}
// One part, turned over like a card when `turn` goes from 0 to 1.
function part(t, front, back, turn, gap) {
  const x = t % 8 * TW, y = (t / 8 | 0) * TH, k = Math.abs(1 - 2 * turn), w = (TW - gap) * k;
  if (w > .5) ctx.drawImage(turn < .5 ? front : back, x, y, TW, TH, x + TW / 2 - w / 2, y + gap / 2, w, TH - gap);
}
function draw(n, p) {
  ctx.clearRect(0, 0, S, S);
  if (n === 0) {
    const e = ease(p * 1.25), k = 1.7 - .7 * e;
    ctx.fillStyle = `rgba(0,0,0,${e})`; ctx.fillRect(0, 0, S, S);
    ctx.drawImage(photo, S / 2 - PW * k / 2, S / 2 - PH * k / 2, PW * k, PH * k);
    ctx.globalAlpha = ease(p * 4 - 3); ctx.fillStyle = '#fff'; ctx.font = '900 40px Nunito,sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('512 × 512', S / 2, 120); ctx.globalAlpha = 1;
    return;
  }
  for (let t = 0; t < 128; t++) {
    if (n === 1) {
      const e = ease(p * 2.2 - (t % 8 + (t >> 3)) / 22);
      part(t, plain, plain, 0, 8 * e);
      if (e > 0) {
        ctx.globalAlpha = e; ctx.fillStyle = '#fff'; ctx.font = '800 17px Nunito,sans-serif'; ctx.textAlign = 'left';
        ctx.fillText(t + 1, t % 8 * TW + 11, (t >> 3) * TH + 23); ctx.globalAlpha = 1;
      }
    } else if (n === 2) part(t, plain, ascii, ease(p * 6 - t / 128 * 5), 8);
    else if (n === 3) part(t, ascii, chess, ease(p * 6 - rank[t] / 128 * 5), 8);
    else part(t, chess, plain, ease(p * 7 - rank[t] / 128 * 5), 8 * (1 - ease(p * 7 - 6)));
  }
}
function go(n) {
  step = n; clock = 0;
  steps.forEach((b, i) => { b.toggleAttribute('aria-current', i === n); if (i === n) b.setAttribute('aria-current', 'step'); b.style.setProperty('--p', 0); });
  if (photo && !playing) draw(n, 1);
}
steps.forEach((b, i) => b.onclick = () => go(i));
function frame(now) {
  const dt = Math.min(60, now - before); before = now;
  if (playing && shown.has('stage')) {
    clock += dt;
    draw(step, Math.min(1, clock / LONG[step]));
    steps[step].style.setProperty('--p', Math.min(1, clock / (LONG[step] + HOLD)));
    if (clock > LONG[step] + HOLD) go((step + 1) % 5);
  }
  if (playing && shown.has('play')) watchOn(dt);
  requestAnimationFrame(frame);
}
const img = new Image();
img.onload = () => { photo = img; makeLayers(); readColours(); choose(0); go(0); if (!playing) go(3); watch.observe(stage); watch.observe(play.el); requestAnimationFrame(frame); };
img.src = 'step-1-resize.jpg';

// ---------- One game, one piece ----------
const SQ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', LASTS = 15000, REST = 3500;
const play = makeBoard($('#play')), where = $('#where').getContext('2d'), piece = $('#piece').getContext('2d');
const opened = new Set();
let game = 0, moves = [], done = 0, time = 0;
const picks = WATCH.map((g, i) => {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = g.label; b.onclick = () => choose(i);
  $('#pick').append(b); return b;
});
function choose(i) {
  game = i; done = 0; time = 0;
  moves = [...WATCH[i].moves.matchAll(/([\w-])([\w-])(?:!(\d))?/g)].map(m => [SQ.indexOf(m[1]), SQ.indexOf(m[2]), +m[3] || 0]);
  picks.forEach((b, k) => b.setAttribute('aria-pressed', k === i));
  play.setUp();
  if (playing) showGame(0); else { time = LASTS; showGame(moves.length); }
}
function showGame(upTo) {
  play.el.classList.toggle('fast', upTo - done > 1 || time > LASTS * .35);
  while (done < upTo) play.move(...moves[done++]);
  const g = WATCH[game], full = done === moves.length, t = g.part - 1, x = t % 8 * TW, y = (t >> 3) * TH;
  $('#count').textContent = `${g.file}, move ${Math.ceil(done / 2)} of ${Math.ceil(moves.length / 2)}`;
  if (full) opened.add(t);
  // The photo, dark except for the pieces whose games have been played.
  where.globalAlpha = 1; where.drawImage(plain, 0, 192, S, 640, 0, 0, S, 640);
  where.fillStyle = 'rgba(20,18,16,.78)'; where.fillRect(0, 0, S, 640);
  for (const o of opened) where.drawImage(plain, o % 8 * TW, (o >> 3) * TH, TW, TH, o % 8 * TW, (o >> 3) * TH - 192, TW, TH);
  where.strokeStyle = '#f3dc4e'; where.lineWidth = 6; where.strokeRect(x, y - 192, TW, TH);
  // The piece: one coloured character for 4 pixels, then the photo itself.
  piece.globalAlpha = 1; piece.fillStyle = '#262421'; piece.fillRect(0, 0, 1024, 512);
  const n = Math.floor(done / moves.length * 512);
  piece.font = '800 34px ui-monospace,Menlo,Consolas,monospace'; piece.textAlign = 'center'; piece.textBaseline = 'middle';
  for (let k = 0; k < n; k++) {
    const [r, gr, b] = cellColours[game][k], cx = (k & 31) * 32, cy = (k >> 5) * 32, l = (r * .3 + gr * .59 + b * .11) / 255;
    piece.fillStyle = `rgb(${r * .5},${gr * .5},${b * .5})`; piece.fillRect(cx, cy, 32, 32);
    piece.fillStyle = `rgb(${Math.min(255, r * 1.3)},${Math.min(255, gr * 1.3)},${Math.min(255, b * 1.3)})`;
    piece.fillText(RAMP[Math.min(RAMP.length - 1, l * 1.3 * RAMP.length | 0)], cx + 16, cy + 17);
  }
  if (full) { piece.globalAlpha = playing ? ease((time - LASTS) / 900) : 1; piece.drawImage(plain, x, y, TW, TH, 0, 0, 1024, 512); }
}
let cellColours;
function readColours() {
  const c = document.createElement('canvas'); c.width = 32; c.height = 16;
  const k = c.getContext('2d', { willReadFrequently: true }); k.imageSmoothingQuality = 'high';
  cellColours = WATCH.map(g => {
    const t = g.part - 1; k.drawImage(plain, t % 8 * TW, (t >> 3) * TH, TW, TH, 0, 0, 32, 16);
    const d = k.getImageData(0, 0, 32, 16).data;
    return Array.from({ length: 512 }, (_, i) => [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]);
  });
}
// The game starts slowly enough to follow and then speeds up.
function watchOn(dt) {
  time += dt;
  if (time > LASTS + REST) return choose((game + 1) % WATCH.length);
  if (done === moves.length && time > LASTS + 1000) return;
  const upTo = Math.min(moves.length, Math.ceil(moves.length * (time / LASTS) ** 3 + time / 450));
  if (upTo !== done || done === moves.length) showGame(upTo);
}

// ---------- The app's screens ----------
const looks = $$('#looks button'), shots = $$('#shots > *');
let look = 0, turnAt = 0;
function showLook(n) {
  look = n; turnAt = Date.now() + 6000;
  looks.forEach((b, i) => i === n ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'));
  shots.forEach((s, i) => { s.classList.toggle('on', i === n); s.setAttribute('aria-hidden', i !== n); });
}
let chosen = false;                               // once someone picks a screen, it stays
looks.forEach((b, i) => b.onclick = () => { chosen = true; showLook(i); });
showLook(0);
setInterval(() => { if (playing && !chosen && shown.has('shots') && Date.now() > turnAt) showLook((look + 1) % shots.length); }, 500);
watch.observe($('#shots'));

// ---------- Losing games ----------
// Rows 3 to 12 of the 16, the ones that show the photo.
const tiles = $('#tiles'), all = [];
for (let r = 3; r < 13; r++) for (let c = 0; c < 8; c++) {
  const el = document.createElement('span');
  const x = 30.5, y = 106, w = 451, h = 300;                         // the photo in the 512 square
  el.style.cssText = `background-color:#000;background-repeat:no-repeat;background-size:${w / 64 * 100}% ${h / 32 * 100}%;background-position:${(c * 64 - x) / (w - 64) * 100}% ${(r * 32 - y) / (h - 32) * 100}%;--r:${Math.random() * 120 - 60 | 0}deg`;
  tiles.append(el); all.push(el);
}
const tell = () => {
  const n = all.filter(e => e.classList.contains('gone')).length;
  $('#left').textContent = n ? `${128 - n} of 128 games left. ${n === 1 ? 'One part is' : n + ' parts are'} missing.` : 'All 128 games are here.';
};
tiles.onclick = e => { if (e.target !== tiles) { e.target.classList.add('gone'); tell(); } };
$('#drop').onclick = () => { shuffle(all.filter(e => !e.classList.contains('gone'))).slice(0, 5).forEach((e, i) => setTimeout(() => { e.classList.add('gone'); tell(); }, calm.matches ? 0 : i * 110)); };
$('#restore').onclick = () => { all.forEach(e => e.classList.remove('gone')); tell(); };

// ---------- 128 factorial ----------
let f = 1n; for (let i = 2n; i <= 128n; i++) f *= i;
const digits = f.toLocaleString('en-US'), orders = $('#orders');
const spin = done => [...digits].map((d, i) => d === ',' ? ',\u200b' : i < done ? d : Math.random() * 10 | 0).join('');
orders.textContent = spin(digits.length);
new IntersectionObserver((es, o) => {
  if (!es[0].isIntersecting) return;
  o.disconnect(); if (!playing) return;
  let done = 0; const t = setInterval(() => { done += 5; orders.textContent = spin(done); if (done >= digits.length) clearInterval(t); }, 45);
}, { threshold: .4 }).observe(orders);

// ---------- Sections rising into place ----------
if (playing) {
  const rise = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.remove('wait'); rise.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
  $$('.reveal').forEach(e => { if (e.getBoundingClientRect().top > innerHeight) { e.classList.add('wait'); rise.observe(e); } });
}
setPlaying(playing);
calm.addEventListener('change', () => setPlaying(!calm.matches));
}
