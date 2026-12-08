/* Vista previa: arma el grafo "después" de un merge, rebase o reset a partir del grafo "antes". */
(function (root) {
  'use strict';

  // commits: [{hash, parents, subject}] de arriba (más reciente) a abajo
  // labels: Map hash → [{name, type, current}]
  function clone(commits, labels) {
    return commits.map((c) => ({ ...c, labels: (labels.get(c.hash) || []).map((l) => ({ ...l })) }));
  }

  function moveLabel(list, name, toHash) {
    let label = null;
    for (const c of list) {
      const i = c.labels.findIndex((l) => l.type === 'head' && l.name === name);
      if (i !== -1) { label = c.labels.splice(i, 1)[0]; c.labelMoved = true; }
    }
    const target = list.find((c) => c.hash === toHash);
    if (target && label) { target.labels.unshift({ ...label, moved: true }); }
  }

  function reachable(list, fromHash) {
    const byHash = new Map(list.map((c) => [c.hash, c]));
    const seen = new Set();
    const stack = [fromHash];
    while (stack.length) {
      const h = stack.pop();
      if (seen.has(h) || !byHash.has(h)) continue;
      seen.add(h);
      byHash.get(h).parents.forEach((p) => stack.push(p));
    }
    return seen;
  }

  /**
   * o: { kind: 'merge'|'ff'|'squash'|'rebase'|'reset'|'none',
   *      commits, labels, head, headName, target, targetName, own (hashes base..HEAD, recientes primero) }
   * Devuelve { before, after } con commits marcados: isNew, ghost
   */
  function scenario(o) {
    const before = clone(o.commits, o.labels);
    let after = clone(o.commits, o.labels);

    if (o.kind === 'merge') {
      after.unshift({ hash: '__merge', parents: [o.head, o.target], subject: `Merge branch '${o.targetName}'`, labels: [], isNew: true });
      moveLabel(after, o.headName, '__merge');
    } else if (o.kind === 'ff') {
      moveLabel(after, o.headName, o.target);
    } else if (o.kind === 'rebase') {
      const own = o.own || [];
      const ownSet = new Set(own);
      const copies = own.map((h, i) => {
        const orig = after.find((c) => c.hash === h);
        return { hash: '__r' + i, parents: [i + 1 < own.length ? '__r' + (i + 1) : o.target], subject: orig ? orig.subject : '', labels: [], isNew: true };
      });
      // Los originales desaparecen, salvo que otra referencia los mantenga (se muestran como fantasma)
      const headLabel = { name: o.headName, type: 'head', current: true, moved: true };
      after = after.filter((c) => {
        if (!ownSet.has(c.hash)) return true;
        c.labels = c.labels.filter((l) => !(l.type === 'head' && l.name === o.headName));
        if (c.labels.length) { c.ghost = true; return true; }
        return false;
      });
      if (copies.length) copies[0].labels.push(headLabel);
      after = [...copies, ...after];
    } else if (o.kind === 'reset') {
      moveLabel(after, o.headName, o.target);
      // Los commits que dejan de ser alcanzables desde alguna etiqueta quedan como fantasma
      const keep = new Set();
      after.forEach((c) => { if (c.labels.length) reachable(after, c.hash).forEach((h) => keep.add(h)); });
      // Si sabemos cuáles quedan sin ninguna referencia (o.orphans), solo esos se marcan
      after.forEach((c) => { if (!keep.has(c.hash) && (!o.orphans || o.orphans.has(c.hash))) c.ghost = true; });
    }
    return { before, after };
  }

  const api = { scenario };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Preview = api;
})(this);
