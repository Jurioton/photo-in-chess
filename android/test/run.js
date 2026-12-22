// Drives the debug app on a connected phone or emulator: the page through its debugging port, and Android's
// own screens (file pickers, share sheet) through uiautomator. Needs adb and Node.js 22, and no libraries.
// node android/test/run.js <app-debug.apk> <folder for screenshots and logs>
const { execFileSync } = require('child_process'), fs = require('fs'), path = require('path'), assert = require('assert');
const { partsToGames, gamesToPhoto, byName } = require('../../backend/lib/games');
const { splitSquare } = require('../../backend/lib/split');
const { makeZip } = require('../../shared/zip');
const [, , apk, out] = process.argv, APP = 'com.jurioton.photoinchess', HOME = 'Photo in chess games', PASSWORD = 'correct horse';
fs.mkdirSync(out, { recursive: true });
const adb = (...a) => execFileSync('adb', a, { maxBuffer: 1 << 28 });
const shell = cmd => adb('shell', cmd).toString();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const say = (...a) => console.log(((Date.now() - began) / 1000).toFixed(0).padStart(4) + 's', ...a), began = Date.now();
let shots = 0;
const shot = name => fs.writeFileSync(path.join(out, `${String(++shots).padStart(2, '0')}-${name}.png`), adb('exec-out', 'screencap', '-p'));
async function until(what, test, seconds = 30) {
  for (const end = Date.now() + seconds * 1000; ;) {
    const r = await test(); if (r) return r;
    if (Date.now() > end) throw new Error('Waited too long for ' + what);
    await sleep(400);
  }
}

// ---- The page ----
let socket, calls, id = 0, finished = false;
async function connect() {
  const pid = await until('the app', () => { try { return shell(`pidof ${APP}`).trim(); } catch { return ''; } });
  adb('forward', 'tcp:9333', `localabstract:webview_devtools_remote_${pid}`);
  const page = await until('the page', async () => { try { return (await (await fetch('http://127.0.0.1:9333/json')).json()).find(t => t.url.includes('index.html')); } catch { return null; } });
  socket = new WebSocket(page.webSocketDebuggerUrl.replace(/ws:\/\/[^/]*/, 'ws://127.0.0.1:9333')); calls = new Map();
  await new Promise((yes, no) => { socket.onopen = yes; socket.onerror = no; });
  const own = socket; own.onclose = () => { if (own !== socket || finished) return; for (const answer of calls.values()) answer({ error: 'The page closed.' }); };
  socket.onmessage = m => { const d = JSON.parse(m.data); calls.get(d.id)?.(d); calls.delete(d.id); };
}
async function page(expression) {
  if (socket.readyState !== WebSocket.OPEN) throw new Error('The page closed.');
  const d = await new Promise(r => { calls.set(++id, r); socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } })); });
  if (d.error || d.result.exceptionDetails) throw new Error(JSON.stringify(d.error || d.result.exceptionDetails));
  return d.result.result.value;
}
const open = n => page(`document.querySelector('.tab[data-go="${n}"]').click()`);          // the screen of one part
const click = what => page(`document.getElementById('${what}').click()`);
const text = what => page(`document.getElementById('${what}')?.textContent || ''`);     // '' while the page is still loading
const idle = seconds => until('the page to finish', () => page(`!document.body.classList.contains('busy')`), seconds);
const pixels = async what => Buffer.from(await page(`(() => { const c = document.getElementById('${what}'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = ''; for (let i = 0; i < d.length; i += 4) s += String.fromCharCode(d[i], d[i + 1], d[i + 2]); return btoa(s); })()`), 'base64');
// A picked file reaches the page a moment after the picker closes, and its name is shown when it has been read.
const chosen = async (n, name) => { await until(name + ' in the page', async () => (await text('i' + n)).startsWith(name)); await idle(); };
const expect = async (n, pattern) => { const t = await text('m' + n); say(`part ${n}:`, t); assert.match(t, pattern); };

// ---- Android's own screens ----
function screen() {
  let xml;                                          // a busy screen can't be read, and must not leave the last one behind
  try { xml = shell('rm -f /sdcard/screen.xml; uiautomator dump /sdcard/screen.xml >/dev/null 2>&1; cat /sdcard/screen.xml 2>/dev/null'); } catch { return []; }
  return [...xml.matchAll(/<node [^>]*>/g)].map(([n]) => {
    const get = k => (new RegExp(` ${k}="([^"]*)"`).exec(n) || [])[1] || '', [x0, y0, x1, y1] = get('bounds').match(/\d+/g).map(Number);
    return { text: get('text'), about: get('content-desc'), app: get('package'), x: x0 + x1 >> 1, y: y0 + y1 >> 1 };
  });
}
async function tap(pattern) {
  let looks = 0;
  const n = await until(`"${pattern}" on the screen`, () => {
    const all = screen(), n = all.find(n => n.app !== APP && (pattern.test(n.text) || pattern.test(n.about) && !/^Preview/.test(n.about)));
    if (!n && all.length && ++looks % 3 === 0) shell('input swipe 500 1700 500 900 400');       // it may be further down
    return n;
  }, 60);
  // Android 12 reports no position for the button under a long list, so tap where it is: at the bottom.
  if (!n.x && !n.y) { const [w, h] = shell('wm size').match(/\d+x\d+/)[0].split('x'); n.x = w / 2 | 0; n.y = h * .915 | 0; }
  shell(`input tap ${n.x} ${n.y}`); await sleep(1200);
}
// Android 15's picker can leave the last folders on the screen out of what it reports. Their place follows from
// the first three, because the grid has two columns in the order of the names.
async function tapUnlisted(folder) {
  const all = screen(), names = shell('ls -p /sdcard').split('\n').filter(f => f.endsWith('/')).map(f => f.slice(0, -1));
  const [a, b, c] = names.slice(0, 3).map(f => all.find(n => n.text === f)), i = names.findIndex(f => folder.test(f));
  if (i < 0 || all.some(n => folder.test(n.text)) || !a || !b || !c || a.y !== b.y || a.x !== c.x) return false;
  say('not reported by the picker:', names[i]);
  shell(`input tap ${i % 2 ? b.x : a.x} ${a.y + (i >> 1) * (c.y - a.y)}`); await sleep(1200);
  return true;
}
// The picker starts wherever it was last, so go to a file by way of the menu: device, then folders.
async function pick(folders, file) {
  await until('the picker', () => screen().some(n => /documentsui/.test(n.app)));
  for (let i = 0; i < 4; i++) {                     // the menu can close again while the pictures are still loading
    await tap(/^Show roots$/); await tap(/sdk_gphone|Android SDK|^Internal storage$/i); await sleep(2000);
    if (screen().some(n => folders[0].test(n.text) || /^Alarms$/.test(n.text))) break;      // the device's folders
    shot('menu-again');
  }
  if (await tapUnlisted(folders[0])) folders = folders.slice(1);
  for (const f of folders) await tap(f);
  await tap(file);
  for (let i = 0; i < 4 && screen().some(n => /documentsui/.test(n.app) && file.test(n.text)); i++) await tap(file);
}

// The folder picker opens in the folder that the app saves to. A tap is lost if the list is still loading.
async function pickFolder(name) {
  await tap(name);
  for (let i = 0; i < 6; i++) {
    await tap(/^use this folder$/i); await sleep(2000);
    if (screen().some(n => /^allow$/i.test(n.text))) break;
    shot('folder-again');
  }
  await tap(/^allow$/i);
}

(async () => {
  // Another photo, and a folder of games made by the computer version from it.
  const { w, h, px } = { w: 512, h: 512, px: Uint8Array.from({ length: 512 * 512 * 3 }, (_, i) => { const p = i / 3 | 0, x = p % 512, y = p >> 9; return [x / 2, y / 2, 128 + 100 * Math.sin(x / 30) * Math.cos(y / 40)][i % 3]; }) };
  const run = g => { for (;;) { const s = g.next(); if (s.done) return s.value; } };
  const made = await partsToGames(splitSquare(px), w, h, PASSWORD, .9, async g => run(g));
  const zip = path.join(out, 'from-computer.zip');
  fs.writeFileSync(zip, Buffer.from(await makeZip(byName(made.files).map(f => ({ name: 'waves/' + f.name, bytes: Buffer.from(f.text) }))).arrayBuffer()));
  shell('mkdir -p /sdcard/Download/test');
  adb('push', zip, '/sdcard/Download/test/from-computer.zip');
  adb('push', path.join(out, 'holiday.heic'), '/sdcard/Download/test/holiday.heic');

  adb('install', '-r', apk); shell(`am start -W -n ${APP}/.MainActivity`); await connect();
  say(await page('navigator.userAgent'));
  await until('the sample photo', async () => /ready/.test(await text('m2'))); shot('start');
  const net = await page(`fetch('https://example.com/', { mode: 'no-cors' }).then(r => 'reached', () => 'blocked')`);
  assert.strictEqual(net, 'blocked');

  say('A HEIC photo from the phone');
  await click('f1'); await sleep(2000); shot('picker'); await pick([/^Download$/, /^test$/], /holiday/); await chosen(1, 'holiday');
  await expect(1, /^1200 × 800 is now 512 × 341/); shot('heic');

  say('Parts 1 and 2: save, then choose what was saved');
  await click('s1'); await idle(); await expect(1, /^Saved in Pictures/);
  await click('s2'); await idle(); await expect(2, /^Saved in Download/);
  assert.strictEqual(shell(`ls "/sdcard/Download/${HOME}/holiday__512x341" | wc -l`).trim(), '128');
  assert.match(shell(`ls "/sdcard/Pictures/${HOME}"`), /^holiday__512x341\.png/);
  const small = await pixels('c1');
  await page(`document.getElementById('i2').textContent = ''`);
  await click('f2'); await pick([/^Pictures$/, new RegExp(HOME)], /holiday__512x341/); await chosen(2, 'holiday');
  assert.strictEqual(await text('i2'), 'holiday__512x341.png');
  await expect(2, /ready/);
  await click('f3'); await until('the folder picker', () => screen().some(n => /documentsui/.test(n.app))); shot('folder-picker');
  await pickFolder(/holiday__512x341/); await idle();
  await expect(3, /^128 parts loaded/);

  say('Part 3 at the usual setting');
  await click('pwmake'); assert.match(await text('strengtht'), /^Strong/); await click('pwcopy'); await sleep(1000);
  await open(3); await page('document.querySelector("#pw").scrollIntoView()'); await sleep(500); shot('password-help');
  assert.match(await text('pwsaid'), /^Copied/);
  await page(`document.getElementById('pw').value = document.getElementById('pw2').value = '${PASSWORD}'`);
  let t = Date.now(); await click('go3'); await sleep(3000); shot('making');
  shell('input keyevent HOME'); await sleep(5000); shell(`am start -n ${APP}/.MainActivity`);     // another app for a moment
  await idle(900); say('took', (Date.now() - t) / 1000, 's;', await text('n3a'), await text('n3b')); await expect(3, /^128 games are ready/); shot('games');
  await page('document.querySelector("#look").scrollIntoView()'); await sleep(500); shot('board');
  await click('s3'); await idle(); await expect(3, /as “holiday”/);
  await click('s3'); await idle(); await expect(3, /as “holiday \(2\)”/);
  assert.strictEqual(shell(`ls "/sdcard/Download/${HOME}/holiday (2)" | wc -l`).trim(), '128');
  await click('h3'); await sleep(4000); shot('share'); assert(screen().some(n => n.app !== APP && /holiday\.zip|share|nearby|bluetooth|drive/i.test(n.text + n.about)), 'no share sheet');
  shell('input keyevent BACK'); await sleep(1500);

  say('Turning the phone keeps the games');
  shell('settings put system accelerometer_rotation 0; settings put system user_rotation 1'); await sleep(2500); shot('sideways');
  await expect(3, /as “holiday \(2\)”/); shell('settings put system user_rotation 0'); await sleep(2000);

  say('The computer version opens the games made on the phone');
  adb('pull', `/sdcard/Download/${HOME}/holiday`, out);
  const files = fs.readdirSync(path.join(out, 'holiday')).map(name => ({ name, text: fs.readFileSync(path.join(out, 'holiday', name), 'utf8') }));
  const back = await gamesToPhoto(files, PASSWORD, async g => run(g));
  assert.deepStrictEqual([files.length, back.missing.length, back.w, back.h], [128, 0, 512, 341]);
  const error = (a, b, skip = 0) => { let s = 0; for (let i = 0; i < b.length; i++) s += Math.abs(a[i + skip] - b[i]); return s / b.length; };
  say('average difference from the resized photo:', error(small, back.px, (512 - 341 >> 1) * 512 * 3).toFixed(2), 'of 255');
  assert(error(small, back.px, (512 - 341 >> 1) * 512 * 3) < 4);

  say('Part 4 in a fresh start of the app');
  shell(`am force-stop ${APP}`); shell(`am start -W -n ${APP}/.MainActivity`); await connect();
  await until('the sample photo', async () => /ready/.test(await text('m2')));
  await click('f4'); await pickFolder(/^holiday$/);
  await until('the password box', () => page(`document.getElementById('ask').open`)); await sleep(1000); shot('password');
  await page(`document.getElementById('askpw').value = 'wrong one'`); await click('askok');
  await until('the wrong password', async () => /wrong/.test(await text('askm')));
  shell('input keyevent BACK'); await sleep(800);                                                // closes the keyboard or the box
  if (await page(`document.getElementById('ask').open`)) { shell('input keyevent BACK'); await sleep(800); }
  assert.strictEqual(await page(`document.getElementById('ask').open`), false);
  await click('go4'); await until('the password box', () => page(`document.getElementById('ask').open`));
  await page(`document.getElementById('askpw').value = '${PASSWORD}'`); await click('askok'); await idle(300); await expect(4, /^All 128 games were read/);
  const phone = await pixels('c4');
  assert(back.px.every((v, i) => v === phone[i]), 'the phone and the computer rebuilt different photos');
  await open(4); await sleep(500); shot('rebuilt');
  await click('s4'); await idle(); await expect(4, /^Saved in Pictures/);

  say('Chess against Stockfish');
  await open(5); await sleep(800); shot('play-levels');
  for (const level of ['easy', 'medium', 'hard']) {
    await page(`document.querySelector('.choice [value=${level}]').click()`); await click('play-start');
    for (const [n, from, to] of [[2, 'e2', 'e3'], [4, 'a2', 'a3']]) {
      for (const s of [from, to]) await page(`document.querySelector('[data-square=${s}]').click()`);
      await until('Stockfish', () => page(`document.querySelectorAll('#play-moves span').length === ${n}`), 60);
    }
    say(level + ':', (await text('play-moves')).trim()); await sleep(500); if (level === 'hard') shot('play');
    await click('play-new');
  }

  say('Games made by the computer version, from a .zip');
  await click('z4'); await pick([/^Download$/, /^test$/], /from-computer/);
  await until('the password box', () => page(`document.getElementById('ask').open`));
  await page(`document.getElementById('askpw').value = '${PASSWORD}'`); await click('askok'); await idle(300); await expect(4, /^All 128 games were read/);
  const wave = await pixels('c4'); assert.strictEqual(wave.length, px.length); assert(error(px, wave) < 8);
})().then(() => say('Everything passed.'), e => {
  console.error(e); process.exitCode = 1;
  try { shot('failed'); say('in front:', shell('dumpsys window | grep -E "mCurrentFocus|mFocusedApp"').trim(), '\n  on the screen:', JSON.stringify(screen().filter(n => n.text || n.about).map(n => [n.app, n.text || n.about]))); } catch { }
})
  .finally(() => {
    finished = true; socket?.close();
    const log = adb('logcat', '-d').toString(); fs.writeFileSync(path.join(out, 'log.txt'), log);
    if (process.exitCode) console.log(log.split('\n').filter(l => /photoinchess|AndroidRuntime|FATAL|lowmemorykiller|chromium/.test(l)).slice(-60).join('\n'));
  });
