'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, clipboard, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
const os = require('os');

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

// ---------- Conflictos ----------
// Segundo (y último) permiso de escritura de la app: solo archivos que Git marca en conflicto en ese momento.
const CONFLICT_MAX = 2 * 1024 * 1024;
function insideRepo(rel) {
  if (!currentRepo || typeof rel !== 'string' || !rel || path.isAbsolute(rel)) return null;
  const abs = path.resolve(currentRepo, rel);
  return abs.startsWith(currentRepo + path.sep) ? abs : null;
}
async function conflictStages(rel) {
  const r = await runGit(currentRepo, ['ls-files', '-u', '-z', '--', rel]);
  const stages = {};
  for (const e of r.stdout.split('\0').filter(Boolean)) {
    const m = /^(\d+) ([0-9a-f]+) (\d)\t(.*)$/.exec(e);
    if (m && m[4] === rel) stages[m[3]] = { mode: m[1], sha: m[2] };
  }
  return stages;
}
ipcMain.handle('conflict:load', async (_e, rel) => {
  const abs = insideRepo(rel);
  if (!abs) return { ok: false, error: 'Ruta inválida.' };
  const stages = await conflictStages(rel);
  if (!Object.keys(stages).length) return { ok: false, error: 'Este archivo ya no está en conflicto.' };
  const blob = async (n) => (stages[n] ? (await runGit(currentRepo, ['cat-file', 'blob', stages[n].sha])).stdout : null);
  const [base, ours, theirs] = await Promise.all([blob('1'), blob('2'), blob('3')]);
  const texts = [base, ours, theirs].filter((t) => t !== null);
  const binary = texts.some((t) => t.includes('\0'));
  const tooBig = texts.some((t) => t.length > CONFLICT_MAX);
  let merged = null;
  if (!binary && !tooBig && ours !== null && theirs !== null) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gitpusky-'));
    try {
      const f = (n, t) => { const p = path.join(dir, n); fs.writeFileSync(p, t || ''); return p; };
      const r = await runGit(dir, ['merge-file', '-p', '--diff3', '-L', 'OURS', '-L', 'BASE', '-L', 'THEIRS', f('o', ours), f('b', base), f('t', theirs)]);
      merged = r.stdout; // el código de salida es el número de conflictos: no es un error
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
  let working = null;
  try { const st = fs.statSync(abs); if (st.isFile() && st.size <= CONFLICT_MAX) working = fs.readFileSync(abs, 'utf8'); } catch {}
  return { ok: true, has: { base: base !== null, ours: ours !== null, theirs: theirs !== null }, base, ours, theirs, merged, working, binary, tooBig };
});
ipcMain.handle('conflict:write', async (_e, rel, content) => {
  const abs = insideRepo(rel);
  if (!abs) return { ok: false, error: 'Ruta inválida.' };
  if (typeof content !== 'string' || content.length > CONFLICT_MAX) return { ok: false, error: 'Contenido inválido.' };
  const stages = await conflictStages(rel);
  if (!Object.keys(stages).length) return { ok: false, error: 'Este archivo ya no está en conflicto; no lo modifiqué.' };
  try {
    if (fs.existsSync(abs) && !fs.lstatSync(abs).isFile()) return { ok: false, error: 'No es un archivo normal.' };
    fs.writeFileSync(abs, content, 'utf8');
    return { ok: true };
  } catch (err) { return { ok: false, error: String(err.message || err) }; }
});

// ---------- Tablero de repos ----------
// Carpetas elegidas por el usuario y repos encontrados en ellas. Los comandos del tablero
// solo se permiten en repos de esta lista (o en los recientes), y solo los de lectura listados abajo.
const dashFile = () => path.join(app.getPath('userData'), 'dashboard.json');
function readDash() { try { return { folders: [], ...JSON.parse(fs.readFileSync(dashFile(), 'utf8')) }; } catch { return { folders: [] }; } }
function writeDash(d) { try { fs.mkdirSync(path.dirname(dashFile()), { recursive: true }); fs.writeFileSync(dashFile(), JSON.stringify(d, null, 2)); } catch {} }
const knownRepos = new Set();
const SKIP_DIRS = new Set(['node_modules', 'vendor', 'target', 'build', 'dist', 'Library', '.Trash']);
const isRepo = (dir) => { try { return fs.existsSync(path.join(dir, '.git')); } catch { return false; } };
function findRepos(root, depth = 2, out = []) {
  if (isRepo(root)) { out.push(root); return out; }
  if (depth <= 0) return out;
  let entries = [];
  try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (!e.isDirectory() || e.name.startsWith('.') || SKIP_DIRS.has(e.name)) continue;
    findRepos(path.join(root, e.name), depth - 1, out);
    if (out.length > 300) break;
  }
  return out;
}

ipcMain.handle('dash:config', () => {
  const d = readDash();
  const suggestion = path.join(app.getPath('home'), 'git');
  return { folders: d.folders.filter((f) => fs.existsSync(f)), suggestion: fs.existsSync(suggestion) ? suggestion : null, home: app.getPath('home') };
});
ipcMain.handle('dash:add-folder', async (_e, folder) => {
  let dir = folder;
  if (!dir) {
    const res = await dialog.showOpenDialog(win, { title: 'Carpeta donde guardas tus proyectos', properties: ['openDirectory'] });
    if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
    dir = res.filePaths[0];
  }
  if (!fs.existsSync(dir)) return { ok: false, error: 'La carpeta no existe.' };
  const d = readDash();
  if (!d.folders.includes(dir)) d.folders.push(dir);
  writeDash(d);
  return { ok: true, folders: d.folders };
});
ipcMain.handle('dash:remove-folder', (_e, folder) => {
  const d = readDash();
  d.folders = d.folders.filter((f) => f !== folder);
  writeDash(d);
  return { ok: true, folders: d.folders };
});
ipcMain.handle('dash:scan', () => {
  const d = readDash();
  const inFolders = [];
  for (const f of d.folders) if (fs.existsSync(f)) findRepos(f, 2, inFolders);
  const set = new Set(inFolders);
  const others = readRecent().filter((r) => !set.has(r) && !d.folders.some((f) => r.startsWith(f + path.sep)));
  knownRepos.clear();
  [...inFolders, ...others].forEach((r) => knownRepos.add(r));
  return { repos: inFolders.map((r) => ({ path: r, group: 'folder' })).concat(others.map((r) => ({ path: r, group: 'recent' }))) };
});

const DASH_READ = new Set(['status', 'stash', 'log', 'rev-list', 'symbolic-ref', 'rev-parse', 'for-each-ref', 'remote']);
ipcMain.handle('dash:git', async (_e, repo, args) => {
  if (!knownRepos.has(repo)) return { ok: false, code: 1, stdout: '', stderr: 'Repositorio no permitido.' };
  if (!Array.isArray(args) || !args.every((a) => typeof a === 'string') || !DASH_READ.has(args[0])) return { ok: false, code: 1, stdout: '', stderr: 'Comando no permitido.' };
  if (args[0] === 'stash' && args[1] !== 'list') return { ok: false, code: 1, stdout: '', stderr: 'Comando no permitido.' };
  return runGit(repo, args);
});
// Datos que Git no da por comando: operación a medias y antigüedad de los cambios
ipcMain.handle('dash:info', async (_e, repo, changed) => {
  if (!knownRepos.has(repo)) return null;
  const r = await runGit(repo, ['rev-parse', '--git-dir']);
  let state = null;
  if (r.ok) {
    const gd = path.resolve(repo, r.stdout.trim());
    const has = (f) => fs.existsSync(path.join(gd, f));
    state = has('rebase-merge') || has('rebase-apply') ? 'rebase' : has('MERGE_HEAD') ? 'merge' : has('CHERRY_PICK_HEAD') ? 'cherry-pick' : has('REVERT_HEAD') ? 'revert' : null;
  }
  let newest = 0;
  for (const rel of (Array.isArray(changed) ? changed : []).slice(0, 60)) {
    try { newest = Math.max(newest, fs.statSync(path.join(repo, rel)).mtimeMs); } catch {}
  }
  return { state, newestChange: newest || null };
});
// Acciones con red, confirmadas en la interfaz. Pull solo avanza (fast-forward): nunca crea merges ni conflictos fuera de la vista.
ipcMain.handle('dash:sync', async (_e, repo, action) => {
  if (!knownRepos.has(repo)) return { ok: false, code: 1, stdout: '', stderr: 'Repositorio no permitido.' };
  const cmds = { fetch: ['fetch', '--all', '--prune', '--quiet'], pull: ['pull', '--ff-only', '--quiet'], push: ['push', '--quiet'] };
  if (!cmds[action]) return { ok: false, code: 1, stdout: '', stderr: 'Acción no permitida.' };
  return runGit(repo, cmds[action]);
});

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

// .gitignore: único archivo que la app lee y escribe por su cuenta (solo el de la raíz del repo abierto)
const GITIGNORE_MAX = 1024 * 1024;
ipcMain.handle('gitignore:read', () => {
  if (!currentRepo) return { ok: false, exists: false, content: '' };
  const f = path.join(currentRepo, '.gitignore');
  try {
    const st = fs.statSync(f);
    if (!st.isFile() || st.size > GITIGNORE_MAX) return { ok: false, exists: true, content: '', error: 'El .gitignore no es un archivo normal o es demasiado grande.' };
    return { ok: true, exists: true, content: fs.readFileSync(f, 'utf8') };
  } catch {
    return { ok: true, exists: false, content: '' };
  }
});
ipcMain.handle('gitignore:write', (_e, content) => {
  if (!currentRepo) return { ok: false, error: 'No hay repositorio abierto.' };
  if (typeof content !== 'string' || content.length > GITIGNORE_MAX) return { ok: false, error: 'Contenido inválido.' };
  const f = path.join(currentRepo, '.gitignore');
  try {
    if (fs.existsSync(f) && !fs.lstatSync(f).isFile()) return { ok: false, error: 'El .gitignore no es un archivo normal.' };
    fs.writeFileSync(f, content.endsWith('\n') || !content ? content : content + '\n', 'utf8');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});
// Qué tipo de proyecto es (para sugerir plantillas): solo revisa si existen ciertos archivos en la raíz
ipcMain.handle('repo:markers', () => {
  if (!currentRepo) return [];
  const names = ['package.json', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'settings.gradle', 'requirements.txt', 'pyproject.toml', 'setup.py', '.vscode', '.idea', 'go.mod', 'Cargo.toml'];
  return names.filter((n) => fs.existsSync(path.join(currentRepo, n)));
});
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
        { label: 'Tablero de repos', accelerator: 'CmdOrCtrl+Shift+R', click: () => send('dashboard') },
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
        { label: 'Editar .gitignore…', click: () => send('gitignore') },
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
