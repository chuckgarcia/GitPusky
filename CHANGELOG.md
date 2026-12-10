# Cambios

## [1.8.0] - 2026-12-09

### Añadido
- **Resolver conflictos dentro de la app.** Al hacer clic en un archivo con conflicto (marcado **U**), o con el botón **Resolver** de la barra amarilla, se abre un editor de tres paneles:
  - Arriba, cada lado del bloque en conflicto con el **nombre real de su rama** y el commit y autor de donde viene: "Tu rama" y "Lo que llega" en un merge, "Rama destino" y "Tu commit" en un rebase. Sin "ours/theirs", que en un rebase se invierten.
  - Botones por bloque: usar un lado, usar ambos en cualquier orden, o ninguno. Se puede ver cómo era el texto antes de los dos cambios.
  - Abajo, el **resultado**: lo que Git pudo unir solo ya viene incluido, y cada bloque se puede escribir a mano. Si editaste un bloque, el botón pide confirmación antes de reemplazarlo.
  - **Guardar y marcar resuelto** solo se activa con todos los bloques resueltos. Guarda el archivo, lo prepara (`git add`) y pasa al siguiente archivo con conflicto.
  - **Usar todo el archivo** de un lado; archivos **binarios** (elegir una versión completa); archivos **borrados en un lado** (conservar o borrar).
  - Si ya resolviste el archivo en otro editor, ofrece marcarlo como resuelto tal como está.
- Después de un merge, pull, rebase, cherry-pick o revert con conflictos, el editor se abre solo en el primer archivo.

### Cambiado
- La barra amarilla dice qué archivos tienen conflicto y tiene el botón **Resolver**. Continuar queda desactivado mientras haya conflictos.
- Textos corregidos: "1 conflicto" (antes "1 conflictos") y sin "archivo(s)".

### Seguridad
- Segundo permiso de escritura de la app: solo puede escribir un archivo si Git lo marca en conflicto en ese momento, y solo dentro del repositorio abierto.

## [1.7.0] - 2026-12-09

### Añadido
- **Historial de un archivo.** Se abre con clic derecho → **Ver historial** sobre un archivo (en el panel de cambios, en un commit o en una comparación), o con el botón 🕘 Historial del visor de diferencias.
  - **Línea de tiempo** de todos los commits que tocaron el archivo, con autor, fecha y líneas agregadas y quitadas, más un deslizador para recorrerla. Sigue el archivo aunque se haya renombrado o movido.
  - Tres vistas de cada versión: **Cambios** (qué cambió en ese commit), **Archivo completo** (cómo era) y **Quién cambió cada línea** (autoría por línea, con un tono que indica qué tan reciente es). Al hacer clic en el autor de una línea vas al commit donde se escribió. La app recuerda la última vista que usaste.
  - **Comparar con la actual:** diferencias entre esa versión y tu archivo de hoy.
  - **Restaurar esta versión:** trae el archivo como estaba, como un cambio sin commit. Avisa si el archivo tiene cambios que se reemplazarían.
  - Con el historial abierto, las flechas ↑ y ↓ recorren las versiones.

### Cambiado
- El encabezado del visor de diferencias pasa sus botones a una segunda fila cuando no caben.

## [1.6.0] - 2026-12-09

### Añadido
- **Tablero de repos** (botón **Repos**, menú Repositorio → Tablero de repos, o ⇧⌘R / Ctrl+Shift+R). Reemplaza la pantalla de bienvenida.
  - Eliges una o varias carpetas, por ejemplo `~/git`, y GitPusky encuentra los repositorios que hay dentro, hasta dos niveles.
  - Cada repo muestra su rama, cambios sin commit, commits por subir o por bajar, merge o rebase a medias, conflictos, stashes, rama remota borrada, HEAD desacoplado, si no tiene remoto y su último commit.
  - Los repos se ordenan por urgencia, en tres grupos: **Necesitan atención**, **Al día** y **Otros recientes** (los abiertos fuera de tus carpetas).
  - Filtros (Necesitan atención, Con cambios, Por subir, Por bajar) y búsqueda por nombre.
  - **Push** y **Pull** desde el tablero, con confirmación y la lista de commits. Pull solo avanza (fast-forward); si hace falta un merge, te pide abrir el repo.
  - **Fetch de todos**, y un fetch en silencio como máximo cada 10 minutos mientras el tablero está a la vista.
  - **Pusky avisa** de cambios sin commit o stashes guardados desde hace más de 7 días.

### Seguridad
- El tablero solo ejecuta comandos de Git de lectura en los repos que encontró, más fetch, pull (solo fast-forward) y push. Nunca escribe archivos.

## [1.5.0] - 2026-12-09

### Añadido
- **Ignorar desde el panel de cambios.** Con clic derecho sobre un archivo puedes ignorar ese archivo, todos los de su extensión (`*.log`) o su carpeta. Con varios archivos seleccionados, los ignora todos.
- **Editor de `.gitignore`** (menú Repositorio → Editar .gitignore…, o el menú del nombre del repositorio):
  - Plantillas que se combinan sin duplicar reglas: Secretos, Node, Java (Maven y Gradle), Python, Go, Rust, macOS, Windows, VS Code, IntelliJ y Logs.
  - Plantillas sugeridas según los archivos del proyecto (`package.json`, `pom.xml`…) y tu sistema operativo.
  - Vista previa en vivo de qué archivos se ignorarán y cuáles ya están en el repositorio. Se guarda con ⌘S / Ctrl+S.
- **Archivos que ya estaban en el repositorio.** Al agregar una regla que coincide con archivos que ya tienen commits, GitPusky ofrece dejar de seguirlos con `git rm --cached`, sin borrarlos de tu disco.
- **Pusky guardián:** nueva opción **"Quitar y agregar a .gitignore"** cuando encuentra archivos sensibles como `.env` o llaves.
- Aviso en el panel de cambios cuando el repositorio no tiene `.gitignore`, con un acceso directo para crearlo con las plantillas sugeridas.

### Seguridad
- Este es el único archivo que la app escribe por su cuenta, y solo puede leer y escribir el `.gitignore` de la raíz del repositorio abierto.

## [1.4.0] - 2026-12-09

### Añadido
- **Stash de archivos específicos.**
  - En el panel de cambios puedes seleccionar varios archivos con ⌘+clic (Ctrl+clic en Windows) o ⇧+clic, y con clic derecho elegir **"Guardar en stash solo estos archivos…"**.
  - El botón **Stash** abre una ventana con casillas para elegir los archivos, botones **Todos** y **Ninguno**, la opción **Solo lo preparado (staged)** y un campo de descripción. La ventana indica cuántos archivos se guardarán y cuántos seguirán en tus cambios.
  - Los archivos nuevos que marques se incluyen solos.
- **Restaurar un solo archivo de un stash.** En el detalle de un stash, el botón ↩ de cada archivo lo trae a tus cambios sin aplicar el resto. El stash sigue guardado.
- Menú contextual en los archivos del panel de cambios: stash, preparar, quitar de staging, descartar, mostrar en Finder y copiar ruta.

### Detalles técnicos
- `git stash push -- <archivos>` guarda también lo que esté preparado en otros archivos. Para evitarlo, GitPusky toma una "foto" de lo preparado, hace el stash solo con lo elegido y luego vuelve a preparar lo de los demás archivos. Si algo falla a medio camino, restaura la foto.
- "Solo lo preparado" se desactiva cuando hay archivos con una parte preparada y otra sin preparar, porque ahí `git stash push --staged` falla y además deja el stash creado.

## [1.3.0] - 2026-12-07

### Añadido
- **Vista previa antes de merge, rebase y reset.** En lugar de una simple confirmación, GitPusky muestra el grafo **Ahora** y el grafo **Después**, con los commits nuevos y los que salen de la rama marcados, más una explicación en español de lo que va a pasar. También avisa de:
  - **Merge:** si se hará fast-forward o commit de merge y, antes de empezar, en qué archivos habrá conflictos. Las opciones `--no-ff` y squash actualizan la vista previa al marcarlas.
  - **Rebase:** cuántos commits se reescriben, si alguno ya está en el servidor (y por qué conviene usar merge en ese caso) y los conflictos probables.
  - **Reset:** cuántos commits salen de la rama, cuáles no están en ninguna otra rama ni tag (solo recuperables con el reflog) y, en un reset hard, cuántos archivos con cambios sin commit se perderán.

## [1.2.0] - 2026-12-07

### Añadido
- **Modo aprendizaje** (botón 🎓 Aprender, o ⇧⌘A / Ctrl+Shift+A). Al activarlo:
  - Cada opción de los menús contextuales muestra el comando de Git que ejecuta.
  - Los botones de la barra superior lo muestran al pasar el mouse.
  - La caja de commit muestra en vivo el `git commit` que se va a ejecutar.
  - Un panel abajo, "Lo que hizo Git", registra cada comando ejecutado con una explicación en español. También registra los fetch automáticos y marca los que fallaron.

  La preferencia se recuerda entre sesiones.

## [1.1.0] - 2026-12-07

### Añadido
- **Pusky guardián.** Antes de cada commit, Pusky revisa los cambios preparados y avisa si encuentra:
  - Secretos: tokens de GitHub y npm, llaves de AWS, claves de API (Anthropic, OpenAI, Google, Stripe, Slack), llaves privadas, contraseñas dentro de URLs de bases de datos y posibles contraseñas en el código.
  - Archivos sensibles: `.env`, llaves y certificados (`.pem`, `.key`, `.p12`…), llaves SSH y archivos de credenciales.
  - Archivos grandes: desde 10 MB (advertencia) y desde 50 MB (alto).

  Puedes cancelar, quitar de staging los archivos marcados o hacer el commit de todos modos. Los valores se muestran ocultos. Para un falso positivo, basta un comentario `pusky:ignore` en la línea.
- Al abrir un repositorio, Pusky avisa si la dirección de algún remoto tiene un token o una contraseña escritos, y ofrece quitarlos.

### Corregido
- El título "Grafo" ya no se encima con "Mensaje del commit" en repositorios con una sola rama.

## [1.0.3] - 2026-12-05

### Corregido
- Las ramas remotas borradas en GitHub (por ejemplo, después de fusionar un pull request) ya desaparecen sin cerrar la app. GitPusky sincroniza con el servidor en silencio al volver a la ventana (como máximo una vez por minuto) y cada 5 minutos mientras está abierta.

## [1.0.2] - 2026-12-05

### Seguridad
- Electron se actualizó de la versión 33 (ya sin soporte ni parches de seguridad) a la 45.6.1, con el Chromium y el Node.js al día.
- electron-builder se actualizó a la versión 26.18. Con esto se corrigen las dos vulnerabilidades críticas y casi todas las altas de las herramientas de compilación.
- Las 12 advertencias que quedan (11 moderadas y 1 alta, en `tar`, `glob` y `minimatch`) están dentro de electron-builder. Solo se usan al compilar y no van dentro de la app instalada. Se resolverán cuando electron-builder actualice esas dependencias.

### Requisitos
- macOS 12 (Monterey) o posterior, y Windows 10 o posterior.

## [1.0.1] - 2026-12-04

### Cambiado
- Las acciones de GitHub Actions se actualizaron a versiones que usan Node 24 y quedaron fijadas por commit exacto.
- El flujo ya no guarda las credenciales de Git dentro de las máquinas de compilación.
- Las versiones se publican solas: al llegar a `main` una versión nueva en `package.json`, GitHub compila los instaladores y crea el tag y el Release.

### Añadido
- `CLAUDE.md` con el modo de trabajo del proyecto.
- `scripts/captura.js`, una herramienta de desarrollo para revisar la interfaz sin pantalla.

## [1.0.0] - 2026-12-03

Primera versión publicada:
- Grafo de ramas con commits, merges y tags.
- Staging y commits.
- Manejo de ramas, tags y stashes.
- Comparación de archivos.
- Limpieza de ramas fusionadas.
- Instaladores para macOS y Windows.
