/* Pusky guardián: busca secretos, archivos sensibles y archivos enormes antes de un commit. */
(function (root) {
  'use strict';

  const MB = 1024 * 1024;
  const LARGE_WARN = 10 * MB;   // GitHub avisa desde 50 MB y rechaza desde 100 MB
  const LARGE_HIGH = 50 * MB;
  const IGNORE_MARK = 'pusky:ignore';

  // Patrones de secretos con muy pocos falsos positivos
  const SECRET_RULES = [
    { id: 'github-token', label: 'Token de GitHub', re: /\b(gh[pousr]_[A-Za-z0-9]{36,})\b/ },
    { id: 'github-pat', label: 'Token de GitHub', re: /\b(github_pat_[A-Za-z0-9_]{50,})\b/ },
    { id: 'aws-key', label: 'Llave de acceso de AWS', re: /\b((?:AKIA|ASIA)[0-9A-Z]{16})\b/ },
    { id: 'aws-secret', label: 'Secreto de AWS', re: /aws_secret_access_key\s*[=:]\s*["']?([A-Za-z0-9/+=]{40})\b/i },
    { id: 'private-key', label: 'Llave privada', re: /(-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----)/, noMask: true },
    { id: 'anthropic', label: 'Clave de API de Anthropic', re: /\b(sk-ant-[A-Za-z0-9_-]{20,})/ },
    { id: 'openai', label: 'Clave de API de OpenAI', re: /\b(sk-(?!ant-)(?:proj-)?[A-Za-z0-9_-]{32,})/ },
    { id: 'google-api', label: 'Clave de API de Google', re: /\b(AIza[0-9A-Za-z_-]{35})\b/ },
    { id: 'stripe', label: 'Clave secreta de Stripe', re: /\b((?:sk|rk)_live_[0-9a-zA-Z]{20,})\b/ },
    { id: 'slack', label: 'Token de Slack', re: /\b(xox[baprs]-[0-9A-Za-z-]{10,})\b/ },
    { id: 'npm', label: 'Token de npm', re: /\b(npm_[A-Za-z0-9]{36})\b/ },
    { id: 'db-url', label: 'Contraseña en una URL de conexión', re: /\b((?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|mariadb|redis|amqp|mssql):\/\/[^:\s/@]+:([^@\s/]{3,})@)/i },
  ];
  // Patrón genérico: más propenso a falsos positivos, se reporta como advertencia
  const GENERIC_RULE = {
    id: 'generic', label: 'Posible contraseña o clave',
    re: /\b(?:password|passwd|pwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret)\b["']?\s*[:=]\s*["']([^"'\s]{8,})["']/i,
  };
  const PLACEHOLDER = /^(x+|\*+|\.+|changeme|change_me|your[_-].*|<.*>|\$\{.*\}|\{\{.*\}\}|example.*|test.*|dummy.*|placeholder.*|password|secret|null|undefined|process\.env.*)$/i;

  // Archivos que casi nunca deberían subirse
  const FILE_RULES = [
    { label: 'Archivo de variables de entorno', test: (n) => /^\.env(\..+)?$/.test(n) && !/\.(example|sample|template|dist|defaults)$/i.test(n) },
    { label: 'Llave privada o certificado', test: (n) => /\.(pem|key|p12|pfx|jks|keystore|ppk)$/i.test(n) },
    { label: 'Llave SSH', test: (n) => /^id_(rsa|dsa|ecdsa|ed25519)$/.test(n) },
    { label: 'Archivo de credenciales', test: (n) => /^(credentials(\.json)?|\.netrc|\.git-credentials|\.pgpass|service[-_]account.*\.json)$/i.test(n) },
  ];

  function mask(s) {
    if (s.length <= 8) return '•'.repeat(s.length);
    return s.slice(0, 4) + '•'.repeat(Math.min(12, s.length - 6)) + s.slice(-2);
  }

  function baseName(p) { return p.split('/').pop(); }

  /**
   * diffText: salida de `git diff --cached -U0 --no-color --no-ext-diff`
   * files: [{ path, size }] archivos preparados (añadidos o modificados) con su tamaño en bytes
   * Devuelve [{ level: 'alto'|'medio', kind, label, path, line, preview }]
   */
  function scan(diffText, files) {
    const out = [];
    const seen = new Set();
    const push = (f) => {
      const key = `${f.path}|${f.line}|${f.kind}|${f.label}`;
      if (!seen.has(key)) { seen.add(key); out.push(f); }
    };

    for (const f of files || []) {
      const name = baseName(f.path);
      const rule = FILE_RULES.find((r) => r.test(name));
      if (rule) push({ level: 'alto', kind: 'archivo', label: rule.label, path: f.path, line: null, preview: name });
      if (f.size >= LARGE_HIGH) push({ level: 'alto', kind: 'tamaño', label: `Archivo muy grande (${(f.size / MB).toFixed(1)} MB). GitHub rechaza archivos de más de 100 MB`, path: f.path, line: null, preview: '' });
      else if (f.size >= LARGE_WARN) push({ level: 'medio', kind: 'tamaño', label: `Archivo grande (${(f.size / MB).toFixed(1)} MB)`, path: f.path, line: null, preview: '' });
    }

    let path = null, lineNo = 0;
    for (const raw of (diffText || '').split('\n')) {
      if (raw.startsWith('+++ ')) { path = raw.slice(4).replace(/^b\//, ''); if (path === '/dev/null') path = null; continue; }
      if (raw.startsWith('@@')) { const m = /\+(\d+)/.exec(raw); lineNo = m ? +m[1] : 0; continue; }
      if (!path || !raw.startsWith('+') || raw.startsWith('+++')) continue;
      const line = raw.slice(1);
      const n = lineNo++;
      if (line.length > 4000 || line.includes(IGNORE_MARK)) continue;
      let hit = false;
      for (const r of SECRET_RULES) {
        const m = r.re.exec(line);
        if (m) {
          const secret = m[2] || m[1];
          push({ level: 'alto', kind: 'secreto', label: r.label, path, line: n, preview: (r.noMask ? line.trim() : line.trim().replace(secret, mask(secret))).slice(0, 140) });
          hit = true;
        }
      }
      if (!hit) {
        const m = GENERIC_RULE.re.exec(line);
        if (m && !PLACEHOLDER.test(m[1])) {
          push({ level: 'medio', kind: 'secreto', label: GENERIC_RULE.label, path, line: n, preview: line.trim().replace(m[1], mask(m[1])).slice(0, 140) });
        }
      }
    }
    return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'alto' ? -1 : 1));
  }

  // Detecta usuario/contraseña o token escritos dentro de la URL de un remoto
  function remoteCredentials(remoteVerbose) {
    const found = new Map();
    for (const line of (remoteVerbose || '').split('\n')) {
      const m = /^(\S+)\s+(\S+)\s+\((fetch|push)\)$/.exec(line.trim());
      if (!m) continue;
      const [, name, url] = m;
      const u = /^(https?:\/\/)([^/@\s]+)@(.+)$/.exec(url);
      if (u && u[2].includes(':')) found.set(name, { name, url: url.replace(u[2] + '@', u[2].split(':')[0] + ':••••@'), clean: u[1] + u[3] });
      else if (u && /^(gh[pousr]_|github_pat_)/.test(u[2])) found.set(name, { name, url: url.replace(u[2] + '@', '••••@'), clean: u[1] + u[3] });
    }
    return [...found.values()];
  }

  const api = { scan, remoteCredentials, mask, IGNORE_MARK };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Guardian = api;
})(this);
