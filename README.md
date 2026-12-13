# GitPusky — cliente Git visual para macOS y Windows

App de escritorio (Electron) al estilo GitKraken: grafo de ramas con commits, merges y tags; staging y commits; gestión de ramas, tags y stashes; y comparación de archivos entre commits, ramas o el directorio de trabajo.

**Sitio y descargas:** https://chuckgarcia.github.io/GitPusky/ · también en [Releases](https://github.com/chuckgarcia/GitPusky/releases/latest) (Mac con Apple Silicon y Windows 10 u 11).

## Requisitos

- **Git**
  - Mac: viene con las Command Line Tools de Xcode (`xcode-select --install`) o con Homebrew (`brew install git`).
  - Windows: [Git for Windows](https://git-scm.com/download/win).
- **macOS 12 (Monterey) o posterior**, o **Windows 10 o posterior**.
- **Node.js 18 o superior** (solo para desarrollar o compilar): `brew install node` en Mac, o el instalador de [nodejs.org](https://nodejs.org) en Windows.

## Ejecutarla

```bash
cd gitpusky
npm install      # solo la primera vez (descarga Electron)
npm start
```

## Crear la app (.dmg) para instalarla en Aplicaciones

```bash
npm run dist
```

El `.dmg` queda en `dist/`. Ábrelo y arrastra **GitPusky** a Aplicaciones.
La app no está firmada con un certificado de Apple. La primera vez, haz **clic derecho → Abrir**.
Si macOS dice que está "dañada", ejecuta:

```bash
xattr -cr /Applications/GitPusky.app
codesign --force --deep -s - /Applications/GitPusky.app
```

## Instalar en Windows

Descarga `GitPusky-Setup-X.Y.Z.exe` desde la sección **Releases** del repositorio y ejecútalo.
Como la app no está firmada, Windows mostrará "Windows protegió tu PC": haz clic en **Más información → Ejecutar de todas formas**.
En Windows los atajos usan **Ctrl** en lugar de ⌘.

## Publicar una versión nueva (GitHub Actions)

Los instaladores de Mac (`.dmg`) y Windows (`.exe`) se generan solos en GitHub con el flujo `.github/workflows/release.yml`.

Para publicar, sube el número de `version` en `package.json` y haz push a `main`. Si esa versión todavía no tiene Release, GitHub compila los dos instaladores y crea el tag `vX.Y.Z` y el **Release** con ambos adjuntos. Si la versión no cambió, no se publica nada.

También funciona subir un tag a mano (`git tag v1.2.0 && git push origin v1.2.0`).
Para probar sin publicar, ve a la pestaña **Actions → Release → Run workflow**: si la versión ya tiene Release, los instaladores quedan como artefactos descargables por 14 días.

Para compilar a mano en una PC con Windows: `npm install` y luego `npm run dist:win`.

## Qué puedes hacer

**Grafo**
- Ramas en carriles de colores, con commits, merges, ramas locales y remotas (☁) y tags (🏷).
- La fila **// WIP** de arriba muestra tus cambios sin commit.
- Busca por mensaje, autor o SHA (⌘F). Enter va al siguiente resultado.
- Las flechas ↑/↓ recorren los commits. Los commits más viejos se cargan solos al hacer scroll.

**Vista previa de operaciones**
- Antes de un merge, rebase o reset, GitPusky te muestra cómo queda el grafo **después**, comparado con el de **ahora**, y te explica qué va a pasar.
- Antes de empezar te avisa si habrá conflictos, si vas a reescribir commits que ya subiste o si algún commit quedará fuera de todas las ramas.

**Clic derecho en un commit**
- Checkout, crear rama o tag aquí, cherry-pick, revert y reset (soft/mixed/hard).
- Comparar con HEAD o con el directorio de trabajo, y copiar el SHA.

**Barra lateral** (doble clic = checkout, clic derecho = más opciones)
- Ramas locales: merge, rebase, push/pull, renombrar, eliminar y comparar. Indica ↑ commits por subir y ↓ por bajar.
- Ramas remotas: checkout con tracking, merge y eliminar en el servidor.
- Tags: checkout, push y eliminar.
- Stashes: ver contenido, aplicar, pop y eliminar.

**Cambios y commits** (panel derecho al seleccionar // WIP)
- Preparar o quitar archivos uno a uno o todos, y descartar cambios.
- Commit con resumen y descripción, y amend del último commit. ⌘Enter hace el commit.
- Si un merge, rebase o cherry-pick tiene conflictos, aparece un aviso para **Continuar** o **Abortar**. Los archivos en conflicto se marcan con **U**.

**Tablero de repos**
- El botón **Repos** (⇧⌘R) muestra todos los repositorios de las carpetas que elijas, por ejemplo `~/git`, ordenados por lo que necesita atención: merges a medias, cambios sin commit, commits por subir o por bajar.
- Desde ahí puedes abrir un repo, o hacer Push y Pull con un clic (siempre con confirmación).
- "Fetch de todos" actualiza todos los repos a la vez, y Pusky te recuerda los cambios y stashes olvidados.

**Resolver conflictos**
- Si un merge, rebase o pull se detiene por conflictos, GitPusky abre un editor con las dos versiones de cada bloque, con los nombres de las ramas.
- Un clic para elegir un lado, los dos o ninguno, o escribe el resultado a mano. Lo que Git pudo unir solo ya viene incluido.
- **Guardar y marcar resuelto** guarda el archivo, lo prepara y pasa al siguiente.

**Historial de un archivo**
- Clic derecho sobre un archivo → **Ver historial**: todos los commits que lo cambiaron, en una línea de tiempo, aunque se haya renombrado.
- Para cada versión puedes ver qué cambió, el archivo completo o **quién escribió cada línea**.
- Puedes compararla con tu archivo actual o restaurarla.

**Modo aprendizaje**
- Actívalo con el botón 🎓 **Aprender** (⇧⌘A en Mac, Ctrl+Shift+A en Windows).
- Los menús muestran el comando de Git de cada opción, y la caja de commit muestra el comando que se va a ejecutar.
- El panel "Lo que hizo Git" registra cada comando que ejecuta la app, con una explicación en español.

**Stash de archivos específicos**
- Selecciona varios archivos en el panel de cambios con ⌘+clic o ⇧+clic. Con clic derecho → **Guardar en stash solo estos archivos…** separas un cambio de otro, por ejemplo para compilar sin él.
- El botón **Stash** abre una ventana para elegir los archivos. También puedes guardar **solo lo preparado**.
- En el detalle de un stash, el botón ↩ trae un solo archivo de vuelta sin aplicar el resto.

**.gitignore sin complicaciones**
- Clic derecho sobre un archivo → ignorar ese archivo, su extensión o su carpeta.
- **Repositorio → Editar .gitignore…** abre un editor con plantillas (Node, Java, Python, macOS, Windows, IDEs, secretos…) y una vista previa de lo que se ignorará.
- Si ignoras archivos que ya estaban en el repositorio, GitPusky te ofrece dejar de seguirlos sin borrarlos de tu disco.

**Pusky guardián**
- Antes de cada commit, Pusky revisa lo que vas a subir y avisa si encuentra tokens, claves de API, contraseñas, llaves privadas, archivos `.env` o archivos muy grandes.
- Puedes cancelar, quitar de staging los archivos marcados o hacer el commit de todos modos.
- Si una línea es un falso positivo, agrégale un comentario con `pusky:ignore`.
- Al abrir un repositorio, también te avisa si la dirección de un remoto tiene un token escrito, y ofrece quitarlo.

**Comparar archivos**
- Al hacer clic en cualquier archivo se abre el diff en vista **Dividida** (lado a lado) o **Unificada**, con resaltado de la parte cambiada en cada línea.
- Para comparar dos commits: selecciona uno y haz **⌘+clic** en otro.
- Para comparar ramas o tags: clic derecho → "Comparar con HEAD". También puedes invertir A y B.

**Barra superior**
- Fetch (⇧⌘F), Pull (⇧⌘L), Push (⇧⌘P), nueva rama (⌘B), Stash y Pop. ⌘R actualiza.
- La app se actualiza sola cuando vuelves a la ventana. También sincroniza con el servidor en segundo plano (al volver a la ventana, como máximo una vez por minuto, y cada 5 minutos), así que las ramas nuevas aparecen y las borradas en GitHub desaparecen sin hacer Fetch a mano.

## Autenticación con remotos

GitPusky usa tu `git` instalado, así que aprovecha tu configuración actual:
- **SSH**: tus llaves en `~/.ssh` y el agente SSH.
- **HTTPS**: el llavero de macOS (`git config --global credential.helper osxkeychain`), o GitHub CLI (`gh auth setup-git`).

Si un push o pull falla por credenciales, haz uno desde la terminal para que quede guardada la contraseña o el token. Después funcionará desde la app.

## Estructura

```
main.js            proceso principal: ejecuta git, ventana, menú
preload.js         puente seguro entre la interfaz y git
renderer/
  index.html       estructura de la interfaz
  styles.css       tema oscuro
  app.js           lógica de la app (ramas, commits, staging, acciones)
  graph.js         cálculo de carriles y dibujo del grafo
  diff.js          lectura y render de diffs
```

## Sitio web

La página pública está en `docs/` y GitHub Pages la publica desde `main` (carpeta `/docs`) en cada push.

- Los textos están en `docs/contenido.js`; `docs/sitio.js` arma la página.
- La versión y los enlaces de descarga se leen del último Release al abrir la página. Si la API de GitHub no responde, los botones llevan a Releases.
- Las visitas y los clics en «Descargar» se cuentan en GoatCounter (`gitpusky.goatcounter.com`) con un pixel, sin scripts de terceros.
- Para verla en local: `python3 -m http.server 4321` dentro de `docs/` y abre http://localhost:4321.
