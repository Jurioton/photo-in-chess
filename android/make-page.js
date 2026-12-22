// Puts the app's page together: android/page, plus the code it shares with the server as plain scripts.
// node make-page.js <output folder>
const fs = require('fs'), path = require('path');
const repo = path.join(__dirname, '..'), out = process.argv[2];
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(__dirname, 'page'), out, { recursive: true });
for (const f of ['cat.jpg', 'password.js']) fs.copyFileSync(path.join(repo, 'frontend', f), path.join(out, f));
for (const f of ['chess.js', 'zip.js', 'zxcvbn.js', 'theme.js', 'theme.css', 'opponent.js', 'play.js', 'play.css', 'nunito.woff2', 'nunito-license.txt']) fs.copyFileSync(path.join(repo, 'shared', f), path.join(out, f));
fs.cpSync(path.join(repo, 'shared/stockfish'), path.join(out, 'stockfish'), { recursive: true });
for (const f of ['resize', 'split', 'odds', 'waveodds', 'waves', 'ascii', 'pack', 'moves', 'lock', 'games']) {
  let s = fs.readFileSync(path.join(repo, 'backend/lib', f + '.js'), 'utf8');
  s = s.replace(/^const \{[^}]*\} = require\([^)]*\);\n/gm, '').replace(/\n+module\.exports = [^;]*;\n*$/, '\n');
  if (/\brequire\(|module\.exports/.test(s)) throw new Error(`${f}.js has an import or export that this script doesn't understand.`);
  // Its short names clash with other files, so only what the others use is let out.
  if (f === 'waves') s = `const { wavePlanes, walkWaves, stepFor, smoothEdges } = (() => {\n${s}return { wavePlanes, walkWaves, stepFor, smoothEdges };\n})();\n`;
  fs.writeFileSync(path.join(out, f + '.js'), s);
}
