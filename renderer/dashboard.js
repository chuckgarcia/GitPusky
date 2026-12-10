/* Tablero de repos: interpreta el estado de cada repo y decide insignias, urgencia y acción. */
(function (root) {
  'use strict';

  const DAY = 24 * 3600 * 1000;
  const FORGOTTEN_DAYS = 7;

  // Salida de `git status --porcelain=v2 --branch -z`
  function parseStatus(out) {
    const r = { branch: null, detached: false, upstream: null, ahead: 0, behind: 0, gone: false, changed: [], conflicts: 0, untracked: 0 };
    let hasAb = false;
    const parts = (out || '').split('\0');
    for (let i = 0; i < parts.length; i++) {
      const l = parts[i];
      if (!l) continue;
      if (l.startsWith('# branch.head ')) { const h = l.slice(14); if (h === '(detached)') r.detached = true; else r.branch = h; }
      else if (l.startsWith('# branch.upstream ')) r.upstream = l.slice(18);
      else if (l.startsWith('# branch.ab ')) { hasAb = true; const m = /\+(\d+) -(\d+)/.exec(l); if (m) { r.ahead = +m[1]; r.behind = +m[2]; } }
      else if (l[0] === '1') r.changed.push(l.split(' ').slice(8).join(' '));
      else if (l[0] === '2') { r.changed.push(l.split(' ').slice(9).join(' ')); i++; } // renombre: la ruta original viene después
      else if (l[0] === 'u') { r.conflicts++; r.changed.push(l.split(' ').slice(10).join(' ')); }
      else if (l[0] === '?') { r.untracked++; r.changed.push(l.slice(2)); }
    }
    r.gone = !!r.upstream && !hasAb;
    return r;
  }

  function ago(ms, now = Date.now()) {
    const d = Math.max(0, now - ms);
    const m = Math.round(d / 60000), h = Math.round(d / 3600000), days = Math.round(d / DAY);
    if (m < 1) return 'hace un momento';
    if (m < 60) return `hace ${m} min`;
    if (h < 24) return `hace ${h} h`;
    if (days < 14) return `hace ${days} día${days === 1 ? '' : 's'}`;
    if (days < 60) return `hace ${Math.round(days / 7)} semanas`;
    if (days < 365) return `hace ${Math.round(days / 30)} meses`;
    const y = Math.round(days / 365);
    return `hace ${y} año${y === 1 ? '' : 's'}`;
  }

  const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  const STATE = { merge: 'merge', rebase: 'rebase', 'cherry-pick': 'cherry-pick', revert: 'revert' };

  /**
   * x: { name, status (parseStatus), state, newestChange, stashes: [timestamps s], hasRemote, lastTime, lastSubject, error }
   * Devuelve { badges: [{text, tone}], urgency, action: 'open'|'push'|'pull', notes: [texto Pusky], tone }
   */
  function summarize(x, now = Date.now()) {
    if (x.error) return { badges: [{ text: 'no se pudo leer', tone: 'r' }], urgency: 5, action: 'open', notes: [], tone: 'r' };
    const s = x.status;
    const badges = [], notes = [];
    let urgency = 0, action = 'open', tone = 'g';
    const nChanges = s.changed.length;
    if (x.state || s.conflicts) {
      badges.push({ text: `⚠ ${x.state ? STATE[x.state] + ' a medias' : 'conflictos'}${s.conflicts ? ' · ' + plural(s.conflicts, 'conflicto', 'conflictos') : ''}`, tone: 'r' });
      urgency = Math.max(urgency, 100); tone = 'r';
    }
    if (nChanges && !s.conflicts) {
      badges.push({ text: `✎ ${plural(nChanges, 'cambio', 'cambios')}`, tone: 'y' });
      urgency = Math.max(urgency, 50); if (tone === 'g') tone = 'y';
      if (x.newestChange && now - x.newestChange > FORGOTTEN_DAYS * DAY) notes.push(`tiene cambios sin commit desde ${ago(x.newestChange, now)}.`);
    }
    if (s.ahead) { badges.push({ text: `↑ ${s.ahead} por subir`, tone: 'g' }); urgency = Math.max(urgency, 40); if (tone === 'g') tone = 'y'; }
    if (s.behind) { badges.push({ text: `↓ ${s.behind} por bajar`, tone: 'b' }); urgency = Math.max(urgency, 30); if (tone === 'g') tone = 'b'; }
    if (s.gone) { badges.push({ text: `✕ rama remota borrada: ${s.upstream.split('/').slice(1).join('/')}`, tone: 'r' }); urgency = Math.max(urgency, 20); if (tone === 'g') tone = 'y'; }
    if (s.detached) { badges.push({ text: 'HEAD desacoplado', tone: 'y' }); urgency = Math.max(urgency, 15); if (tone === 'g') tone = 'y'; }
    if (x.stashes && x.stashes.length) {
      badges.push({ text: `⇣ ${plural(x.stashes.length, 'stash', 'stashes')}`, tone: '' });
      const oldest = Math.min(...x.stashes) * 1000;
      if (now - oldest > FORGOTTEN_DAYS * DAY) notes.push(`tiene ${x.stashes.length === 1 ? 'un stash guardado' : 'stashes guardados'} desde ${ago(oldest, now)}.`);
    }
    if (!x.hasRemote) badges.push({ text: 'sin remoto', tone: '' });
    else if (!s.upstream && !s.detached) badges.push({ text: 'rama sin subir', tone: '' });
    if (!badges.length || badges.every((b) => b.tone === '')) badges.unshift({ text: '✓ limpio', tone: '' });

    if (!x.state && !s.conflicts) {
      if (s.ahead && s.upstream && !s.gone) action = 'push';
      else if (s.behind && !nChanges) action = 'pull';
    }
    return { badges, urgency, action, notes, tone };
  }

  // Orden: urgencia, luego el commit más reciente
  function sort(items) {
    return items.slice().sort((a, b) => (b.sum.urgency - a.sum.urgency) || ((b.lastTime || 0) - (a.lastTime || 0)) || a.name.localeCompare(b.name));
  }

  const FILTERS = {
    all: () => true,
    attention: (it) => it.sum.urgency > 0,
    changes: (it) => it.status && it.status.changed.length > 0,
    ahead: (it) => it.status && it.status.ahead > 0,
    behind: (it) => it.status && it.status.behind > 0,
  };

  const api = { parseStatus, summarize, sort, ago, FILTERS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Dashboard = api;
})(this);
