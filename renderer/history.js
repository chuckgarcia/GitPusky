/* Historial de un archivo: lee `git log --follow --numstat -z` y `git blame --porcelain`. */
(function (root) {
  'use strict';

  const LOG_FORMAT = '%x1e%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%s';

  // Salida de: git log --follow -M --format=LOG_FORMAT --numstat -z -- <archivo>
  // Devuelve [{hash, parents, author, email, time, subject, path, oldPath, adds, dels, binary, renamed, created}]
  function parseLog(out) {
    const recs = (out || '').split('\x1e').filter((r) => r.trim());
    const list = recs.map((rec) => {
      const z = rec.split('\0');
      const [hash, parents, author, email, at, subject] = z[0].split('\x1f');
      const c = { hash, parents: parents ? parents.split(' ').filter(Boolean) : [], author, email, time: +at * 1000, subject: subject || '',
        path: null, oldPath: null, adds: 0, dels: 0, binary: false, renamed: false, created: false };
      // z[1] = "\n<adds>\t<dels>\t<path>" o, si fue renombrado, "\n<adds>\t<dels>\t" seguido de z[2]=viejo, z[3]=nuevo
      const stat = (z[1] || '').replace(/^\n/, '');
      const m = /^(-|\d+)\t(-|\d+)\t(.*)$/.exec(stat);
      if (m) {
        c.binary = m[1] === '-';
        c.adds = c.binary ? 0 : +m[1];
        c.dels = c.binary ? 0 : +m[2];
        if (m[3]) c.path = m[3];
        else { c.oldPath = z[2]; c.path = z[3]; c.renamed = c.oldPath !== c.path; }
      }
      return c;
    }).filter((c) => c.hash);
    if (list.length) {
      const first = list[list.length - 1];
      if (!first.renamed) first.created = true;
    }
    // Los commits sin línea de estadísticas (por ejemplo, merges) heredan la ruta del siguiente más nuevo
    let lastPath = null;
    for (const c of list) { if (c.path) lastPath = c.path; else c.path = lastPath; }
    return list;
  }

  // Salida de: git blame --porcelain <commit> -- <archivo>
  // Devuelve { lines: [{hash, author, time, summary, lineNo, text}], commits: Map }
  function parseBlame(out) {
    const commits = new Map();
    const lines = [];
    const rows = (out || '').split('\n');
    let cur = null;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const head = /^([0-9a-f]{40}) (\d+) (\d+)(?: (\d+))?$/.exec(r);
      if (head) {
        if (!commits.has(head[1])) commits.set(head[1], { hash: head[1], author: '', time: 0, summary: '' });
        cur = { hash: head[1], lineNo: +head[3] };
        continue;
      }
      if (!cur) continue;
      const info = commits.get(cur.hash);
      if (r.startsWith('\t')) {
        lines.push({ hash: cur.hash, lineNo: cur.lineNo, text: r.slice(1), author: info.author, time: info.time, summary: info.summary });
        cur = null;
      } else if (r.startsWith('author ')) info.author = r.slice(7);
      else if (r.startsWith('author-time ')) info.time = +r.slice(12) * 1000;
      else if (r.startsWith('summary ')) info.summary = r.slice(8);
    }
    // Los datos de un commit solo vienen la primera vez que aparece: completarlos en todas sus líneas
    for (const l of lines) { const i = commits.get(l.hash); l.author = i.author; l.time = i.time; l.summary = i.summary; }
    return { lines, commits };
  }

  // Edad relativa de una línea frente a la más nueva y la más vieja del archivo: 0 (vieja) a 1 (reciente)
  function ageScale(lines) {
    const ts = lines.map((l) => l.time).filter(Boolean);
    if (!ts.length) return () => 0;
    const min = Math.min(...ts), max = Math.max(...ts);
    return (t) => (max === min ? 1 : (t - min) / (max - min));
  }

  function shortName(name) {
    const p = (name || '').trim().split(/\s+/);
    return p[0] || '?';
  }

  const api = { LOG_FORMAT, parseLog, parseBlame, ageScale, shortName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.History = api;
})(this);
