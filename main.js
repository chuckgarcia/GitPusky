'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, clipboard, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');

// Las apps lanzadas desde Finder/Explorador pueden recibir un PATH mínimo: añadimos rutas típicas de git.
const IS_WIN = process.platform === 'win32';
const EXTRA_PATH = IS_WIN
  ? [
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'cmd'),
      path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Git', 'cmd'),
      process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'Git', 'cmd'),
    ].filter(Boolean)
  : ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'];
// En Windows la variable puede llamarse "Path"; la normalizamos a PATH.
const baseEnv = { ...process.env };
const pathKey = Object.keys(baseEnv).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
const basePath = baseEnv[pathKey] || '';
delete baseEnv[pathKey];
const GIT_ENV = {
  ...baseEnv,
  PATH: [...new Set([...basePath.split(path.delimiter), ...EXTRA_PATH])].filter(Boolean).join(path.delimiter),
  GIT_TERMINAL_PROMPT: '0',     // nunca quedarse esperando usuario/contraseña en una terminal invisible
  GIT_EDITOR: 'true',           // nunca abrir un editor (merge, revert, rebase --continue)
  GIT_SEQUENCE_EDITOR: 'true',
  GIT_MERGE_AUTOEDIT: 'no',
  LANG: process.env.LANG || 'en_US.UTF-8',
};

let win = null;
let currentRepo = null;

// Nombre de la app; los datos (recientes, preferencias) siguen en la carpeta de cuando se llamaba Ramas
app.setName('GitPusky');
app.setPath('userData', path.join(app.getPath('appData'), 'Ramas'));

function runGit(cwd, args) {
  return new Promise((resolve) => {
    execFile('git', args, { cwd, env: GIT_ENV, maxBuffer: 512 * 1024 * 1024, encoding: 'utf8', windowsHide: true }, (err, stdout, stderr) => {
      if (err && err.code === 'ENOENT') {
        resolve({ ok: false, code: 127, stdout: '', stderr: IS_WIN
          ? 'No se encontró Git. Instala Git for Windows desde https://git-scm.com/download/win y vuelve a abrir GitPusky.'
          : 'No se encontró Git. Instálalo con «xcode-select --install» o «brew install git».' });
        return;
      }
      resolve({
        ok: !err,
        code: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
        stdout: stdout || '',
        stderr: (stderr || '') || (err ? String(err.message) : ''),
      });
    });
  });
}

// ---------- Repos recientes ----------
const recentFile = () => path.join(app.getPath('userData'), 'recent.json');
function readRecent() {
  try { return JSON.parse(fs.readFileSync(recentFile(), 'utf8')).filter((p) => fs.existsSync(p)); } catch { return []; }
}
function addRecent(p) {
  const list = [p, ...readRecent().filter((x) => x !== p)].slice(0, 12);
  try { fs.mkdirSync(path.dirname(recentFile()), { recursive: true }); fs.writeFileSync(recentFile(), JSON.stringify(list, null, 2)); } catch {}
}

async function openRepo(dir) {
  if (!dir || !fs.existsSync(dir)) return { ok: false, error: 'La carpeta no existe.' };
  const r = await runGit(dir, ['rev-parse', '--show-toplevel']);
  if (!r.ok) return { ok: false, error: 'Esa carpeta no es un repositorio Git.' };
  currentRepo = r.stdout.trim();
  addRecent(currentRepo);
  if (win) win.setTitle(`${path.basename(currentRepo)} — GitPusky`);
  return { ok: true, path: currentRepo, name: path.basename(currentRepo) };
}

// ---------- IPC ----------
ipcMain.handle('repo:open-dialog', async () => {
  const res = await dialog.showOpenDialog(win, { title: 'Abrir repositorio', properties: ['openDirectory'] });
  if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
  return openRepo(res.filePaths[0]);
});

ipcMain.handle('repo:open', (_e, dir) => openRepo(dir));
ipcMain.handle('repo:recent', () => readRecent());

ipcMain.handle('repo:init', async () => {
  const res = await dialog.showOpenDialog(win, { title: 'Carpeta para el nuevo repositorio', properties: ['openDirectory', 'createDirectory'] });
  if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
  const r = await runGit(res.filePaths[0], ['init']);
  if (!r.ok) return { ok: false, error: r.stderr };
  return openRepo(res.filePaths[0]);
});

ipcMain.handle('repo:clone', async (_e, url) => {
  if (!url) return { ok: false, error: 'URL vacía.' };
  const res = await dialog.showOpenDialog(win, { title: '¿Dónde clonar?', properties: ['openDirectory', 'createDirectory'] });
  if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
  const name = url.replace(/\/+$/, '').split(/[/:]/).pop().replace(/\.git$/, '') || 'repo';
  const dest = path.join(res.filePaths[0], name);
  if (fs.existsSync(dest)) return { ok: false, error: `Ya existe ${dest}` };
  const r = await runGit(res.filePaths[0], ['clone', '--', url, dest]);
  if (!r.ok) return { ok: false, error: r.stderr };
  return openRepo(dest);
});

ipcMain.handle('git', async (_e, args) => {
  if (!currentRepo) return { ok: false, code: 1, stdout: '', stderr: 'No hay repositorio abierto.' };
  if (!Array.isArray(args) || !args.every((a) => typeof a === 'string')) return { ok: false, code: 1, stdout: '', stderr: 'Argumentos inválidos.' };
  return runGit(currentRepo, args);
});

ipcMain.handle('repo:state', async () => {
  if (!currentRepo) return null;
  const r = await runGit(currentRepo, ['rev-parse', '--git-dir']);
  if (!r.ok) return null;
  const gd = path.resolve(currentRepo, r.stdout.trim());
  const has = (f) => fs.existsSync(path.join(gd, f));
  if (has('rebase-merge') || has('rebase-apply')) return 'rebase';
  if (has('MERGE_HEAD')) return 'merge';
  if (has('CHERRY_PICK_HEAD')) return 'cherry-pick';
  if (has('REVERT_HEAD')) return 'revert';
  return null;
});

ipcMain.handle('clipboard', (_e, text) => { clipboard.writeText(String(text)); return true; });
ipcMain.handle('reveal', (_e, rel) => {
  if (!currentRepo) return;
  const target = rel ? path.join(currentRepo, rel) : currentRepo;
  if (rel) shell.showItemInFolder(target); else shell.openPath(target);
});

// ---------- Ventana y menú ----------
function send(cmd) { if (win) win.webContents.send('menu', cmd); }

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'Repositorio',
      submenu: [
        { label: 'Abrir…', accelerator: 'CmdOrCtrl+O', click: () => send('open') },
        { label: 'Clonar…', accelerator: 'CmdOrCtrl+Shift+O', click: () => send('clone') },
        { type: 'separator' },
        { label: 'Actualizar', accelerator: 'CmdOrCtrl+R', click: () => send('refresh') },
        { label: 'Fetch', accelerator: 'CmdOrCtrl+Shift+F', click: () => send('fetch') },
        { label: 'Pull', accelerator: 'CmdOrCtrl+Shift+L', click: () => send('pull') },
        { label: 'Push', accelerator: 'CmdOrCtrl+Shift+P', click: () => send('push') },
        { type: 'separator' },
        { label: 'Nueva rama…', accelerator: 'CmdOrCtrl+B', click: () => send('branch') },
        { label: 'Buscar commit', accelerator: 'CmdOrCtrl+F', click: () => send('search') },
        { label: 'Mostrar en Finder', click: () => send('reveal') },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'Ver',
      submenu: [
        { label: 'Modo aprendizaje', accelerator: 'CmdOrCtrl+Shift+A', click: () => send('learn') },
        { type: 'separator' },
        { role: 'toggleDevTools', label: 'Herramientas de desarrollo' },
        { type: 'separator' },
        { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 600,
    title: 'GitPusky',
    icon: path.join(__dirname, 'renderer', 'icon.png'),
    backgroundColor: '#1b1e24',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.on('focus', () => send('focus'));
  // Enlaces externos en el navegador, nunca dentro de la app
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

app.whenReady().then(() => {
  // Con `npm start` el Dock mostraría el ícono de Electron: usamos el de Pusky
  if (process.platform === 'darwin' && app.dock && !app.isPackaged) app.dock.setIcon(path.join(__dirname, 'renderer', 'icon.png'));
  buildMenu();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
