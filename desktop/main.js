// The desktop app: the same page and backend as the browser version, in a window of its own.
const { app, BrowserWindow, Menu, dialog, nativeTheme, shell, utilityProcess } = require('electron');
const fs = require('fs'), path = require('path');

let win = null, address = null;

function startBackend() {
  const games = path.join(app.getPath('documents'), 'Photo in Chess');
  const child = utilityProcess.fork(path.join(__dirname, 'backend.js'), [], { env: { ...process.env, GAMES_DIR: games }, serviceName: 'Photo in Chess backend' });
  return new Promise((ok, fail) => {
    child.once('message', m => m.port ? ok(`http://127.0.0.1:${m.port}`) : fail(new Error(m.error)));
    child.once('exit', code => {
      fail(new Error(`The backend stopped (code ${code}).`));
      if (address) { dialog.showErrorBox('Photo in Chess has to close', 'A part of the app stopped working. Open the app again.'); app.exit(1); }
    });
    app.once('will-quit', () => { address = null; child.kill(); });
  });
}

function openWindow() {
  win = new BrowserWindow({ width: 1240, height: 860, minWidth: 380, minHeight: 480, title: 'Photo in Chess', backgroundColor: '#302d29', icon: path.join(__dirname, 'icon.png'), webPreferences: { spellcheck: false } });
  win.on('closed', () => { win = null; });
  // The window only ever shows the app's own page.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => { if (!e.url.startsWith(address + '/')) e.preventDefault(); });
  win.loadURL(address + '/');
}

async function openGames() {
  const games = path.join(app.getPath('documents'), 'Photo in Chess');
  fs.mkdirSync(games, { recursive: true });
  await shell.openPath(games);
}

function makeMenu() {
  const mac = process.platform === 'darwin';
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [{ label: 'Open the games folder', accelerator: 'CmdOrCtrl+G', click: openGames }, { type: 'separator' }, { role: mac ? 'close' : 'quit' }] },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
  ]));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.on('activate', () => { if (!win && address) openWindow(); });
  app.whenReady().then(async () => {
    nativeTheme.themeSource = 'dark';
    makeMenu();
    address = await startBackend();
    openWindow();
  }).catch(e => { dialog.showErrorBox('Photo in Chess could not start', e.message); app.exit(1); });
}
