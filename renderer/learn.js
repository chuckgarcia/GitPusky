/* Modo aprendizaje: explica en español qué hace cada comando de git que ejecuta GitPusky. */
(function (root) {
  'use strict';

  // Muestra un comando como se escribiría en la terminal
  function format(args) {
    if (args[0] === 'add-to-gitignore') return args.slice(1).map((r) => `echo "${r}" >> .gitignore`).join(' && ');
    if (args[0] === 'edit-gitignore') return '(editar .gitignore)';
    if (args[0] === 'resolve-conflict') return `(guardar ${args[1]} resuelto)`;
    const q = (a) => {
      if (a.includes('\n')) a = a.split('\n')[0] + ' …';
      if (a.length > 60) a = a.slice(0, 57) + '…';
      return /^[\w@%+=:,./^~{}-]+$/.test(a) ? a : `"${a.replace(/(["\\$`])/g, '\\$1')}"`;
    };
    return 'git ' + args.map(q).join(' ');
  }

  const has = (args, ...flags) => flags.some((f) => args.includes(f));

  function explain(args) {
    const [cmd, ...rest] = args;
    if (cmd === 'add-to-gitignore') return 'Agrega reglas al archivo .gitignore: Git deja de mostrar como "nuevos" los archivos que coinciden. No es un comando de Git; GitPusky edita el archivo.';
    if (cmd === 'resolve-conflict') return 'GitPusky guarda el archivo con los bloques que elegiste, ya sin marcas de conflicto. Después, git add lo marca como resuelto.';
    if (cmd === 'edit-gitignore') return 'Guarda el .gitignore. Haz commit de él para que las reglas apliquen a todos los que usan el repositorio.';
    const sub = rest.find((a) => !a.startsWith('-'));
    switch (cmd) {
      case 'fetch':
        return 'Descarga del servidor los commits, ramas y tags nuevos, sin tocar tus archivos ni tus ramas.' +
          (has(rest, '--prune') ? ' Con --prune también quita las ramas remotas que ya se borraron en el servidor.' : '');
      case 'pull':
        return 'Trae los cambios de la rama remota que sigue tu rama y los fusiona con la tuya. Equivale a un fetch seguido de un merge.' +
          (has(rest, '--ff-only') ? ' Con --ff-only solo avanza si no hace falta un commit de merge.' : '');
      case 'push':
        if (has(rest, '--delete')) return 'Borra una rama en el servidor. Tu copia local, si la tienes, no se toca.';
        if (rest.some((a) => a.startsWith('refs/tags/'))) return 'Sube un tag al servidor para que los demás lo vean.';
        return 'Sube tus commits al servidor.' +
          (has(rest, '-u') ? ' Con -u además deja configurada la rama remota que seguirá tu rama, para que los próximos push y pull sepan a dónde ir.' : '') +
          (has(rest, '--force-with-lease') ? ' --force-with-lease sobrescribe el servidor, pero solo si nadie subió algo nuevo desde tu último fetch.' : '');
      case 'commit':
        if (has(rest, '--amend')) return 'Reemplaza el último commit por uno nuevo con los cambios preparados y, si lo cambiaste, el mensaje nuevo. Evítalo si ese commit ya lo subiste.';
        return 'Guarda en el historial una "foto" de los cambios preparados (staging), con tu nombre, la fecha y el mensaje.';
      case 'add':
        return has(rest, '-A') ? 'Prepara (stage) todos los cambios: archivos nuevos, modificados y borrados.' : 'Prepara (stage) el archivo para que entre en el siguiente commit.';
      case 'restore':
        if (rest.some((x) => x.startsWith('--source='))) return 'Trae el archivo tal como está en esa versión (aquí, un stash) a tus archivos, sin aplicar nada más.';
        return has(rest, '--staged') ? 'Quita el archivo de staging. Tus cambios siguen en el archivo; solo dejan de estar preparados.'
          : 'Descarta los cambios del archivo y lo deja como estaba en el último commit. Esos cambios se pierden.';
      case 'rm':
        return has(rest, '--cached') ? 'Quita el archivo del repositorio (deja de seguirlo) sin borrarlo de tu disco. En el próximo commit queda registrado como eliminado del repo.' : 'Borra el archivo y prepara ese borrado.';
      case 'clean':
        return 'Borra archivos que Git no está siguiendo (archivos nuevos que nunca se agregaron). No se pueden recuperar.';
      case 'reset':
        if (has(rest, '--hard')) return 'Mueve la rama al commit indicado y BORRA los cambios posteriores, también los que no habías guardado.';
        if (has(rest, '--soft')) return 'Mueve la rama al commit indicado. Los cambios de los commits que "deshaces" quedan preparados (staged).';
        if (has(rest, '--mixed')) return 'Mueve la rama al commit indicado. Los cambios de los commits que "deshaces" quedan en tus archivos, sin preparar.';
        return 'Quita todos los archivos de staging. Tus cambios siguen en los archivos.';
      case 'checkout':
        if (has(rest, '-b')) return 'Crea una rama nueva y te cambia a ella.';
        if (has(rest, '--track')) return 'Crea una rama local que sigue a la rama remota y te cambia a ella.';
        if (has(rest, '--detach')) return 'Te lleva a ese commit sin estar en ninguna rama ("HEAD desacoplado"). Sirve para mirar el pasado; si haces commits ahí, crea una rama para no perderlos.';
        if (has(rest, '--ours', '--theirs')) return 'Resuelve el conflicto de ese archivo quedándote con una de las dos versiones.';
        return 'Te cambia a otra rama y actualiza tus archivos para que coincidan con ella.';
      case 'switch':
        return 'Te cambia a otra rama.';
      case 'branch':
        if (has(rest, '-d')) return 'Borra la rama local. Git se niega si tiene commits que no están en otra rama.';
        if (has(rest, '-D')) return 'Borra la rama local aunque tenga commits que no están en otra rama. Esos commits podrían perderse.';
        if (has(rest, '-m')) return 'Cambia el nombre de la rama.';
        return 'Crea una rama nueva apuntando a ese commit, sin cambiarte a ella.';
      case 'merge':
        if (has(rest, '--abort')) return 'Cancela el merge en curso y deja todo como estaba antes de empezarlo.';
        if (has(rest, '--squash')) return 'Junta todos los cambios de la otra rama en tus archivos, preparados, sin crear todavía el commit. Al hacer commit quedan como uno solo.';
        return 'Fusiona otra rama en la tuya.' + (has(rest, '--no-ff') ? ' Con --no-ff siempre crea un commit de merge, para que en el historial se vea dónde se unió la rama.'
          : ' Si tu rama no tiene commits propios, solo "avanza" (fast-forward); si no, crea un commit de merge.');
      case 'rebase':
        if (has(rest, '--abort')) return 'Cancela el rebase en curso y deja la rama como estaba.';
        if (has(rest, '--continue')) return 'Sigue con el rebase después de resolver los conflictos.';
        return 'Reescribe los commits de tu rama para colocarlos encima de la otra, como si hubieras empezado a trabajar desde ahí. Cambia los identificadores de esos commits.';
      case 'cherry-pick':
        if (has(rest, '--abort', '--continue')) return has(rest, '--abort') ? 'Cancela el cherry-pick en curso.' : 'Sigue con el cherry-pick después de resolver los conflictos.';
        return 'Copia los cambios de un commit de otra rama y los aplica como un commit nuevo en tu rama.';
      case 'revert':
        if (has(rest, '--abort', '--continue')) return has(rest, '--abort') ? 'Cancela el revert en curso.' : 'Sigue con el revert después de resolver los conflictos.';
        return 'Crea un commit nuevo que deshace los cambios de otro. A diferencia de reset, no reescribe el historial, así que es seguro con commits ya subidos.';
      case 'tag':
        if (has(rest, '-d')) return 'Borra el tag de tu copia local. Si ya lo habías subido, sigue en el servidor.';
        return has(rest, '-a') ? 'Crea un tag anotado (con mensaje, autor y fecha) que marca ese commit, normalmente una versión.'
          : 'Crea una etiqueta (tag) que marca ese commit, normalmente una versión.';
      case 'stash':
        if (sub === 'push' || !sub) {
          if (has(rest, '--staged')) return 'Guarda en el stash solo los cambios preparados (staged). Lo que no está preparado se queda en tus archivos.';
          if (has(rest, '--')) return 'Guarda en el stash solo los archivos indicados después de --; el resto de tus cambios se queda donde está.' + (has(rest, '-u') ? ' Con -u también incluye los archivos nuevos de esa lista.' : '');
          return 'Guarda tus cambios sin commit en un "cajón" aparte y deja tus archivos limpios.' + (has(rest, '-u') ? ' Con -u incluye los archivos nuevos.' : '');
        }
        if (sub === 'apply') return 'Aplica los cambios guardados en el stash y lo deja guardado.';
        if (sub === 'pop') return 'Aplica los cambios guardados en el stash y lo borra.';
        if (sub === 'drop') return 'Borra ese stash. Sus cambios se pierden.';
        return 'Maneja los cambios guardados en el stash.';
      case 'remote':
        if (sub === 'set-url') return 'Cambia la dirección del servidor remoto.';
        return 'Maneja los servidores remotos del repositorio.';
      case 'write-tree':
        return 'Guarda una "foto" de lo que tienes preparado (staging) para poder restaurarlo después. No cambia tus archivos.';
      case 'read-tree':
        return 'Restaura lo preparado (staging) a partir de una "foto" guardada antes.';
      case 'log':
        return has(rest, '--follow') ? 'Muestra los commits que cambiaron ese archivo. Con --follow sigue el historial aunque el archivo haya cambiado de nombre o de carpeta.' : 'Muestra el historial de commits.';
      case 'blame':
        return 'Muestra, para cada línea del archivo, en qué commit y quién la escribió por última vez.';
      case 'clone':
        return 'Descarga una copia completa de un repositorio, con todo su historial.';
      case 'init':
        return 'Convierte la carpeta en un repositorio de Git nuevo.';
      default:
        return '';
    }
  }

  const api = { format, explain };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Learn = api;
})(this);
