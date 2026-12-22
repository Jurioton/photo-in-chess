// The four parts. Each takes files and gives files, so each can be used without the others.
const fs = require('fs/promises'), path = require('path');
const { decode, encode } = require('./images');
const { SIDE, toSquare } = require('./lib/resize');
const { PARTS, PART_W, PART_H, splitSquare } = require('./lib/split');
const { partsToGames, gamesToPhoto, byName, checkPassword } = require('./lib/games');
const { makeZip, readZip } = require('../shared/zip');

const OUTPUT = process.env.GAMES_DIR || path.join(__dirname, '..', 'games');   // the desktop app sets GAMES_DIR

// The photo's own size inside the square travels in the name between parts 1, 2 and 3: "cat__512x341".
const cleanTitle = s => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 60).trim() || 'photo';
const noExt = s => s.replace(/\.[^.]*$/, '');
function readLabel(name) {
  const m = /^(.*)__(\d+)x(\d+)/.exec(name), w = m && +m[2], h = m && +m[3];
  return m && w >= 1 && h >= 1 && w <= SIDE && h <= SIDE ? { title: cleanTitle(m[1]), w, h } : { title: cleanTitle(name), w: SIDE, h: SIDE };
}
const base = p => p.split('/').pop();
const folderOf = p => p.split('/').slice(-2, -1)[0];
async function unzip(buffer, ext) {
  const files = await readZip(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.length));
  return files.filter(f => base(f.name).toLowerCase().endsWith(ext) && !base(f.name).startsWith('._') && !f.name.startsWith('__MACOSX/'));
}
const zipBuffer = async files => Buffer.from(await makeZip(files).arrayBuffer());

// Runs a generator in short slices, so the server can answer other requests meanwhile.
async function run(gen, progress) {
  for (;;) {
    const stop = Date.now() + 40; let s;
    do { s = gen.next(); if (s.done) return s.value; } while (Date.now() < stop);
    progress(s.value); await new Promise(setImmediate);
  }
}

// Part 1: a photo -> 512x512 PNG.
async function resize(photo, name) {
  const p = await decode(photo), s = toSquare(p.w, p.h, p.px);
  return { name: `${cleanTitle(noExt(name))}__${s.w}x${s.h}.png`, data: await encode(SIDE, SIDE, s.px), from: [p.w, p.h], to: [s.w, s.h] };
}

// Part 2: a 512x512 PNG -> .zip folder with 001.png to 128.png.
async function split(png, name) {
  const p = await decode(png);
  if (p.w !== SIDE || p.h !== SIDE) throw new Error('This needs a 512 × 512 photo. Part 1 makes one.');
  const { title, w, h } = readLabel(noExt(name)), folder = `${title}__${w}x${h}`;
  const files = await Promise.all(splitSquare(p.px).map(async (px, i) => ({ name: `${folder}/${String(i + 1).padStart(3, '0')}.png`, bytes: await encode(PART_W, PART_H, px) })));
  return { name: folder + '.zip', data: await zipBuffer(files) };
}

// Part 3: a .zip of parts and a password -> 128 locked games, saved in <OUTPUT>/<photo name>/.
async function makeGames(zip, password, goal, progress) {
  checkPassword(password);
  const files = await unzip(zip, '.png'), parts = Array(PARTS).fill(null);
  for (const f of files) {
    const n = /^(\d{3})\.png$/i.exec(base(f.name));
    if (!n || +n[1] < 1 || +n[1] > PARTS) continue;
    const p = await decode(Buffer.from(f.bytes));
    if (p.w !== PART_W || p.h !== PART_H) throw new Error(`${base(f.name)} is not 64 × 32 pixels.`);
    parts[+n[1] - 1] = p.px;
  }
  const gone = parts.flatMap((p, i) => p ? [] : [i + 1]);
  if (gone.length === PARTS) throw new Error('No parts found. They should be named 001.png to 128.png.');
  if (gone.length) throw new Error(`These parts are missing: ${gone.join(', ')}.`);
  const { title, w, h } = readLabel(folderOf(files[0].name) || 'photo');
  const r = await partsToGames(parts, w, h, password, goal, g => run(g, progress));
  const folder = await newFolder(title);
  for (const f of byName(r.files)) await fs.writeFile(path.join(folder, f.name), f.text);
  return {
    title: path.basename(folder), folder, files: r.files, moves: r.moves, score: r.score,
    ascii: r.ascii.map(a => ({ per: a.per, cw: a.cw, ch: a.ch, chars: a.chars, rgb: Buffer.from(a.rgb).toString('base64') })),
  };
}
async function newFolder(title) {                 // never writes over an earlier folder
  await fs.mkdir(OUTPUT, { recursive: true });
  for (let n = 1; ; n++) {
    const dir = path.join(OUTPUT, n === 1 ? title : `${title} (${n})`);
    try { await fs.mkdir(dir); return dir; } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
}

// Part 4: a .zip of games and their password -> the photo, or { locked } if the password is missing or wrong.
async function retrieve(zip, password, progress) {
  const files = await unzip(zip, '.pgn');
  if (!files.length) throw new Error('There are no .pgn games in it.');
  const r = await gamesToPhoto(files.map(f => ({ name: base(f.name), text: new TextDecoder().decode(f.bytes) })), password, g => run(g, progress));
  if (r.locked) return r;
  return {
    title: cleanTitle(folderOf(files[0].name) || 'photo'), w: r.w, h: r.h, count: files.length, missing: r.missing.map(i => i + 1), lost: r.lost, damaged: r.damaged, sealed: r.sealed,
    png: (await encode(r.w, r.h, r.px)).toString('base64'),
  };
}

module.exports = { resize, split, makeGames, retrieve };
