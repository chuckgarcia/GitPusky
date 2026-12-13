# GitPusky — instrucciones para Claude

GitPusky es el cliente Git de escritorio de Carlos (estilo GitKraken), hecho con Electron, para macOS y Windows.
Se llama así por Pusky, su pug. Habla con Carlos en español.

## Modo de trabajo

- Trabaja en la copia del repositorio vinculada a la sesión: haz los cambios, el commit y el push a `main` tú mismo.
- Antes de cada commit, prueba lo que cambiaste (ver "Pruebas").
- Después del push, revisa que las Actions pasen (`gh run list -R chuckgarcia/GitPusky`) y corrige si algo falla.
- Al terminar, dile a Carlos qué cambió y recuérdale hacer `git pull` en `~/git/gitpusky`, su copia local en la Mac.
- Si hay versión nueva, dale el enlace al Release y recuérdale reinstalar.

## Versiones y Releases

1. Sube la versión en `package.json`, siguiendo semver: corrección = patch, función nueva = minor.
2. Agrega la entrada en `CHANGELOG.md`.
3. Haz el commit y el push a `main`. No subas tags: desde la sesión de Claude GitHub los rechaza, y no hacen falta.
4. Al llegar a `main` un `package.json` con una versión sin Release, `.github/workflows/release.yml` compila el `.dmg` (macOS arm64) y el `.exe` (Windows x64), y crea el tag `vX.Y.Z` y el Release.
5. Confirma con `gh run list` y `gh api repos/chuckgarcia/GitPusky/releases/tags/vX.Y.Z` que el Release tenga los dos instaladores.

Para reinstalar en Mac:
1. Descargar el `.dmg` del Release y reemplazar la app en Aplicaciones.
2. Si macOS dice que está dañada, ejecutar `xattr -cr /Applications/GitPusky.app` y `codesign --force --deep -s - /Applications/GitPusky.app`.

## Reglas

- **No cambies `build/icon.png` ni `renderer/icon.png`.** El ícono es un diseño elegido por Carlos.
- La app **no está firmada**. No agregues certificados ni secretos sin hablarlo antes.
- **Acciones del flujo:** fijadas por SHA de commit, con la versión en un comentario. Al actualizarlas, verifica el SHA del tag y que las opciones usadas sigan existiendo.
- **Datos del usuario:** `main.js` mantiene `userData` en la carpeta `Ramas`, el nombre anterior de la app. No lo cambies, o se pierden los repos recientes y las preferencias.
- **Compatibilidad con Windows:**
  - Usa `path.delimiter` y `path.join`.
  - Ejecuta git siempre con `execFile` y argumentos en arreglo, nunca con shell.
  - Los atajos se escriben con símbolos de Mac en el HTML y se traducen en `app.js`.
- **Seguridad de la interfaz:** sigue con `contextIsolation`, `sandbox` y sin `nodeIntegration`. El renderer solo habla con git a través de `preload.js`.
- Toda la interfaz y los mensajes van en español.

## Estructura

- `main.js`: proceso principal. Ejecuta git, maneja la ventana, el menú, los repos recientes y detecta merge o rebase en curso.
- `preload.js`: el puente `window.api`. En `renderer/app.js` se usa como `bridge`.
- `renderer/app.js`: lógica de la interfaz (barra lateral, grafo, detalle, staging, comparación y acciones).
- `renderer/graph.js`: cálculo de carriles y dibujo del grafo en canvas.
- `renderer/diff.js`: lectura de diffs unificados y vistas dividida y unificada.
- `renderer/guardian.js`: Pusky guardián. Detecta secretos, archivos sensibles y archivos grandes antes del commit, y credenciales en las URLs de los remotos. Es un módulo puro, que se puede probar con `node`.
- `renderer/learn.js`: modo aprendizaje. `format(args)` muestra un comando como en la terminal y `explain(args)` lo explica en español. Si agregas una acción nueva que ejecute git, ponle `cmd` en su opción de menú, pásala por `op()` (o llama a `learnLog`) y agrega su explicación en `explain` si el comando es nuevo.
- `renderer/preview.js`: vista previa. `scenario()` arma el grafo "después" de un merge, fast-forward, rebase o reset a partir del grafo "antes". La recolección de datos (`gatherPreview`) y la ventana (`previewOperation`) están en `app.js`. Los conflictos se calculan con `git merge-tree --write-tree`.
- **Stash parcial** (`stashSave` y `stashSubsetSafely` en `app.js`): si hay archivos preparados fuera de la selección, no uses `git stash push -- <archivos>` directo, porque también guarda lo preparado de otros archivos. Usa la secuencia `write-tree` → `reset` → `stash push -- …` → `restore --source=<tree> --staged`. `--staged` no sirve con archivos mixtos.
- `renderer/gitignore.js`: plantillas de `.gitignore`, sugerencias según los archivos del proyecto, `merge()` para agregar reglas sin duplicar y `optionsFor()` para ignorar un archivo, su extensión o su carpeta. La lectura y escritura del archivo pasa por los IPC `gitignore:read` y `gitignore:write` de `main.js`. Junto con `conflict:write`, es lo único que la app escribe directamente; no agregues IPC de escritura de archivos más amplios.
- `renderer/dashboard.js`: tablero de repos. `parseStatus()` lee `git status --porcelain=v2 --branch -z`, y `summarize()` decide insignias, urgencia, acción y avisos de Pusky; es un módulo puro. La pantalla está en `app.js` (`showDashboard`, `loadDashboard`). En `main.js`, los IPC `dash:*` solo operan sobre repos encontrados por `dash:scan` o recientes; `dash:git` acepta solo comandos de lectura (`DASH_READ`) y `dash:sync` solo `fetch`, `pull --ff-only` y `push`. No amplíes esa lista sin hablarlo.
- `renderer/history.js`: historial de un archivo. `parseLog()` lee `git log --follow -M --numstat -z` con `LOG_FORMAT`, incluidos los renombres, y `parseBlame()` lee `git blame --porcelain`. La vista (`openHistory`, `renderHistory`, `loadHistoryContent`) está en `app.js` y usa el área del diff con `S.diff.kind === 'history'`.
- `renderer/conflict.js`: editor de conflictos. `parse()` separa la salida de `git merge-file -p --diff3` en partes comunes y bloques, `choose()` resuelve un bloque y `build()` arma el archivo. En `main.js`, `conflict:load` lee las etapas 1, 2 y 3 (`git ls-files -u`) y corre `merge-file` en una carpeta temporal; `conflict:write` solo escribe si Git marca ese archivo en conflicto en ese momento. Las etiquetas de cada lado (`conflictLabels` en `app.js`) usan nombres de ramas, nunca "ours/theirs".
- `docs/`: sitio público en GitHub Pages (https://chuckgarcia.github.io/GitPusky/), publicado desde `main` carpeta `/docs`. Textos en `docs/contenido.js`; `docs/sitio.js` arma la página, lee el último Release de la API de GitHub y cuenta visitas con el pixel de GoatCounter (`gitpusky.goatcounter.com`). Usa el estilo de la app, no el de chuckrisko. Mantén la CSP de `index.html` (solo archivos propios, `api.github.com` y GoatCounter; sin scripts, estilos ni fuentes externas, y sin estilos en línea). Cuando agregues una función importante, agrégala también en `docs/contenido.js`. Las capturas de `docs/img/` se toman con repositorios de prueba, nunca con datos reales. `docs/` no se empaqueta en la app.
- `scripts/captura.js`: herramienta de desarrollo para capturas sin pantalla. No se empaqueta.

## Pruebas

- Revisa la sintaxis con `for f in main.js preload.js renderer/*.js; do node --check $f; done`.
- Para la interfaz, crea un repositorio de prueba con ramas, merges y tags, y saca una captura:
  `xvfb-run -a -s "-screen 0 1500x950x24" npx electron --no-sandbox --disable-gpu scripts/captura.js /tmp/repo /tmp/captura.png`
- Revisa la captura antes de subir cambios visuales.
- `npm audit` puede mostrar advertencias en dependencias de electron-builder. Solo se usan al compilar y no van en la app. No uses `npm audit fix --force`: baja electron-builder a una versión vieja. Lo que sí importa es mantener **Electron** en una versión con soporte (las tres últimas mayores).
- Electron necesita su binario. Si `npm install` no lo descargó, ejecuta `node node_modules/electron/install.js`.
