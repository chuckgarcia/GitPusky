// Herramienta de desarrollo: abre GitPusky sin pantalla y guarda capturas para revisar la interfaz.
//
// Uso (Linux con xvfb):
//   xvfb-run -a -s "-screen 0 1500x950x24" npx electron --no-sandbox --disable-gpu scripts/captura.js <repo> [salida.png]
//
// No forma parte de la app empaquetada.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

const extra = process.argv.slice(1).filter((a) => !a.startsWith('--') && !a.endsWith('captura.js'));
const repo = extra[0];
const out = extra[1] || '/tmp/gitpusky.png';

require(path.join(__dirname, '..', 'main.js'));
app.setPath('userData', fs.mkdtempSync('/tmp/gitpusky-ud-'));

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
app.on('browser-window-created', (_e, win) => {
  win.webContents.on('console-message', (ev) => {
    if (ev.level === 'warning' || ev.level === 'error') console.log('[consola]', ev.message, `${ev.sourceId}:${ev.lineNumber}`);
  });
  win.webContents.once('did-finish-load', async () => {
    await wait(800);
    if (repo && fs.existsSync(repo)) {
      await win.webContents.executeJavaScript(`bridge.openRepo(${JSON.stringify(path.resolve(repo))}).then(openResult); 1`);
      await wait(2000);
    }
    fs.writeFileSync(out, (await win.capturePage()).toPNG());
    console.log('captura:', out);
    app.exit(0);
  });
});
