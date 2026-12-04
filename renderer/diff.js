/* Parseo y render de diffs unificados (vista dividida y unificada). */
(function (root) {
  'use strict';

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MAX_LINES = 25000;

  function parseDiff(text) {
    const lines = text.split('\n');
    const hunks = [];
    const meta = [];
    let cur = null, oldNo = 0, newNo = 0, combined = false, binary = false, total = 0, truncated = false;

    for (const raw of lines) {
      if (raw.startsWith('diff --git') || raw.startsWith('diff --cc') || raw.startsWith('diff --combined')) {
        cur = null; meta.push(raw); continue;
      }
      if (raw.startsWith('@@')) {
        const m = raw.match(/^(@@+) -(\d+)(?:,\d+)?(?: -\d+(?:,\d+)?)* \+(\d+)(?:,\d+)? @@+ ?(.*)$/);
        combined = !!(m && m[1].length > 2);
        cur = { header: raw, lines: [] };
        hunks.push(cur);
        oldNo = m ? +m[2] : 0;
        newNo = m ? +m[3] : 0;
        continue;
      }
      if (!cur) {
        meta.push(raw);
        if (/^Binary files .* differ$/.test(raw) || raw === 'GIT binary patch') binary = true;
        continue;
      }
      if (total >= MAX_LINES) { truncated = true; continue; }
      if (raw === '') continue;
      if (combined) {
        const p = raw.slice(0, 2);
        const type = p.includes('-') ? '-' : p.includes('+') ? '+' : ' ';
        cur.lines.push({ type, text: raw.slice(2), oldNo: null, newNo: type === '-' ? null : newNo++ });
      } else {
        const t = raw[0];
        if (t === '+') cur.lines.push({ type: '+', text: raw.slice(1), oldNo: null, newNo: newNo++ });
        else if (t === '-') cur.lines.push({ type: '-', text: raw.slice(1), oldNo: oldNo++, newNo: null });
        else if (t === ' ') cur.lines.push({ type: ' ', text: raw.slice(1), oldNo: oldNo++, newNo: newNo++ });
        else if (t === '\\') cur.lines.push({ type: '\\', text: raw });
        else { cur = null; meta.push(raw); continue; }
      }
      total++;
    }
    let adds = 0, dels = 0;
    hunks.forEach((h) => h.lines.forEach((l) => { if (l.type === '+') adds++; else if (l.type === '-') dels++; }));
    return { hunks, meta, binary, combined, truncated, adds, dels };
  }

  // Resalta la parte que cambió dentro de una línea modificada
  function inline(a, b) {
    let p = 0;
    const max = Math.min(a.length, b.length);
    while (p < max && a[p] === b[p]) p++;
    let s = 0;
    while (s < max - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
    if (p + s === 0) return [esc(a), esc(b)];
    const wrap = (str) => esc(str.slice(0, p)) + (str.length - s > p ? `<mark>${esc(str.slice(p, str.length - s))}</mark>` : '') + esc(str.slice(str.length - s));
    return [wrap(a), wrap(b)];
  }

  // Agrupa en bloques: contexto, o (eliminadas + añadidas) emparejadas
  function blocks(hunk) {
    const out = [];
    const L = hunk.lines;
    let i = 0;
    while (i < L.length) {
      const l = L[i];
      if (l.type === ' ') { out.push({ ctx: l }); i++; continue; }
      if (l.type === '\\') { i++; continue; }
      const dels = [], adds = [];
      while (i < L.length && (L[i].type === '-' || L[i].type === '\\')) { if (L[i].type === '-') dels.push(L[i]); i++; }
      while (i < L.length && (L[i].type === '+' || L[i].type === '\\')) { if (L[i].type === '+') adds.push(L[i]); i++; }
      out.push({ dels, adds });
    }
    return out;
  }

  function renderSplit(d) {
    let html = '<table class="diff split"><colgroup><col class="ln"><col><col class="ln"><col></colgroup>';
    for (const h of d.hunks) {
      html += `<tr class="hunk"><td colspan="4">${esc(h.header)}</td></tr>`;
      for (const b of blocks(h)) {
        if (b.ctx) {
          const t = esc(b.ctx.text);
          html += `<tr><td class="ln">${b.ctx.oldNo ?? ''}</td><td class="code">${t}</td><td class="ln">${b.ctx.newNo ?? ''}</td><td class="code">${t}</td></tr>`;
          continue;
        }
        const n = Math.max(b.dels.length, b.adds.length);
        for (let k = 0; k < n; k++) {
          const dl = b.dels[k], al = b.adds[k];
          let dt = dl ? esc(dl.text) : '', at = al ? esc(al.text) : '';
          if (dl && al) [dt, at] = inline(dl.text, al.text);
          html += '<tr>' +
            (dl ? `<td class="ln del">${dl.oldNo ?? ''}</td><td class="code del">${dt}</td>` : '<td class="ln empty"></td><td class="code empty"></td>') +
            (al ? `<td class="ln add">${al.newNo ?? ''}</td><td class="code add">${at}</td>` : '<td class="ln empty"></td><td class="code empty"></td>') +
            '</tr>';
        }
      }
    }
    return html + '</table>';
  }

  function renderUnified(d) {
    let html = '<table class="diff unified"><colgroup><col class="ln"><col class="ln"><col></colgroup>';
    for (const h of d.hunks) {
      html += `<tr class="hunk"><td colspan="3">${esc(h.header)}</td></tr>`;
      for (const b of blocks(h)) {
        if (b.ctx) {
          html += `<tr><td class="ln">${b.ctx.oldNo ?? ''}</td><td class="ln">${b.ctx.newNo ?? ''}</td><td class="code"> ${esc(b.ctx.text)}</td></tr>`;
          continue;
        }
        const pairs = Math.min(b.dels.length, b.adds.length);
        const dh = b.dels.map((l) => esc(l.text)), ah = b.adds.map((l) => esc(l.text));
        for (let k = 0; k < pairs; k++) [dh[k], ah[k]] = inline(b.dels[k].text, b.adds[k].text);
        b.dels.forEach((l, k) => { html += `<tr><td class="ln del">${l.oldNo ?? ''}</td><td class="ln del"></td><td class="code del">-${dh[k]}</td></tr>`; });
        b.adds.forEach((l, k) => { html += `<tr><td class="ln add"></td><td class="ln add">${l.newNo ?? ''}</td><td class="code add">+${ah[k]}</td></tr>`; });
      }
    }
    return html + '</table>';
  }

  const api = { parseDiff, renderSplit, renderUnified, esc };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Diff = api;
})(this);
