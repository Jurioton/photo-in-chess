// The backend. It serves the frontend and offers each part at its own address:
//   POST /api/resize?name=cat.jpg            photo           -> 512x512 PNG
//   POST /api/split?name=cat__512x341.png    512x512 PNG     -> .zip with 128 PNG parts
//   POST /api/games?goal=size                .zip of parts   -> { job }   (or a likeness, goal=0.95)
//   POST /api/retrieve                       .zip of games   -> { job }
// The last two take the password in the X-Password header, URI-encoded, so it never shows up in an address.
//   GET  /api/jobs/<job>                     { progress } while working, then { result } or { error }
const http = require('http'), fs = require('fs'), path = require('path'), { randomUUID } = require('crypto');
const parts = require('./parts');

const PORT = Number(process.env.PORT) || 3000, LIMIT = 100 * 1024 * 1024;
const root = path.join(__dirname, '..');
const PAGES = {
  '/': ['frontend/index.html', 'text/html; charset=utf-8'], '/page.js': ['frontend/page.js', 'text/javascript; charset=utf-8'],
  '/chess.js': ['shared/chess.js', 'text/javascript; charset=utf-8'], '/zip.js': ['shared/zip.js', 'text/javascript; charset=utf-8'],
  '/password.js': ['frontend/password.js', 'text/javascript; charset=utf-8'], '/zxcvbn.js': ['shared/zxcvbn.js', 'text/javascript; charset=utf-8'],
  '/theme.css': ['shared/theme.css', 'text/css; charset=utf-8'], '/theme.js': ['shared/theme.js', 'text/javascript; charset=utf-8'],
  '/opponent.js': ['shared/opponent.js', 'text/javascript; charset=utf-8'], '/play.js': ['shared/play.js', 'text/javascript; charset=utf-8'],
  '/play.css': ['shared/play.css', 'text/css; charset=utf-8'], '/stockfish/Copying.txt': ['shared/stockfish/Copying.txt', 'text/plain; charset=utf-8'],
  '/stockfish/stockfish-19-lite-single.js': ['shared/stockfish/stockfish-19-lite-single.js', 'text/javascript; charset=utf-8'],
  '/stockfish/stockfish-19-lite-single.wasm': ['shared/stockfish/stockfish-19-lite-single.wasm', 'application/wasm'],
  '/nunito.woff2': ['shared/nunito.woff2', 'font/woff2'], '/cat.jpg': ['frontend/cat.jpg', 'image/jpeg'],
};

const jobs = new Map();
function startJob(work) {
  const id = randomUUID(), job = { progress: 0 };
  jobs.set(id, job);
  work(p => { job.progress = p; }).then(result => { job.result = result; }, e => { job.error = e.message; console.error(e.message); })
    .finally(() => setTimeout(() => jobs.delete(id), 10 * 60 * 1000).unref());
  return id;
}

function readBody(req) {
  return new Promise((ok, fail) => {
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size <= LIMIT) chunks.push(c); });
    req.on('end', () => size > LIMIT ? fail(new Error('That file is over 100 MB.')) : ok(Buffer.concat(chunks)));
    req.on('error', fail);
  });
}
const json = (res, code, value) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
const sendFile = (res, type, { name, data, ...info }) => {
  res.writeHead(200, { 'Content-Type': type, 'X-File': encodeURIComponent(JSON.stringify({ name, ...info })) }); res.end(data);
};

async function handle(req, res) {
  // Only this computer's own page may use the server, not other websites open in the browser.
  const host = req.headers.host || '', origin = req.headers.origin;
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) || (origin && origin !== `http://${host}`)) return json(res, 403, { error: 'Not allowed.' });

  const url = new URL(req.url, `http://${host}`), name = url.searchParams.get('name') || 'photo.png';
  if (req.method === 'GET') {
    if (url.pathname.startsWith('/api/jobs/')) {
      const job = jobs.get(url.pathname.slice(10));
      return job ? json(res, 200, job) : json(res, 404, { error: 'That job is no longer here. Start it again.' });
    }
    const page = PAGES[url.pathname];
    if (!page) return json(res, 404, { error: 'Not found.' });
    res.writeHead(200, { 'Content-Type': page[1] }); return fs.createReadStream(path.join(root, page[0])).pipe(res);
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'Not allowed.' });
  const body = await readBody(req), password = decodeURIComponent(req.headers['x-password'] || '');
  switch (url.pathname) {
    case '/api/resize': return sendFile(res, 'image/png', await parts.resize(body, name));
    case '/api/split': return sendFile(res, 'application/zip', await parts.split(body, name));
    case '/api/games': {
      const asked = url.searchParams.get('goal') || 'size', goal = asked === 'size' ? asked : Number(asked);
      if (goal !== 'size' && !(goal >= .5 && goal <= .99)) throw new Error('The likeness must be between 0.5 and 0.99.');
      return json(res, 202, { job: startJob(p => parts.makeGames(body, password, goal, p)) });
    }
    case '/api/retrieve': return json(res, 202, { job: startJob(p => parts.retrieve(body, password, p)) });
    default: return json(res, 404, { error: 'Not found.' });
  }
}

const server = http.createServer((req, res) => handle(req, res).catch(e => { if (!res.headersSent) json(res, 400, { error: e.message }); else res.end(); }));

// Starts the server and gives the port it got. Port 0 takes any free one.
const start = port => new Promise((ok, fail) => {
  server.once('error', fail);
  server.listen(port, '127.0.0.1', () => ok(server.address().port));
});
module.exports = { start };

if (require.main === module) start(PORT).then(
  port => console.log(`Photo in chess games is running. Open http://localhost:${port} in your browser.\nPress Ctrl+C to stop it.`),
  e => {
    console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Close the other program, or set PORT to another number.` : e.message);
    process.exit(1);
  });
