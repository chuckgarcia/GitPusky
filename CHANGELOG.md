# Cambios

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
