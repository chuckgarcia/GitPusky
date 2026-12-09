/* .gitignore: plantillas, reglas para ignorar un archivo/extensión/carpeta y combinación sin duplicados. */
(function (root) {
  'use strict';

  const TEMPLATES = [
    { id: 'secretos', label: 'Secretos', markers: [], always: true, rules: [
      '.env', '.env.*', '!.env.example', '!.env.sample', '*.pem', '*.key', '*.p12', '*.pfx', '*.jks', '*.keystore'] },
    { id: 'node', label: 'Node', markers: ['package.json'], rules: [
      'node_modules/', 'dist/', 'build/', 'coverage/', '.npm/', '.cache/', '.eslintcache', '.next/', '.turbo/',
      'npm-debug.log*', 'yarn-debug.log*', 'yarn-error.log*', 'pnpm-debug.log*'] },
    { id: 'maven', label: 'Java · Maven', markers: ['pom.xml'], rules: [
      'target/', '*.class', 'hs_err_pid*', 'replay_pid*'] },
    { id: 'gradle', label: 'Java · Gradle', markers: ['build.gradle', 'build.gradle.kts', 'settings.gradle'], rules: [
      '.gradle/', 'build/', '!gradle/wrapper/gradle-wrapper.jar', '*.class', 'out/'] },
    { id: 'python', label: 'Python', markers: ['requirements.txt', 'pyproject.toml', 'setup.py'], rules: [
      '__pycache__/', '*.py[cod]', '.venv/', 'venv/', '*.egg-info/', '.pytest_cache/', '.mypy_cache/', '.ipynb_checkpoints/', 'dist/', 'build/'] },
    { id: 'go', label: 'Go', markers: ['go.mod'], rules: ['/bin/', '*.exe', '*.test', '*.out', 'vendor/'] },
    { id: 'rust', label: 'Rust', markers: ['Cargo.toml'], rules: ['target/'] },
    { id: 'macos', label: 'macOS', markers: [], os: 'darwin', rules: [
      '.DS_Store', '.AppleDouble', '.LSOverride', '._*', '.Spotlight-V100', '.Trashes'] },
    { id: 'windows', label: 'Windows', markers: [], os: 'win32', rules: ['Thumbs.db', 'ehthumbs.db', 'Desktop.ini', '$RECYCLE.BIN/'] },
    { id: 'vscode', label: 'VS Code', markers: ['.vscode'], rules: [
      '.vscode/*', '!.vscode/settings.json', '!.vscode/tasks.json', '!.vscode/launch.json', '!.vscode/extensions.json'] },
    { id: 'jetbrains', label: 'IntelliJ / JetBrains', markers: ['.idea'], rules: ['.idea/', '*.iml'] },
    { id: 'logs', label: 'Logs', markers: [], rules: ['*.log', 'logs/'] },
  ];

  // Plantillas sugeridas según los archivos de la raíz y el sistema operativo
  function suggest(markers, platform) {
    const m = new Set(markers || []);
    return TEMPLATES.filter((t) => t.always || (t.os && t.os === platform) || t.markers.some((x) => m.has(x))).map((t) => t.id);
  }

  const norm = (l) => l.trim().replace(/^\/(?=[^/])/, '').replace(/\/+$/, '');

  // Agrega reglas al contenido sin repetir las que ya están (comparación tolerante a / inicial y final)
  function merge(content, rules, header) {
    const lines = (content || '').split('\n');
    const have = new Set(lines.map(norm).filter((l) => l && !l.startsWith('#')));
    const add = [];
    for (const r of rules) {
      const n = norm(r);
      if (!n || have.has(n)) continue;
      have.add(n);
      add.push(r);
    }
    if (!add.length) return { content: content || '', added: [] };
    let out = (content || '').replace(/\s*$/, '');
    if (out) out += '\n\n';
    if (header) out += `# ${header}\n`;
    out += add.join('\n') + '\n';
    return { content: out, added: add };
  }

  // Escapa caracteres con significado especial en .gitignore
  const escRule = (s) => s.replace(/([*?[\]!#\\])/g, '\\$1').replace(/^ /, '\\ ').replace(/ $/, '\\ ');

  // Opciones para ignorar un archivo concreto
  function optionsFor(filePath) {
    const opts = [{ kind: 'file', rule: '/' + escRule(filePath), label: `Este archivo (${filePath})` }];
    const base = filePath.split('/').pop();
    const dot = base.lastIndexOf('.');
    if (dot > 0 && dot < base.length - 1) {
      const ext = base.slice(dot + 1);
      opts.push({ kind: 'ext', rule: '*.' + escRule(ext), label: `Todos los archivos *.${ext}` });
    }
    const dir = filePath.includes('/') ? filePath.slice(0, filePath.lastIndexOf('/')) : null;
    if (dir) opts.push({ kind: 'dir', rule: '/' + escRule(dir) + '/', label: `La carpeta ${dir}/` });
    return opts;
  }

  const api = { TEMPLATES, suggest, merge, optionsFor, escRule };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Gitignore = api;
})(this);
