// Checks a built or installed desktop app from start to finish:
//   node desktop/test.js "<path of the app's program>"
// Without a path it starts the app from this folder.
const { _electron } = require('playwright-core'), sharp = require('sharp');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');

const program = process.argv[2], PASSWORD = 'pässword for the test';
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'chess-test-'));

async function open() {
  const app = await _electron.launch(program ? { executablePath: program, timeout: 120000 } : { args: [path.join(__dirname, '..')] });
  // Save buttons would show a dialog; the test gives them a place instead.
  await app.evaluate(({ session }, dir) => session.defaultSession.on('will-download', (e, item) => item.setSavePath(dir + '/' + item.getFilename())), out);
  const page = await app.firstWindow();
  page.setDefaultTimeout(240000);
  await says(page, 2, '128 parts are ready.');            // the sample photo has gone through parts 1 and 2
  return { app, page };
}
const part = (page, n) => page.click(`.tab[data-go="${n}"]`);
const says = (page, n, text) => page.waitForFunction(([n, text]) => {
  const m = document.getElementById('m' + n);
  if (m.classList.contains('bad') && !m.textContent.includes(text)) throw new Error(m.textContent);
  return m.textContent.includes(text);
}, [n, text]);
async function saved(page, button, name) {
  await part(page, button[2]); await page.click(button);
  for (let i = 0; i < 100; i++) { if (fs.existsSync(path.join(out, name))) { await page.waitForTimeout(500); return path.join(out, name); } await page.waitForTimeout(100); }
  throw new Error(`${name} was not saved.`);
}
const pixels = f => sharp(f).removeAlpha().raw().toBuffer();

// Two moves against each level, so Stockfish has to start, answer and change its strength.
async function playChess(page) {
  await part(page, 5);
  for (const level of ['easy', 'medium', 'hard']) {
    await page.click(`.choice:has([value=${level}])`); await page.click('#play-start');
    for (const [n, from, to] of [[2, 'e2', 'e3'], [4, 'a2', 'a3']]) {
      await page.click(`[data-square=${from}]`); await page.click(`[data-square=${to}]`);
      await page.waitForFunction(n => {
        const said = document.getElementById('play-said');
        if (said.classList.contains('bad')) throw new Error(said.textContent);
        return document.querySelectorAll('#play-moves span').length === n;
      }, n);
    }
    console.log(`Stockfish, ${level}:`, (await page.$$eval('#play-moves span', all => all.map(s => s.textContent))).join(' '));
    await page.click('#play-new');
  }
}

(async () => {
  const photo = path.join(out, 'my cat.jpg');
  fs.copyFileSync(path.join(__dirname, '../frontend/cat.jpg'), photo);

  let { app, page } = await open();
  await page.setInputFiles('#f1', photo);
  await page.waitForFunction(() => document.getElementById('i3').textContent.includes('my cat') && !document.body.classList.contains('busy'));
  const resized = await saved(page, '#s1', await page.evaluate(() => document.getElementById('i2').textContent.match(/my cat__\d+x\d+\.png/)[0]));
  await part(page, 3); await page.fill('#pw', PASSWORD); await page.fill('#pw2', PASSWORD); await page.click('#go3');
  await says(page, 3, '128 games are saved in ');
  const folder = (await page.textContent('#m3')).match(/saved in (.*)\. Click/)[1];
  assert.equal(fs.readdirSync(folder).filter(f => f.endsWith('.pgn')).length, 128);
  const zip = await saved(page, '#s3', path.basename(folder) + '.zip');
  if (process.env.SCREENSHOT) await page.screenshot({ path: process.env.SCREENSHOT });
  await app.close();
  console.log('Made 128 games in', folder);

  // Open the app again, so nothing is left over from before, and use the folder and then the .zip.
  ({ app, page } = await open());
  await playChess(page);
  for (const [input, from] of [['#f4', folder], ['#z4', zip]]) {
    await page.setInputFiles(input, from);
    await page.waitForSelector('#ask[open]');
    await page.fill('#askpw', 'not the password'); await page.click('#askok');
    await page.waitForFunction(() => document.getElementById('askm').textContent.includes('wrong') && document.getElementById('ask').open);
    await page.fill('#askpw', PASSWORD); await page.click('#askok');
    await says(page, 4, 'All 128 games were read.');
    const back = await saved(page, '#s4', path.basename(folder) + '.png');
    const { width, height } = await sharp(back).metadata();
    const a = await sharp(resized).extract({ left: 512 - width >> 1, top: 512 - height >> 1, width, height }).removeAlpha().raw().toBuffer(), b = await pixels(back);
    const off = a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;
    assert(off < 4, `The photo is too different: ${off}`);
    console.log(`Photo back from ${path.basename(from)}: ${width} x ${height}, colours off by ${off.toFixed(2)} of 255 on average`);
    fs.rmSync(back);
  }
  await app.close();
  fs.rmSync(folder, { recursive: true }); fs.rmSync(out, { recursive: true });
  console.log('The app works.');
})().catch(e => { console.error(e); process.exit(1); });
