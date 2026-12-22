// The frontend. It shows the four parts and asks the backend to do the work.
// Each part takes its own files, and a finished part also hands its result to the next one.
{
const PARTS = 128, $ = id => document.getElementById(id);
const state = { png: null, parts: null, games: null, folder: null, photo: null, square: null };
const say = (n, text, how = '') => { $('m' + n).textContent = text; $('m' + n).className = 'msg ' + how; };      // how: 'win', 'bad' or nothing
const from = (n, text) => { $('i' + n).textContent = text; };
const makeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const stages = { 3: Theme.makeStage(3, $('c3')), 4: Theme.makeStage(4, $('c4')) };      // the boards over parts 3 and 4
const bytesOf = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));

// --- Talking to the backend.
async function send(path, body, password = '') {
  let res; try { res = await fetch('/api/' + path, body && { method: 'POST', body, headers: { 'X-Password': encodeURIComponent(password) } }); } catch { throw new Error('The server is not answering. Is it still running?'); }
  if (!res.ok) throw new Error((await res.json()).error);
  return res;
}
async function sendForFile(path, body) {          // -> { name, blob, ... }
  const res = await send(path, body);
  return { ...JSON.parse(decodeURIComponent(res.headers.get('X-File'))), blob: await res.blob() };
}
async function sendForJob(n, path, body, password, photo) {      // its board plays while the backend works
  const bar = $('b' + n), stage = stages[n]; let result;
  bar.hidden = false; bar.value = 0; stage.start(photo);
  try {
    const { job } = await (await send(path, body, password)).json();
    for (;;) {
      const s = await (await send('jobs/' + job)).json();
      if (s.error) throw new Error(s.error);
      if (s.result) return result = s.result;
      bar.value = s.progress; stage.progress(s.progress); await new Promise(r => setTimeout(r, 300));
    }
  } finally { bar.hidden = true; if (!result) stage.stop(n === 3 ? state.games : state.photo); }
}

// A chosen .zip goes as it is. A chosen folder is zipped first, keeping only files of the right type.
async function pack(input, ext) {
  const files = [...input.files];
  if (files.length === 1 && /\.zip$/i.test(files[0].name)) return { name: files[0].name, blob: files[0] };
  const keep = files.filter(f => f.name.toLowerCase().endsWith(ext));
  if (!keep.length) throw new Error(`There are no ${ext} files in that folder.`);
  const path = f => f.webkitRelativePath || f.name;
  return { name: path(keep[0]).split('/').slice(-2, -1)[0] || 'folder', blob: makeZip(await Promise.all(keep.map(async f => ({ name: path(f), bytes: new Uint8Array(await f.arrayBuffer()) })))) };
}
function save(name, blob) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

let working = false;
const setWorking = n => { working = !!n; Theme.busy(n); document.body.classList.toggle('busy', working); refresh(); };
function refresh() {
  for (const [id, ready] of [['s1', state.png], ['s2', state.parts], ['go3', state.parts], ['s3', state.games], ['go4', state.folder], ['s4', state.photo]]) $(id).disabled = working || !ready;
  $('like').disabled = working;
  [state.png, state.parts, state.games, state.photo].forEach((done, i) => Theme.mark(i + 1, done));
}
const guard = (n, fn) => async e => {
  const el = e.target;
  if (working || (el?.type === 'file' && !el.files.length)) return;
  setWorking(n); say(n, '');
  try { await fn(el); } catch (err) { say(n, err.message, 'bad'); }
  if (el?.type === 'file') el.value = '';
  setWorking(0);
};

// --- Part 1
async function resize(file, name) {
  const r = state.png = await sendForFile('resize?name=' + encodeURIComponent(name), file);
  const x = $('c1').getContext('2d'); x.drawImage(await createImageBitmap(r.blob), 0, 0); Theme.reveal(1, $('c1'));
  from(1, name); say(1, `${r.from.join(' × ')} is now ${r.to.join(' × ')} inside a 512 × 512 square.`, 'win');
  from(2, `Using ${r.name} from part 1`); await split(r.blob, r.name);
}
$('f1').onchange = guard(1, el => resize(el.files[0], el.files[0].name));
$('s1').onclick = () => save(state.png.name, state.png.blob);

// --- Part 2
async function split(file, name) {
  state.parts = await sendForFile('split?name=' + encodeURIComponent(name), file);
  const x = $('c2').getContext('2d'), whole = await createImageBitmap(file);
  if (state.square) URL.revokeObjectURL(state.square);
  state.square = URL.createObjectURL(file); x.imageSmoothingEnabled = false;
  Theme.tween(2, 900, t => {                      // the parts move away from each other
    const gx = 5.7 * t, gy = 4.7 * t, left = (1 - t) * 20, top = (1 - t) * 35;
    x.clearRect(0, 0, 1080, 1110);
    for (let i = 0; i < PARTS; i++) { const c = i % 8, r = i >> 3; x.drawImage(whole, c * 64, r * 32, 64, 32, left + c * (130 + gx), top + r * (65 + gy), 130, 65); }
  });
  say(2, '128 parts are ready.', 'win'); from(3, `Using ${state.parts.name} from part 2`);
}
$('f2').onchange = guard(2, async el => { const f = el.files[0]; await split(f, f.name); from(2, f.name); });
$('s2').onclick = () => save(state.parts.name, state.parts.blob);

// --- Part 3
$('f3').onchange = $('z3').onchange = guard(3, async el => { state.parts = await pack(el, '.png'); state.square = null; from(3, state.parts.name); });
function drawAscii(x, a, X, Y, W, H) {            // one part, into the box X Y W H
  const cw = W / a.cw, ch = H / a.ch;
  x.font = `700 ${ch * 1.15}px ui-monospace, Menlo, Consolas, monospace`; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let i = 0; i < a.chars.length; i++) {
    const rgb = [0, 1, 2].map(k => a.rgb[3 * i + k]), left = X + i % a.cw * cw, top = Y + Math.floor(i / a.cw) * ch;
    x.fillStyle = `rgb(${rgb.map(v => v * .55 | 0)})`; x.fillRect(left, top, cw, ch);   // a dimmer cell behind it
    x.fillStyle = `rgb(${rgb})`; x.fillText(a.chars[i], left + cw / 2, top + ch / 2);
  }
}
let art = null, chosen = 59;
function showGame(i) {
  chosen = i;
  const { ascii, files } = state.games, a = ascii[i], text = files[i].text.split('\n\n')[1], sans = text.split(/\s+/).filter(t => t && !/^(\d+\.|\*)$/.test(t)), x = $('c3').getContext('2d');
  x.drawImage(art, 0, 0); x.lineWidth = 14; x.strokeStyle = '#262421'; x.strokeRect(i % 8 * 256 + 5, (i >> 3) * 128 + 5, 246, 118);
  x.lineWidth = 8; x.strokeStyle = '#f3dc4e'; x.strokeRect(i % 8 * 256 + 5, (i >> 3) * 128 + 5, 246, 118);
  $('lt').textContent = `Part ${i + 1} in ASCII, ${a.per === 4 ? 'one character per 4 pixels' : 'one character per pixel'}`;
  drawAscii($('cl').getContext('2d'), a, 0, 0, 1280, 640);
  Theme.viewer.open(files[i].name, sans);
}
$('c3').onclick = e => { if (!state.games) return; const r = $('c3').getBoundingClientRect(); showGame(Math.min(15, Math.floor((e.clientY - r.top) / r.height * 16)) * 8 + Math.min(7, Math.floor((e.clientX - r.left) / r.width * 8))); $('look').scrollIntoView({ block: 'nearest', behavior: Theme.calm.matches ? 'auto' : 'smooth' }); };
$('c3').onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[e.key]; if (!d || !state.games) return; e.preventDefault(); if (chosen + d >= 0 && chosen + d < PARTS) showGame(chosen + d); };

function newPassword() {
  const p = $('pw').value;
  if ([...p].length < 8) throw new Error('Enter a password with at least 8 characters.');
  if (p !== $('pw2').value) throw new Error('The two passwords are not the same.');
  return p;
}
$('go3').onclick = guard(3, async () => {
  const password = newPassword();
  say(3, 'Making the games. This takes about 15 to 60 seconds.');
  const g = state.games = await sendForJob(3, 'games?goal=' + $('like').value, state.parts.blob, password, state.square);
  g.ascii.forEach(a => { a.rgb = bytesOf(a.rgb); });
  g.zip = makeZip([...g.files].sort((a, b) => a.name < b.name ? -1 : 1).map(f => ({ name: `${g.title}/${f.name}`, bytes: new TextEncoder().encode(f.text) })));
  art = makeCanvas(2048, 2048); g.ascii.forEach((a, i) => drawAscii(art.getContext('2d'), a, i % 8 * 256, (i >> 3) * 128, 256, 128));
  const size = g.files.reduce((s, f) => s + f.text.length, 0), sorted = [...g.moves].sort((a, b) => a - b);
  $('n3a').textContent = (Math.floor(g.score * 1000) / 10).toFixed(1) + '%'; $('n3b').textContent = Math.round(size / 1000) + ' KB'; $('n3c').textContent = sorted[64] + ' moves'; $('n3').hidden = false;
  say(3, `128 games are saved in ${g.folder}. Click a part to see its game.`, 'win');
  showGame(chosen); stages[3].reveal(true);
  state.folder = { name: g.title, blob: g.zip }; state.photo = null; stages[4].stop(); from(4, `Using the ${g.title} folder from part 3`); say(4, '');
});
$('s3').onclick = () => save(state.games.title + '.zip', state.games.zip);

// --- Part 4
// Asks for the password in a dialog. Gives null if it is cancelled.
function askPassword(wrong) {
  $('askm').textContent = wrong ? 'That password is wrong. Try again.' : 'These games are locked. Enter the password they were made with.';
  $('askm').classList.toggle('bad', wrong); $('askpw').value = ''; $('ask').returnValue = '';
  $('ask').showModal(); $('askpw').focus();
  return new Promise(done => { $('ask').onclose = () => { const p = $('askpw').value; $('askpw').value = ''; done($('ask').returnValue === 'ok' ? p : null); }; });
}
$('askok').onclick = () => $('ask').close('ok');
$('askno').onclick = () => $('ask').close('');
$('askpw').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('ask').close('ok'); } };
async function rebuild() {
  let r, password = '';
  for (;;) {
    say(4, 'Reading the games.');
    r = await sendForJob(4, 'retrieve', state.folder.blob, password);
    if (!r.locked) break;
    stages[4].stop(state.photo); say(4, ''); password = await askPassword(r.locked === 'wrong');
    if (password === null) return say(4, 'The photo is still locked. Choose Rebuild photo to enter the password.');
  }
  const c = $('c4');
  r.blob = new Blob([bytesOf(r.png)], { type: 'image/png' }); state.photo = r;
  c.width = r.w; c.height = r.h;
  const x = c.getContext('2d'), ox = 512 - r.w >> 1, oy = 512 - r.h >> 1;
  x.drawImage(await createImageBitmap(r.blob), 0, 0);
  x.font = '900 16px Nunito, sans-serif'; x.textAlign = 'center';
  for (const n of r.missing) { const X = (n - 1) % 8 * 64 - ox, Y = (n - 1 >> 3) * 32 - oy; x.fillStyle = '#3a611a'; x.fillRect(X, Y, 64, 32); if (!r.sealed) { x.fillStyle = '#fff'; x.fillText(n, X + 32, Y + 22); } }
  const whole = !r.missing.length && !r.damaged.length; stages[4].reveal(whole);
  if (whole) return say(4, `All 128 games were read. The photo is ${r.w} × ${r.h}.`, 'win');
  const hurt = r.damaged.map(d => `${d.name} (${d.why})`);
  say(4, [r.missing.length && `${r.missing.length} of 128 parts are blank.`, r.lost.length && `No usable game for: ${r.lost.join(', ')}.`, hurt.length && `Files that could not be used: ${hurt.join(' ')}`].filter(Boolean).join(' '), 'bad');
}
$('f4').onchange = $('z4').onchange = guard(4, async el => { state.folder = await pack(el, '.pgn'); state.photo = null; stages[4].stop(); from(4, state.folder.name); await rebuild(); });
$('go4').onclick = guard(4, rebuild);
$('s4').onclick = () => save(state.photo.title + '.png', state.photo.blob);

// Start with the sample photo.
fetch('cat.jpg').then(r => r.blob()).then(b => guard(1, () => resize(b, 'cat.jpg'))({ target: null })).catch(() => {});
refresh();
}
