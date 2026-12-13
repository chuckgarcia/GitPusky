// Sitio de GitPusky: todo el texto vive aquí. sitio.js arma la página con estos datos.
// Para cambiar un texto, edita este archivo; no hace falta tocar index.html ni estilos.css.
// La versión, la fecha y los enlaces de descarga NO van aquí: se leen del último Release de GitHub.

window.CONTENIDO = {
  repo: "chuckgarcia/GitPusky",

  portada: {
    titulo: ["Tus ramas, ", "claras", ".", "Tus commits, cuidados."],
    texto: "Un cliente Git visual para Mac y Windows. Ve el grafo de tu repositorio, prepara y compara cambios, resuelve conflictos con los nombres reales de tus ramas, y deja que Pusky revise tus commits antes de que se te escape una contraseña.",
    // Pusky grande junto al grafo: el ícono va sin cambios y la captura empieza después de él.
    composicion: {
      pusky: "img/icono-grande.png",
      grafo: "img/grafo-panel.jpg",
      alt: "Pusky, el pug del ícono de GitPusky, con las arrugas de la frente en forma de ramas, junto al grafo de ramas de la app con un repositorio de prueba"
    }
  },

  descargas: {
    mac: { titulo: "Descargar para Mac", corto: "Mac", detalle: "Apple Silicon (M1 o posterior) · .dmg" },
    windows: { titulo: "Descargar para Windows", corto: "Windows", detalle: "10 u 11 · .exe" },
    gratis: "Gratis y de código abierto",
    intel: "¿Mac con Intel? Por ahora GitPusky solo funciona en Mac con Apple Silicon.",
    telefono: "GitPusky es para computadora. Ábrela desde tu Mac o PC para descargarla.",
    copiar: { titulo: "Copiar enlace", detalle: "Para abrirlo en tu computadora", listo: "Enlace copiado" }
  },

  funciones: {
    titulo: "Lo que la hace distinta",
    lista: [
      { icono: "🐶", titulo: "Pusky guardián", texto: "Antes de cada commit busca contraseñas, llaves y archivos que no deberían subirse." },
      { icono: "👀", titulo: "Vista previa", texto: "Ve cómo quedará el grafo antes de un merge, rebase o reset, y si habrá conflictos." },
      { icono: "🎓", titulo: "Modo aprendizaje", texto: "Cada botón muestra el comando de Git que ejecuta, explicado en español." },
      { icono: "🗂️", titulo: "Tablero de repos", texto: "Todos tus repositorios en una vista: qué falta subir, bajar o terminar." },
      { icono: "🕰️", titulo: "Historial de un archivo", texto: "Todas sus versiones, aunque haya cambiado de nombre, y quién escribió cada línea." },
      { icono: "🧩", titulo: "Stash parcial y .gitignore fácil", texto: "Guarda solo los archivos que elijas e ignora archivos con un clic." }
    ]
  },

  // Bloques con captura, alternando lado.
  destacados: [
    {
      titulo: "Tu historial, claro",
      texto: "Cada rama con su color, los merges y los tags a la vista, y el detalle del commit a un clic.",
      puntos: ["Clic derecho para merge, rebase, cherry-pick, revert o reset.", "Diffs lado a lado o unificados.", "Busca commits por mensaje, autor o SHA."],
      captura: { ruta: "img/grafo.jpg", alt: "Ventana completa de GitPusky: repos y ramas a la izquierda, el grafo al centro y el detalle a la derecha" }
    },
    {
      titulo: "Conflictos sin miedo",
      texto: "Cada bloque con los dos lados, con el nombre de su rama. Un clic para elegir, o escríbelo a mano.",
      puntos: ["Lo que Git unió solo ya viene incluido.", "Guarda y pasa al siguiente archivo.", "Funciona en merge, rebase, pull, cherry-pick y revert."],
      captura: { ruta: "img/conflictos.jpg", alt: "Editor de conflictos de GitPusky con los dos lados de un bloque y el resultado abajo" }
    },
    {
      titulo: "Todos tus repos de un vistazo",
      texto: "Agrega tu carpeta de proyectos y GitPusky te dice cuáles necesitan atención.",
      puntos: ["Cambios sin guardar, commits por subir o por bajar, y stashes olvidados.", "Pull y push desde la lista, sin abrir cada repo.", "Fetch de todos con un clic."],
      captura: { ruta: "img/tablero.jpg", alt: "Tablero de repositorios de GitPusky con insignias de cambios, por subir y por bajar" }
    }
  ],

  instalar: {
    titulo: "Instalar",
    mac: [
      "Abre el <b>.dmg</b> y arrastra GitPusky a <b>Aplicaciones</b>.",
      "GitPusky todavía no está firmada por Apple. Es normal que macOS pida confirmación la primera vez: haz <b>clic derecho → Abrir</b>.",
      { texto: "Si macOS dice que está «dañada», no lo está. Pega esto en la Terminal y vuelve a abrirla:", comando: "xattr -cr /Applications/GitPusky.app\ncodesign --force --deep -s - /Applications/GitPusky.app" },
      { texto: "Necesitas Git. Si no lo tienes, instálalo con:", comando: "xcode-select --install" }
    ],
    windows: [
      "Ejecuta <b>GitPusky-Setup.exe</b>.",
      "GitPusky todavía no está firmada, así que Windows mostrará «Windows protegió tu PC». Haz clic en <b>Más información → Ejecutar de todas formas</b>.",
      "Necesitas Git. Si no lo tienes, instala <b>Git for Windows</b> desde git-scm.com.",
      "En Windows los atajos usan <b>Ctrl</b> en lugar de ⌘."
    ]
  },

  pie: {
    autor: "Hecha por Carlos García, con ayuda de Pusky 🐾",
    enlaces: [
      { texto: "Código en GitHub", url: "https://github.com/chuckgarcia/GitPusky" },
      { texto: "Todas las versiones", url: "https://github.com/chuckgarcia/GitPusky/releases" },
      { texto: "chuckrisko.com", url: "https://chuckrisko.com" }
    ]
  }
};
