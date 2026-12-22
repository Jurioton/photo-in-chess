// The page: four parts that each take their own files. A finished part also hands its result to the next.
{
const $ = id => document.getElementById(id), state = { in2: null, in3: null, out3: null, in4: null };
const say = (n, text, bad) => { $('m' + n).textContent = text; $('m' + n).classList.toggle('bad', !!bad); };
const from = (n, text) => { $('i' + n).textContent = text; };
const makeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

const toImage = (w, h, px) => { const d = new ImageData(w, h); for (let i = 0, j = 0; i < px.length; i += 3) { d.data[j++] = px[i]; d.data[j++] = px[i + 1]; d.data[j++] = px[i + 2]; d.data[j++] = 255; } return d; };
const drawPixels = (c, w, h, px) => { c.width = w; c.height = h; c.getContext('2d').putImageData(toImage(w, h, px), 0, 0); };
const pngOf = (w, h, px) => { const c = makeCanvas(w, h); drawPixels(c, w, h, px); return new Promise(r => c.toBlob(r, 'image/png')); };
async function readImage(blob) {
  let bmp; try { bmp = await createImageBitmap(blob); } catch { throw new Error('This phone can’t open that image. Try a JPG or PNG.'); }
  const k = Math.min(1, 4096 / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const x = makeCanvas(w, h).getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(bmp, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, px = new Uint8Array(w * h * 3);
  for (let i = 0, j = 0; i < d.length; i += 4) { px[j++] = d[i]; px[j++] = d[i + 1]; px[j++] = d[i + 2]; }
  return { w, h, px, full: [bmp.width, bmp.height] };
}

// The photo's own size travels between parts 1, 2 and 3 in the file or folder name: "cat__512x341".
const label = p => `${p.title}__${p.w}x${p.h}`;
function readLabel(name) {
  const m = /^(.*)__(\d+)x(\d+)/.exec(name), w = m && +m[2], h = m && +m[3];
  return m && w >= 1 && h >= 1 && w <= 512 && h <= 512 ? { title: m[1] || 'photo', w, h } : { title: name.replace(/\.[^.]*$/, '') || 'photo', w: 512, h: 512 };
}
const cleanTitle = s => s.replace(/\.[^.]*$/, '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 60).trim() || 'photo';

// The app around this page saves, shares and picks files. Each question to it gets one answer.
const asks = new Map(); let lastAsk = 0;
const ask = (what, ...args) => new Promise((yes, no) => { asks.set(++lastAsk, { yes, no }); Phone[what](lastAsk, ...args); });
window.phoneAnswer = (id, how, text) => {
  const a = asks.get(id); if (!a) return; asks.delete(id);
  if (how === 'failed') a.no(new Error(text)); else a.yes(how === 'cancelled' ? null : text);
};
// The Back button. True if there was a dialog to close.
window.phoneBack = () => { const open = $('ask').open; if (open) $('ask').close(''); return open; };
const base64 = blob => new Promise((yes, no) => { const r = new FileReader(); r.onload = () => yes(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = no; r.readAsDataURL(blob); });

// Files from a picked folder or a .zip, as [{ path, blob }].
const unzip = async buffer => (await readZip(buffer)).map(f => ({ path: f.name, blob: new Blob([f.bytes]) }));
async function pickFolder() {                     // null if the user goes back
  let at; try { at = await ask('pickFolder'); } catch (e) { throw new Error(e.message || 'That folder can’t be read.'); }
  return at && unzip(await (await fetch(at)).arrayBuffer());
}
const base = path => path.split('/').pop();
const ofType = (files, ext) => files.filter(f => base(f.path).toLowerCase().endsWith(ext) && !base(f.path).startsWith('._') && !f.path.startsWith('__MACOSX/'));

const HOME = 'Photo in chess games';              // the same name as in Storage.java
async function save(n, name, blob) {              // a .zip becomes a folder in Download, a .png goes to Pictures
  const zip = name.endsWith('.zip');
  say(n, 'Saving.');
  try {
    const got = await ask(zip ? 'saveFolder' : 'savePhoto', zip ? name.slice(0, -4) : name, await base64(blob));
    say(n, zip ? `Saved in Download, in the folder “${HOME}”, as “${got}”.` : `Saved in Pictures, in the folder “${HOME}”.`);
  } catch { say(n, 'It was not saved. Check that the phone has free space.', true); }
}
async function share(n, name, blob) {
  try { await ask('share', name, await base64(blob)); } catch { say(n, 'It could not be shared.', true); }
}

// Runs a generator in short slices so the page stays responsive. A message, unlike a timer, isn't slowed
// down when another app is in front.
const channel = new MessageChannel();
const pause = () => new Promise(r => { channel.port1.onmessage = r; channel.port2.postMessage(0); });
let working = false;
const setWorking = on => { working = on; Phone.stayOn(on); document.body.classList.toggle('busy', on); refresh(); };
async function work(gen, bar) {
  bar.hidden = false; bar.value = 0;
  try {
    for (;;) {
      const stop = performance.now() + 40; let s;
      do { s = gen.next(); if (s.done) return s.value; } while (performance.now() < stop);
      bar.value = s.value; await pause();
    }
  } finally { bar.hidden = true; }
}
function refresh() {
  $('s1').disabled = working || !state.in2; $('s2').disabled = working || !state.in3;
  $('go3').disabled = working || !state.in3; $('s3').disabled = $('h3').disabled = working || !state.out3;
  $('go4').disabled = working || !state.in4; $('s4').disabled = $('h4').disabled = working || !state.out4;
  $('f3').disabled = $('f4').disabled = working;
  $('like').disabled = working;
}
const guard = (n, fn) => async e => {
  if (working) return;
  setWorking(true); if (e.target?.type === 'file') say(n, '');
  try { await fn(e.target); } catch (err) { say(n, err.message, true); }
  if (e.target?.type === 'file') e.target.value = '';
  setWorking(false);
};

// Part 1
async function resize(blob, name) {
  const p = await readImage(blob), s = { title: cleanTitle(name), ...toSquare(p.w, p.h, p.px) };
  drawPixels($('c1'), 512, 512, s.px);
  from(1, name); say(1, `${p.full.join(' × ')} is now ${s.w} × ${s.h} inside a 512 × 512 square.`);
  state.in2 = s; from(2, `Using ${label(s)}.png from part 1`); say(2, '');
  split(s);
}
$('f1').onchange = guard(1, el => el.files[0] && resize(el.files[0], el.files[0].name));
$('s1').onclick = guard(1, async () => save(1, label(state.in2) + '.png', await pngOf(512, 512, state.in2.px)));

// Part 2
function showParts(parts) {
  const x = $('c2').getContext('2d'); x.clearRect(0, 0, 1080, 1110); $('c2').style.background = 'transparent';
  const whole = makeCanvas(512, 512); whole.getContext('2d').putImageData(toImage(512, 512, joinParts(parts)), 0, 0);
  x.imageSmoothingEnabled = false;
  for (let i = 0; i < PARTS; i++) { const c = i % 8, r = i >> 3; x.drawImage(whole, c * 64, r * 32, 64, 32, c * 135.7, r * 69.7, 130, 65); }
}
function split(s) {
  const parts = splitSquare(s.px);
  showParts(parts); say(2, '128 parts are ready.');
  state.in3 = { title: s.title, w: s.w, h: s.h, parts };
  from(3, `Using ${label(s)} from part 2`);
}
$('f2').onchange = guard(2, async el => {
  if (!el.files[0]) return;
  const p = await readImage(el.files[0]);
  if (p.w !== 512 || p.h !== 512) throw new Error('This needs a 512 × 512 photo. Part 1 makes one.');
  from(2, el.files[0].name); split({ ...readLabel(el.files[0].name), px: p.px });
});
$('s2').onclick = guard(2, async () => {
  const p = state.in3, files = [];
  for (let i = 0; i < PARTS; i++) files.push({ name: `${label(p)}/${String(i + 1).padStart(3, '0')}.png`, bytes: new Uint8Array(await (await pngOf(PART_W, PART_H, p.parts[i])).arrayBuffer()) });
  await save(2, label(p) + '.zip', makeZip(files));
});

// Part 3
async function loadParts(all) {
  const files = ofType(all, '.png'), parts = Array(PARTS).fill(null);
  for (const f of files) {
    const n = /^(\d{3})\.png$/i.exec(base(f.path)); if (!n || +n[1] < 1 || +n[1] > PARTS) continue;
    const p = await readImage(f.blob); if (p.w !== PART_W || p.h !== PART_H) throw new Error(`${base(f.path)} is not 64 × 32 pixels.`);
    parts[+n[1] - 1] = p.px;
  }
  const gone = parts.flatMap((p, i) => p ? [] : [i + 1]);
  if (gone.length) throw new Error(gone.length === PARTS ? 'No parts found. They should be named 001.png to 128.png.' : `These parts are missing: ${gone.join(', ')}.`);
  const folder = files[0].path.split('/').slice(-2, -1)[0] || 'photo';
  state.in3 = { ...readLabel(folder), parts }; from(3, folder); say(3, '128 parts loaded.');
}
// The two ways to choose files for parts 3 and 4.
function picks(n, load) {
  $('f' + n).onclick = guard(n, async () => { const all = await pickFolder(); if (all) await load(all); });
  $('z' + n).onchange = guard(n, async el => { if (el.files[0]) await load(await unzip(await el.files[0].arrayBuffer())); });
}
picks(3, loadParts);

function drawAscii(x, a, X, Y, W, H) {            // one part, into the box X Y W H
  const cw = W / a.cw, ch = H / a.ch;
  x.font = `700 ${ch * 1.15}px ui-monospace, Menlo, Consolas, monospace`; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let i = 0; i < a.chars.length; i++) {
    const rgb = [0, 1, 2].map(k => a.rgb[3 * i + k]), left = X + i % a.cw * cw, top = Y + Math.floor(i / a.cw) * ch;
    x.fillStyle = `rgb(${rgb.map(v => v * .55 | 0)})`; x.fillRect(left, top, cw, ch);   // a dimmer cell behind it
    x.fillStyle = `rgb(${rgb})`; x.fillText(a.chars[i], left + cw / 2, top + ch / 2);
  }
}
let art = null, chosen = 59, positions = [];
function showGame(i) {
  chosen = i;
  const { ascii, files } = state.out3, a = ascii[i], sans = readPgn(files[i].text), x = $('c3').getContext('2d');
  x.drawImage(art, 0, 0); x.lineWidth = 10; x.strokeStyle = '#fff'; x.strokeRect(i % 8 * 256 + 5, (i >> 3) * 128 + 5, 246, 118);
  x.lineWidth = 4; x.strokeStyle = '#1746c7'; x.strokeRect(i % 8 * 256 + 5, (i >> 3) * 128 + 5, 246, 118);
  $('lt').textContent = `Part ${i + 1} in ASCII, ${a.per === 4 ? 'one character per 4 pixels' : 'one character per pixel'}`;
  drawAscii($('cl').getContext('2d'), a, 0, 0, 1280, 640);
  $('moves').textContent = sans.map((s, k) => k % 2 ? s : `${k / 2 + 1}. ${s}`).join(' '); $('moves').scrollTop = 0;
  const g = new Chess(); positions = [[...g.b]];
  for (const s of sans) { g.make(g.read(s, g.moves())); positions.push([...g.b]); }
  $('ply').max = sans.length; $('ply').value = Math.min(40, sans.length); $('look').hidden = false; showBoard();
}
function showBoard() {
  const n = +$('ply').value, b = positions[n];
  $('lm').textContent = `${state.out3.files[chosen].name} after ${n} of ${positions.length - 1} half-moves`;
  $('board').innerHTML = Array.from({ length: 64 }, (_, k) => { const s = (7 - (k >> 3)) * 8 + k % 8, p = b[s]; return `<span class="${(s >> 3) + s & 1 ? '' : 'd'}">${p ? (p > 0 ? '♙♘♗♖♕♔' : '♟♞♝♜♛♚')[Math.abs(p) - 1] + '\ufe0e' : ''}</span>`; }).join('');
}
$('ply').oninput = showBoard;
$('c3').onclick = e => { if (!state.out3) return; const r = $('c3').getBoundingClientRect(); showGame(Math.min(15, Math.floor((e.clientY - r.top) / r.height * 16)) * 8 + Math.min(7, Math.floor((e.clientX - r.left) / r.width * 8))); };
$('c3').onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[e.key]; if (!d || !state.out3) return; e.preventDefault(); if (chosen + d >= 0 && chosen + d < PARTS) showGame(chosen + d); };

function newPassword() {
  const p = $('pw').value;
  if ([...p].length < 8) throw new Error('Enter a password with at least 8 characters.');
  if (p !== $('pw2').value) throw new Error('The two passwords are not the same.');
  return p;
}
$('go3').onclick = guard(3, async () => {
  const password = newPassword();
  const p = state.in3; say(3, 'Making the games. This can take a few minutes on a phone. Keep the app open.');
  const r = await partsToGames(p.parts, p.w, p.h, password, $('like').value === 'size' ? 'size' : +$('like').value, g => work(g, $('b3')));
  state.out3 = { ...r, title: p.title };
  art = makeCanvas(2048, 2048); r.ascii.forEach((a, i) => drawAscii(art.getContext('2d'), a, i % 8 * 256, (i >> 3) * 128, 256, 128));
  const size = r.files.reduce((s, f) => s + f.text.length, 0), sorted = [...r.moves].sort((a, b) => a - b);
  $('n3a').textContent = (Math.floor(r.score * 1000) / 10).toFixed(1) + '%'; $('n3b').textContent = Math.round(size / 1000) + ' KB'; $('n3c').textContent = sorted[64] + ' moves'; $('n3').hidden = false;
  say(3, `128 games are ready. The longest has ${sorted[127]} moves. Tap a part to see its game.`);
  showGame(chosen);
  state.in4 = byName(r.files); state.title4 = p.title; state.out4 = null; from(4, `Using the ${p.title} folder from part 3`); say(4, '');
});
const gamesZip = () => { const o = state.out3; return [o.title + '.zip', makeZip(byName(o.files).map(f => ({ name: `${o.title}/${f.name}`, bytes: new TextEncoder().encode(f.text) })))]; };
$('s3').onclick = guard(3, () => save(3, ...gamesZip()));
$('h3').onclick = guard(3, () => share(3, ...gamesZip()));

// Part 4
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
picks(4, async all => {
  const files = ofType(all, '.pgn');
  if (!files.length) throw new Error('There are no .pgn games in it.');
  state.in4 = await Promise.all(files.map(async f => ({ name: base(f.path), text: await f.blob.text() })));
  state.title4 = cleanTitle((files[0].path.split('/').slice(-2, -1)[0] || 'photo') + '.x');
  state.out4 = null; from(4, `${state.title4}, ${files.length} games`); await rebuild();
});
async function rebuild() {
  let r, password = '';
  for (;;) {
    say(4, 'Reading the games.');
    r = await gamesToPhoto(state.in4, password, g => work(g, $('b4')));
    if (!r.locked) break;
    say(4, ''); password = await askPassword(r.locked === 'wrong');
    if (password === null) return say(4, 'The photo is still locked. Choose Rebuild photo to enter the password.');
  }
  const c = $('c4');
  drawPixels(c, r.w, r.h, r.px);
  const x = c.getContext('2d'), ox = 512 - r.w >> 1, oy = 512 - r.h >> 1;
  state.out4 = { ...r, title: state.title4 || state.out3?.title || 'photo' };
  for (const i of r.missing) { x.fillStyle = '#7c1d2c'; x.fillRect(i % 8 * 64 - ox, (i >> 3) * 32 - oy, 64, 32); if (r.sealed) continue; x.fillStyle = '#fff'; x.font = '600 16px sans-serif'; x.textAlign = 'center'; x.fillText(i + 1, i % 8 * 64 - ox + 32, (i >> 3) * 32 - oy + 22); }
  const hurt = r.damaged.map(d => `${d.name} (${d.why})`);
  if (!r.missing.length && !hurt.length) say(4, `All 128 games were read. The photo is ${r.w} × ${r.h}.`);
  else say(4, [r.missing.length && `${r.missing.length} of 128 parts are blank.`, r.lost.length && `No usable game for: ${r.lost.join(', ')}.`, hurt.length && `Files that could not be used: ${hurt.join(' ')}`].filter(Boolean).join(' '), true);
}
$('go4').onclick = guard(4, rebuild);
const photo = async () => { const o = state.out4; return [o.title + '.png', await pngOf(o.w, o.h, o.px)]; };
$('s4').onclick = guard(4, async () => save(4, ...await photo()));
$('h4').onclick = guard(4, async () => share(4, ...await photo()));

fetch('cat.jpg').then(r => r.blob()).then(b => guard(1, () => resize(b, 'cat.jpg'))({ target: null })).catch(() => {});
refresh();
}
