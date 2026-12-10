/* Conflictos: separa el resultado de `git merge-file --diff3` en partes comunes y bloques, y arma el archivo final. */
(function (root) {
  'use strict';

  // Divide en líneas conservando si el texto terminaba en salto de línea (y los \r de Windows dentro de cada línea)
  function lines(text) {
    if (!text) return { list: [], eol: false };
    const eol = text.endsWith('\n');
    const list = (eol ? text.slice(0, -1) : text).split('\n');
    return { list, eol };
  }

  const isMark = (l, m) => l.startsWith(m) && (l.length === 7 || l[7] === ' ' || l[7] === '\r');

  // Texto con marcas <<<<<<< ||||||| ======= >>>>>>> → [{type:'common', lines}, {type:'conflict', ours, base, theirs}]
  function parse(merged) {
    const { list, eol } = lines(merged);
    const regions = [];
    let common = [], cur = null, part = null;
    const flush = () => { if (common.length) { regions.push({ type: 'common', lines: common }); common = []; } };
    for (const l of list) {
      if (!cur && isMark(l, '<<<<<<<')) { flush(); cur = { type: 'conflict', ours: [], base: [], theirs: [] }; part = 'ours'; continue; }
      if (cur && part === 'ours' && isMark(l, '|||||||')) { part = 'base'; continue; }
      if (cur && (part === 'ours' || part === 'base') && isMark(l, '=======')) { part = 'theirs'; continue; }
      if (cur && part === 'theirs' && isMark(l, '>>>>>>>')) { regions.push(cur); cur = null; part = null; continue; }
      if (cur) cur[part].push(l); else common.push(l);
    }
    if (cur) { // marcas incompletas: tratar lo que quedó como texto común
      common.push(...cur.ours, ...cur.base, ...cur.theirs);
    }
    flush();
    return { regions, eol, count: regions.filter((r) => r.type === 'conflict').length };
  }

  // Opciones para resolver un bloque
  function choose(kind, r) {
    switch (kind) {
      case 'ours': return r.ours.slice();
      case 'theirs': return r.theirs.slice();
      case 'ours-theirs': return [...r.ours, ...r.theirs];
      case 'theirs-ours': return [...r.theirs, ...r.ours];
      case 'none': return [];
      default: return null;
    }
  }

  // resolutions: arreglo, una entrada por bloque en conflicto: { lines: [...], how, edited } o null si falta
  function build(parsed, resolutions) {
    const out = [];
    let k = 0;
    for (const r of parsed.regions) {
      if (r.type === 'common') out.push(...r.lines);
      else {
        const res = resolutions[k++];
        if (!res) return null;
        out.push(...res.lines);
      }
    }
    return out.join('\n') + (parsed.eol && out.length ? '\n' : '');
  }

  function hasMarkers(text) {
    return (text || '').split('\n').some((l) => isMark(l, '<<<<<<<') || isMark(l, '>>>>>>>'));
  }

  const api = { parse, choose, build, hasMarkers, lines };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Conflict = api;
})(this);
