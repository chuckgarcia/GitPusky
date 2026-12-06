# Cambios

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
