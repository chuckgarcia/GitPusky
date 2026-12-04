/* Layout y dibujo del grafo de commits (carriles / "lanes"). */
(function (root) {
  'use strict';

  function firstFree(lanes) {
    const i = lanes.indexOf(null);
    return i === -1 ? lanes.length : i;
  }

  /**
   * commits: [{hash, parents: [hash...]}] en orden de arriba (más reciente) a abajo.
   * Devuelve por fila: col (carril del commit), before (carriles al entrar),
   * parentCols (carril al que va cada padre).
   */
  function computeLayout(commits) {
    const lanes = [];
    let maxLanes = 1;
    const rows = commits.map((c) => {
      const before = lanes.slice();
      let col = lanes.indexOf(c.hash);
      if (col === -1) { col = firstFree(lanes); lanes[col] = c.hash; }
      // Otros carriles que esperaban este commit convergen aquí y se cierran
      for (let j = 0; j < lanes.length; j++) if (j !== col && lanes[j] === c.hash) lanes[j] = null;

      const parentCols = [];
      if (!c.parents.length) {
        lanes[col] = null;
      } else {
        lanes[col] = c.parents[0];
        parentCols.push(col);
        for (const p of c.parents.slice(1)) {
          let k = lanes.indexOf(p);
          if (k === -1) { k = firstFree(lanes); lanes[k] = p; }
          parentCols.push(k);
        }
      }
      while (lanes.length && lanes[lanes.length - 1] == null) lanes.pop();
      maxLanes = Math.max(maxLanes, before.length, lanes.length, col + 1, ...parentCols.map((k) => k + 1));
      return { col, before, parentCols };
    });
    return { rows, maxLanes };
  }

  function drawGraph(ctx, layout, commits, from, to, o) {
    const { rowH, laneW, pad, colors, maxLanes, headHash } = o;
    const X = (j) => pad + Math.min(j, maxLanes - 1) * laneW + laneW / 2;
    const C = (j) => colors[j % colors.length];

    const seg = (x1, y1, x2, y2, color, dashed) => {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.setLineDash(dashed ? [3, 3] : []);
      ctx.moveTo(x1, y1);
      if (x1 === x2) ctx.lineTo(x2, y2);
      else {
        const my = (y1 + y2) / 2;
        ctx.bezierCurveTo(x1, my, x2, my, x2, y2);
      }
      ctx.stroke();
    };

    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let i = from; i < to; i++) {
      const r = layout.rows[i];
      const c = commits[i];
      const yt = i * rowH, yc = yt + rowH / 2, yb = yt + rowH;
      r.before.forEach((v, j) => {
        if (v == null) return;
        if (v === c.hash) seg(X(j), yt, X(r.col), yc, C(j));
        else seg(X(j), yt, X(j), yb, C(j));
      });
      r.parentCols.forEach((k) => seg(X(r.col), yc, X(k), yb, C(k), c.wip));
    }
    ctx.setLineDash([]);

    for (let i = from; i < to; i++) {
      const r = layout.rows[i];
      const c = commits[i];
      const cx = X(r.col), cy = i * rowH + rowH / 2, color = C(r.col);
      ctx.beginPath();
      if (c.wip) {
        ctx.setLineDash([2, 2]);
        ctx.arc(cx, cy, 6, 0, Math.PI * 2);
        ctx.fillStyle = '#1b1e24';
        ctx.fill();
        ctx.strokeStyle = '#c9d1d9';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);
        continue;
      }
      const merge = c.parents.length > 1;
      ctx.arc(cx, cy, merge ? 4 : 6, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#1b1e24';
      ctx.stroke();
      if (c.hash === headHash) {
        ctx.beginPath();
        ctx.arc(cx, cy, 9, 0, Math.PI * 2);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }

  const api = { computeLayout, drawGraph };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Graph = api;
})(this);
