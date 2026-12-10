'use strict';
/* global Graph, Diff */
const bridge = window.api;
const $ = (s, r = document) => r.querySelector(s);
const esc = Diff.esc;

const ROW_H = 28, LANE_W = 16, PAD = 10, MAX_LANES = 28, LOG_STEP = 2000;
const COLORS = ['#3fb6f2', '#f2a33f', '#b06cf2', '#5ed17a', '#f25c7a', '#f2e05c', '#5cf2d6', '#f27e3f', '#7a8cf2', '#c3f25c', '#f25cd0', '#9ad0f5'];

const S = {
  repo: null, repoName: '',
  headBranch: null, headHash: null,
  branches: [], remoteBranches: [], tags: [], stashes: [], remotes: [],
  refsByHash: new Map(),
  status: { staged: [], unstaged: [], conflicts: 0 },
  commits: [], indexByHash: new Map(), layout: null,
  logLimit: LOG_STEP, hasMore: false, loadingMore: false,
  selected: null, compare: null, search: '', matches: [], matchPos: -1,
  repoState: null, view: { kind: null }, diff: null,
  diffMode: localStorage.getItem('diffMode') || 'split',
  collapsed: JSON.parse(localStorage.getItem('collapsed') || '{}'),
  refFilter: '', draft: { summary: '', desc: '', amend: false },
  busy: 0,
  lastFetch: 0, fetching: null,
  learn: localStorage.getItem('learn') === '1',
  wipSel: new Set(), wipAnchor: null,
};

if (bridge.platform !== 'darwin') {
  document.body.classList.add('no-mac');
  // Los textos de ayuda vienen con símbolos de Mac: los traducimos a Ctrl/Shift
  document.querySelectorAll('[title]').forEach((el) => {
    el.title = el.title.replace(/⇧⌘/g, 'Ctrl+Shift+').replace(/⌘/g, 'Ctrl+').replace(/⇧/g, 'Shift+');
  });
}
const MOD = bridge.platform === 'darwin' ? '⌘' : 'Ctrl';

// ============================================================ utilidades
function shortSha(h) { return h ? h.slice(0, 7) : ''; }
function fmtDate(t) {
  return new Date(t * 1000).toLocaleString('es-MX', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function hashColor(str) {
  let h = 0;
  for (const ch of str || '') h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `hsl(${h % 360} 60% 65%)`;
}
function initials(name) {
  const p = (name || '?').trim().split(/\s+/);
  return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
}
function avatar(name, email) {
  return `<span class="avatar" style="background:${hashColor(email || name)}">${esc(initials(name))}</span>`;
}
function laneColor(hash) {
  const i = S.indexByHash.get(hash);
  if (i == null) return '#8b95a5';
  return COLORS[S.layout.rows[i].col % COLORS.length];
}
function fileLabel(p) {
  const i = p.lastIndexOf('/');
  return i === -1 ? `<span><b>${esc(p)}</b></span>` : `<span><span class="dir">${esc(p.slice(0, i + 1))}</span><b>${esc(p.slice(i + 1))}</b></span>`;
}
function cleanErr(s) {
  return (s || '').split('\n').filter((l) => l.trim() && !/^(remote: )?(Counting|Compressing|Receiving|Resolving|Writing|Enumerating|Total)/.test(l)).join('\n').trim() || 'Error desconocido';
}

// ============================================================ toasts / modal / menú
function toast(msg, type = 'info', ms) {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  el.onclick = () => el.remove();
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), ms || (type === 'error' ? 10000 : 4000));
}

function modal({ title, message = '', fields = [], ok = 'Aceptar', cancel = 'Cancelar', danger = false }) {
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'modal-back';
    const fieldsHtml = fields.map((f, i) => {
      if (f.type === 'checkbox') return `<div class="fld chk"><input type="checkbox" id="mf${i}" ${f.value ? 'checked' : ''}><label for="mf${i}">${esc(f.label)}</label></div>`;
      if (f.type === 'textarea') return `<div class="fld"><label>${esc(f.label)}</label><textarea id="mf${i}" rows="3" placeholder="${esc(f.placeholder || '')}">${esc(f.value || '')}</textarea></div>`;
      if (f.type === 'select') return `<div class="fld"><label>${esc(f.label)}</label><select id="mf${i}">${f.options.map((o) => `<option ${o === f.value ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></div>`;
      return `<div class="fld"><label>${esc(f.label)}</label><input id="mf${i}" type="text" spellcheck="false" value="${esc(f.value || '')}" placeholder="${esc(f.placeholder || '')}"></div>`;
    }).join('');
    back.innerHTML = `<div class="modal"><h3>${esc(title)}</h3>${message ? `<p>${esc(message)}</p>` : ''}${fieldsHtml}
      <div class="btns">${cancel ? `<button class="btn" data-r="0">${esc(cancel)}</button>` : ''}<button class="primary ${danger ? 'danger' : ''}" data-r="1">${esc(ok)}</button></div></div>`;
    const close = (val) => { back.remove(); document.removeEventListener('keydown', onKey, true); resolve(val); };
    const collect = () => {
      const out = {};
      fields.forEach((f, i) => { const el = back.querySelector('#mf' + i); out[f.name] = f.type === 'checkbox' ? el.checked : el.value; });
      return out;
    };
    const submit = () => {
      const v = collect();
      const missing = fields.find((f) => f.required && !String(v[f.name]).trim());
      if (missing) { back.querySelector('#mf' + fields.indexOf(missing)).focus(); return; }
      close(v);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(null); }
      if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') { e.preventDefault(); e.stopPropagation(); submit(); }
    };
    back.addEventListener('click', (e) => {
      if (e.target === back) close(null);
      const r = e.target.dataset && e.target.dataset.r;
      if (r === '0') close(null);
      if (r === '1') submit();
    });
    document.addEventListener('keydown', onKey, true);
    $('#modal-root').appendChild(back);
    const first = back.querySelector('input[type=text], textarea, select');
    (first || back.querySelector('.primary')).focus();
    if (first && first.select) first.select();
  });
}
const confirmBox = (title, message, ok = 'Continuar', danger = false) => modal({ title, message, ok, danger }).then((v) => v !== null);

function showMenu(e, items) {
  e.preventDefault();
  const m = $('#ctx-menu');
  m.innerHTML = '';
  items.filter(Boolean).forEach((it) => {
    const d = document.createElement('div');
    if (it === '-') d.className = 'sep';
    else if (it.header) { d.className = 'mh'; d.textContent = it.header; }
    else {
      d.className = 'mi' + (it.danger ? ' danger' : '') + (it.disabled ? ' disabled' : '');
      d.textContent = it.label;
      if (S.learn && it.cmd) {
        const c = document.createElement('span');
        c.className = 'mi-cmd';
        c.textContent = it.cmd;
        d.appendChild(c);
      }
      d.onclick = () => { hideMenu(); it.action(); };
    }
    m.appendChild(d);
  });
  m.hidden = false;
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(e.clientX, innerWidth - r.width - 8) + 'px';
  m.style.top = Math.min(e.clientY, innerHeight - r.height - 8) + 'px';
}
function hideMenu() { $('#ctx-menu').hidden = true; }
document.addEventListener('mousedown', (e) => { if (!e.target.closest('#ctx-menu')) hideMenu(); });
window.addEventListener('blur', hideMenu);

function setBusy(label) {
  S.busy += label ? 1 : -1;
  if (S.busy < 0) S.busy = 0;
  $('#busy').hidden = S.busy === 0;
  if (label) $('#busy-label').textContent = label;
}

// Ejecuta una operación git que modifica el repo y luego refresca
async function op(label, args, { refresh = true, ok, quiet = false } = {}) {
  setBusy(label);
  let r;
  try {
    if (S.fetching) await S.fetching; // no chocar con una sincronización en segundo plano
    r = await bridge.git(args);
  } finally { setBusy(null); }
  learnLog(args, r.ok);
  if (!r.ok && !quiet) toast(cleanErr(r.stderr || r.stdout), 'error');
  else if (r.ok && ok) toast(ok, 'ok');
  if (refresh) await loadAll();
  return r;
}

// ============================================================ abrir repo
async function openResult(res) {
  if (!res || res.canceled) return;
  if (!res.ok) { toast(res.error || 'No se pudo abrir', 'error'); return; }
  S.repo = res.path; S.repoName = res.name;
  S.selected = null; S.compare = null; S.view = { kind: null }; S.logLimit = LOG_STEP;
  S.draft = { summary: '', desc: '', amend: false };
  closeDiff();
  hideDashboard();
  $('#repo-name').textContent = res.name;
  $('#repo-name').title = res.path;
  localStorage.setItem('lastRepo', res.path);
  $('#graph-scroll').scrollTop = 0;
  await loadAll();
  checkRemoteCredentials();
  backgroundFetch({ force: true });
}

// Sincroniza en silencio con el servidor (fetch --prune) para que aparezcan las ramas nuevas
// y desaparezcan las borradas en GitHub. Se llama al abrir el repo, al volver a la ventana
// (como máximo una vez por minuto) y cada 5 minutos mientras la app está abierta.
const FETCH_MIN_INTERVAL = 60 * 1000;
const FETCH_PERIOD = 5 * 60 * 1000;
async function backgroundFetch({ force = false } = {}) {
  if (!S.repo || !S.remotes.length || S.fetching || S.busy) return;
  if (!force && Date.now() - S.lastFetch < FETCH_MIN_INTERVAL) return;
  const repo = S.repo;
  S.lastFetch = Date.now();
  S.fetching = bridge.git(['fetch', '--all', '--prune', '--quiet']);
  let r;
  try { r = await S.fetching; } finally { S.fetching = null; }
  learnLog(['fetch', '--all', '--prune', '--quiet'], r.ok, true);
  if (r.ok && S.repo === repo) loadAll();
}
setInterval(() => backgroundFetch(), FETCH_PERIOD);

// ============================================================ tablero de repos
const DB = { items: [], filter: localStorage.getItem('dbFilter') || 'all', query: '', config: null, lastFetch: 0, fetching: false, loading: false };
const DB_FETCH_EVERY = 10 * 60 * 1000;

function dashVisible() { return !$('#dashboard').hidden; }
function hideDashboard() { $('#dashboard').hidden = true; }
async function showDashboard() {
  $('#dashboard').hidden = false;
  $('#db-close').hidden = !S.repo;
  await loadDashboard();
  autoFetchDashboard();
}
const showWelcome = showDashboard;

async function readRepoState(repoPath, group) {
  const name = repoPath.split(/[\\/]/).pop();
  const it = { path: repoPath, name, group };
  try {
    const g = (args) => bridge.dashGit(repoPath, args);
    const [st, stash, last, rem] = await Promise.all([
      g(['status', '--porcelain=v2', '--branch', '-z']),
      g(['stash', 'list', '--format=%ct']),
      g(['log', '-1', '--format=%ct%x1f%s']),
      g(['remote']),
    ]);
    if (!st.ok) throw new Error(st.stderr);
    it.status = Dashboard.parseStatus(st.stdout);
    it.stashes = stash.stdout.split('\n').filter(Boolean).map(Number);
    const [t, subj] = last.ok ? last.stdout.trim().split('\x1f') : [];
    it.lastTime = t ? +t * 1000 : 0;
    it.lastSubject = subj || '';
    it.hasRemote = !!rem.stdout.trim();
    const info = await bridge.dashInfo(repoPath, it.status.changed);
    it.state = info && info.state;
    it.newestChange = info && info.newestChange;
  } catch (err) {
    it.error = String(err.message || err);
  }
  it.sum = Dashboard.summarize(it);
  return it;
}

async function loadDashboard() {
  if (DB.loading) return;
  DB.loading = true;
  try {
    DB.config = await bridge.dashConfig();
    if (!DB.config.folders.length) { renderDashboard(); return; }
    const { repos } = await bridge.dashScan();
    if (!DB.items.length) { $('#db-body').innerHTML = '<div class="db-empty">Buscando repositorios…</div>'; }
    const out = [];
    // De 6 en 6 para no lanzar decenas de procesos de git a la vez
    for (let i = 0; i < repos.length; i += 6) out.push(...await Promise.all(repos.slice(i, i + 6).map((r) => readRepoState(r.path, r.group))));
    DB.items = out;
    renderDashboard();
  } finally { DB.loading = false; }
}

function dbRow(it) {
  const s = it.sum, st = it.status;
  const branch = st ? (st.detached ? 'HEAD' : st.branch || '—') : '';
  const badges = s.badges.map((b) => `<span class="db-chip ${b.tone}">${esc(b.text)}</span>`).join('');
  const act = { open: ['Abrir', it.path === S.repo ? 'primary' : 'btn'], push: ['Push', 'btn'], pull: ['Pull', 'btn'] }[s.action];
  return `<div class="db-row" data-path="${esc(it.path)}" title="${esc(it.path)}">
    <span class="db-dot ${s.tone}"></span>
    <span class="db-name">${esc(it.name)}${it.path === S.repo ? ' <span class="db-cur">abierto</span>' : ''}</span>
    <span class="db-branch">${branch ? `<span class="pill" style="background:${branch === 'main' || branch === 'master' ? '#3fb6f2' : '#f2a33f'}">${esc(branch)}</span>` : ''}</span>
    <span class="db-badges">${badges}</span>
    <span class="db-last">${it.lastTime ? esc(Dashboard.ago(it.lastTime)) + ' · ' + esc(it.lastSubject) : (it.error ? '' : 'sin commits')}</span>
    <span class="db-acts">${s.action !== 'open' ? `<button class="btn" data-db="open">Abrir</button>` : ''}<button class="${act[1]}" data-db="${s.action}">${act[0]}</button></span>
  </div>`;
}

function renderDashboard() {
  const cfg = DB.config || { folders: [] };
  $('#db-sub').textContent = cfg.folders.length
    ? `${cfg.folders.map((f) => f.replace(cfg.home, '~')).join(', ')} · ${DB.items.length} repo${DB.items.length === 1 ? '' : 's'}${DB.lastFetch ? ' · fetch ' + Dashboard.ago(DB.lastFetch) : ''}`
    : '';
  $('#db-fetch').disabled = !DB.items.length || DB.fetching;
  if (!cfg.folders.length) {
    $('#db-filters').innerHTML = '';
    $('#db-body').innerHTML = `<div class="db-setup">
      <img src="icon.png" alt="">
      <h2>Elige la carpeta donde guardas tus proyectos</h2>
      <p>GitPusky buscará los repositorios que hay dentro y te mostrará cuáles necesitan atención: cambios sin commit, commits por subir o por bajar, merges a medias…</p>
      <div class="db-setup-btns">${cfg.suggestion ? `<button class="primary" data-db="use-suggestion">Usar ${esc(cfg.suggestion.replace(cfg.home, '~'))}</button>` : ''}<button class="${cfg.suggestion ? 'btn' : 'primary'}" data-db="pick">Elegir carpeta…</button></div>
    </div>`;
    return;
  }
  const counts = Object.fromEntries(Object.entries(Dashboard.FILTERS).map(([k, f]) => [k, DB.items.filter(f).length]));
  const labels = { all: 'Todos', attention: 'Necesitan atención', changes: 'Con cambios', ahead: 'Por subir', behind: 'Por bajar' };
  $('#db-filters').innerHTML = Object.keys(labels).map((k) => `<button class="db-filter ${DB.filter === k ? 'on' : ''}" data-f="${k}">${labels[k]} <span>${counts[k]}</span></button>`).join('') +
    `<span class="grow"></span><input id="db-q" type="search" placeholder="Buscar repo…" spellcheck="false" value="${esc(DB.query)}">` +
    cfg.folders.map((f) => `<span class="db-folder" title="${esc(f)}">${esc(f.replace(cfg.home, '~'))}<button data-rmfolder="${esc(f)}" title="Quitar carpeta del tablero">✕</button></span>`).join('');
  const q = DB.query.toLowerCase();
  const visible = Dashboard.sort(DB.items.filter(Dashboard.FILTERS[DB.filter]).filter((it) => !q || it.name.toLowerCase().includes(q)));
  const att = visible.filter((it) => it.group === 'folder' && it.sum.urgency > 0);
  const ok = visible.filter((it) => it.group === 'folder' && it.sum.urgency === 0);
  const rec = visible.filter((it) => it.group === 'recent');
  const notes = DB.items.flatMap((it) => it.sum.notes.map((n) => `<b>${esc(it.name)}</b> ${esc(n)}`));
  $('#db-body').innerHTML =
    (notes.length ? `<div class="db-pusky"><img src="icon.png" alt=""><div><b>Pusky:</b> ${notes.slice(0, 3).join('<br>')}${notes.length > 3 ? `<br><span class="mute">y ${notes.length - 3} aviso${notes.length - 3 === 1 ? '' : 's'} más</span>` : ''}</div></div>` : '') +
    (att.length ? `<div class="db-grp">Necesitan atención</div>${att.map(dbRow).join('')}` : '') +
    (ok.length ? `<div class="db-grp">Al día</div>${ok.map(dbRow).join('')}` : '') +
    (rec.length ? `<div class="db-grp">Otros recientes</div>${rec.map(dbRow).join('')}` : '') +
    (!visible.length ? `<div class="db-empty">${DB.items.length ? 'Ningún repo coincide con el filtro.' : 'No encontré repositorios en esa carpeta (se buscan hasta dos niveles adentro).'}</div>` : '');
}

async function dashAction(it, action) {
  if (action === 'open') { openResult(await bridge.openRepo(it.path)); return; }
  const st = it.status;
  const verb = action === 'push' ? 'Push' : 'Pull';
  const n = action === 'push' ? st.ahead : st.behind;
  const range = action === 'push' ? `${st.upstream}..HEAD` : `HEAD..${st.upstream}`;
  const log = await bridge.dashGit(it.path, ['log', '--format=%h  %s', '--max-count=12', range]);
  const ok = await modal({
    title: `${verb} de «${it.name}»`,
    message: `${action === 'push' ? `Se subirán ${n} commit${n === 1 ? '' : 's'} de «${st.branch}» a ${st.upstream}:` : `Se bajarán ${n} commit${n === 1 ? '' : 's'} de ${st.upstream} a «${st.branch}» (solo si tu rama puede avanzar sin merge):`}\n\n${log.stdout.trim() || '(sin detalle)'}${n > 12 ? `\n… y ${n - 12} más` : ''}`,
    ok: verb,
  });
  if (!ok) return;
  setBusy(`${verb} de ${it.name}…`);
  let r;
  try { r = await bridge.dashSync(it.path, action); } finally { setBusy(null); }
  learnLog(action === 'push' ? ['push'] : ['pull', '--ff-only'], r.ok);
  if (r.ok) toast(`${verb} de «${it.name}» completado.`, 'ok');
  else if (action === 'pull' && /Not possible to fast-forward|diverg|fast-forward/i.test(r.stderr)) toast(`«${it.name}» tiene commits propios y no puede solo avanzar. Ábrelo para hacer pull con merge y ver la vista previa.`, 'error', 9000);
  else toast(cleanErr(r.stderr), 'error');
  const fresh = await readRepoState(it.path, it.group);
  DB.items = DB.items.map((x) => (x.path === it.path ? fresh : x));
  renderDashboard();
}

async function fetchAllRepos({ silent = false } = {}) {
  if (DB.fetching) return;
  const targets = DB.items.filter((it) => it.hasRemote && !it.error);
  if (!targets.length) return;
  DB.fetching = true;
  DB.lastFetch = Date.now();
  if (!silent) setBusy(`Fetch de ${targets.length} repos…`);
  let fails = 0;
  try {
    for (let i = 0; i < targets.length; i += 4) {
      const res = await Promise.all(targets.slice(i, i + 4).map((it) => bridge.dashSync(it.path, 'fetch')));
      fails += res.filter((r) => !r.ok).length;
      if (!silent) setBusy(null), setBusy(`Fetch ${Math.min(i + 4, targets.length)} de ${targets.length}…`);
    }
  } finally { if (!silent) setBusy(null); DB.fetching = false; }
  learnLog(['fetch', '--all', '--prune'], fails === 0, silent);
  if (!silent) toast(fails ? `Fetch terminado. ${fails} repo${fails === 1 ? '' : 's'} no se pudieron actualizar (revisa su conexión o credenciales).` : 'Todos los repos están al día con su servidor.', fails ? 'error' : 'ok');
  await loadDashboard();
}
function autoFetchDashboard() {
  if (dashVisible() && Date.now() - DB.lastFetch > DB_FETCH_EVERY) fetchAllRepos({ silent: true });
}
setInterval(autoFetchDashboard, 60 * 1000);

$('#dashboard').addEventListener('click', async (e) => {
  const f = e.target.closest('[data-f]');
  if (f) { DB.filter = f.dataset.f; localStorage.setItem('dbFilter', DB.filter); renderDashboard(); return; }
  const rm = e.target.dataset && e.target.dataset.rmfolder;
  if (rm) { await bridge.dashRemoveFolder(rm); DB.items = []; await loadDashboard(); return; }
  const a = e.target.dataset && e.target.dataset.db;
  if (a === 'use-suggestion') { await bridge.dashAddFolder(DB.config.suggestion); await loadDashboard(); autoFetchDashboard(); return; }
  if (a === 'pick') { const r = await bridge.dashAddFolder(); if (r.ok) { await loadDashboard(); autoFetchDashboard(); } return; }
  const row = e.target.closest('.db-row');
  if (!row) return;
  const it = DB.items.find((x) => x.path === row.dataset.path);
  if (!it) return;
  if (a) dashAction(it, a);
  else if (e.detail === 2) dashAction(it, 'open');
});
$('#dashboard').addEventListener('input', (e) => { if (e.target.id === 'db-q') { DB.query = e.target.value; const pos = e.target.selectionStart; renderDashboard(); const q = $('#db-q'); q.focus(); q.setSelectionRange(pos, pos); } });
$('#db-open').onclick = async () => openResult(await bridge.openDialog());
$('#db-clone').onclick = cloneRepo;
$('#db-init').onclick = async () => openResult(await bridge.initRepo());
$('#db-folder').onclick = async () => { const r = await bridge.dashAddFolder(); if (r.ok) { await loadDashboard(); autoFetchDashboard(); } };
$('#db-fetch').onclick = () => fetchAllRepos();
$('#db-close').onclick = () => { if (S.repo) hideDashboard(); };
$('#btn-dash').onclick = () => (dashVisible() && S.repo ? hideDashboard() : showDashboard());
$('#btn-repo').onclick = async (e) => {
  const list = await bridge.recent();
  showMenu(e, [
    { label: 'Abrir repositorio…', action: async () => openResult(await bridge.openDialog()) },
    { label: 'Clonar…', action: cloneRepo },
    { label: 'Nuevo repositorio…', action: async () => openResult(await bridge.initRepo()) },
    S.repo && { label: 'Mostrar en Finder', action: () => bridge.reveal() },
    S.repo && { label: 'Editar .gitignore…', action: () => openGitignoreEditor() },
    list.length > 0 && '-',
    list.length > 0 && { header: 'Recientes' },
    ...list.filter((p) => p !== S.repo).slice(0, 8).map((p) => ({ label: p.split('/').pop() + '  —  ' + p, action: async () => openResult(await bridge.openRepo(p)) })),
  ]);
};
$('#btn-branch-pill').onclick = (e) => {
  if (!S.repo) return;
  showMenu(e, [
    { header: 'Cambiar a rama' },
    ...S.branches.slice(0, 30).map((b) => ({ label: (b.current ? '✓ ' : '   ') + b.name, action: () => checkoutBranch(b.name) })),
    '-',
    { label: 'Nueva rama…', action: () => createBranch(S.headHash) },
    { label: 'Limpiar ramas fusionadas…', action: cleanupBranches },
  ]);
};

async function cloneRepo() {
  const v = await modal({ title: 'Clonar repositorio', fields: [{ name: 'url', label: 'URL (https o ssh)', placeholder: 'git@github.com:usuario/repo.git', required: true }], ok: 'Elegir carpeta y clonar' });
  if (!v) return;
  setBusy('Clonando…');
  const res = await bridge.clone(v.url.trim());
  setBusy(null);
  openResult(res);
}

// ============================================================ carga de datos
function parseRefs(out) {
  S.branches = []; S.remoteBranches = []; S.tags = [];
  S.refsByHash = new Map();
  const add = (hash, ref) => { if (!S.refsByHash.has(hash)) S.refsByHash.set(hash, []); S.refsByHash.get(hash).push(ref); };
  for (const line of out.split('\n')) {
    if (!line) continue;
    const [ref, obj, peeled, upstream, track, headMark] = line.split('\x1f');
    const hash = peeled || obj;
    if (ref.startsWith('refs/heads/')) {
      const name = ref.slice(11);
      const b = { name, hash, upstream, track, current: headMark === '*' };
      S.branches.push(b);
      add(hash, { type: 'head', name, current: b.current });
    } else if (ref.startsWith('refs/remotes/')) {
      const name = ref.slice(13);
      if (name.endsWith('/HEAD')) continue;
      S.remoteBranches.push({ name, hash, remote: name.split('/')[0] });
      add(hash, { type: 'remote', name });
    } else if (ref.startsWith('refs/tags/')) {
      const name = ref.slice(10);
      S.tags.push({ name, hash });
      add(hash, { type: 'tag', name });
    }
  }
  S.tags.sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true }));
}

function parseStatus(out) {
  const parts = out.split('\0');
  const staged = [], unstaged = [];
  let conflicts = 0;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p || p.length < 4) continue;
    const x = p[0], y = p[1], path = p.slice(3);
    let orig = null;
    if (x === 'R' || x === 'C') orig = parts[++i];
    if (x === '?') { unstaged.push({ path, code: '?', untracked: true }); continue; }
    if (x === '!') continue;
    if (x === 'U' || y === 'U' || (x === 'A' && y === 'A') || (x === 'D' && y === 'D')) {
      unstaged.push({ path, code: 'U', conflict: true }); conflicts++; continue;
    }
    if (x !== ' ') staged.push({ path, orig, code: x });
    if (y !== ' ') unstaged.push({ path, code: y });
  }
  return { staged, unstaged, conflicts };
}

function parseLog(out) {
  return out.split('\x1e').map((s) => s.replace(/^\n/, '')).filter(Boolean).map((rec) => {
    const [hash, parents, author, email, at, subject] = rec.split('\x1f');
    return { hash, parents: parents ? parents.split(' ') : [], author, email, time: +at, subject: subject || '' };
  });
}

function parseNameStatus(out) {
  const t = out.split('\0');
  const files = [];
  for (let i = 0; i < t.length; i++) {
    const st = t[i];
    if (!st) continue;
    const code = st[0];
    if (code === 'R' || code === 'C') { files.push({ code, orig: t[i + 1], path: t[i + 2] }); i += 2; }
    else { files.push({ code, path: t[i + 1] }); i += 1; }
  }
  return files;
}

let loading = null;
async function loadAll() {
  if (!S.repo) return;
  if (loading) { loading.again = true; return loading.promise; }
  loading = { again: false };
  loading.promise = (async () => {
    do {
      loading.again = false;
      await loadOnce();
    } while (loading.again);
  })();
  try { await loading.promise; } finally { loading = null; }
}

async function loadOnce() {
  const g = (args) => bridge.git(args);
  const [headR, shaR, refsR, stashR, statusR, remotesR, state, gi] = await Promise.all([
    g(['symbolic-ref', '--short', '-q', 'HEAD']),
    g(['rev-parse', '--verify', '-q', 'HEAD']),
    g(['for-each-ref', '--format=%(refname)%1f%(objectname)%1f%(*objectname)%1f%(upstream:short)%1f%(upstream:track)%1f%(HEAD)', 'refs/heads', 'refs/remotes', 'refs/tags']),
    g(['stash', 'list', '--format=%gd%x1f%H%x1f%s']),
    g(['status', '--porcelain=v1', '-z', '-uall']),
    g(['remote']),
    bridge.repoState(),
    bridge.gitignoreRead(),
  ]);
  S.headHash = shaR.ok ? shaR.stdout.trim() : null;
  S.headBranch = headR.ok && headR.stdout.trim() ? headR.stdout.trim() : null;
  parseRefs(refsR.stdout);
  S.stashes = stashR.stdout.split('\n').filter(Boolean).map((l) => { const [ref, hash, subject] = l.split('\x1f'); return { ref, hash, subject }; });
  S.status = parseStatus(statusR.stdout);
  S.remotes = remotesR.stdout.split('\n').filter(Boolean);
  S.repoState = state;
  S.hasGitignore = !!(gi && gi.exists);

  let commits = [];
  if (S.headHash || S.branches.length || S.remoteBranches.length) {
    const logR = await g(['log', '--branches', '--remotes', '--tags', ...(S.headHash ? ['HEAD'] : []), '--date-order',
      `--max-count=${S.logLimit + 1}`, '--format=%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%s%x1e']);
    commits = parseLog(logR.stdout);
    S.hasMore = commits.length > S.logLimit;
    if (S.hasMore) commits.length = S.logLimit;
  }
  const nChanges = S.status.staged.length + S.status.unstaged.length;
  if (nChanges) commits.unshift({ hash: 'WIP', wip: true, parents: S.headHash ? [S.headHash] : [], subject: '', author: '', email: '', time: Date.now() / 1000 });
  S.commits = commits;
  S.indexByHash = new Map(commits.map((c, i) => [c.hash, i]));
  S.layout = Graph.computeLayout(commits);
  S.loadingMore = false;
  renderAll();
}

// ============================================================ render general
function renderAll() {
  $('#current-branch').textContent = S.headBranch || (S.headHash ? `HEAD (${shortSha(S.headHash)})` : '—');
  renderBanner();
  renderSidebar();
  renderGraph();
  updateSearch(false);
  // detalle
  const v = S.view;
  if (v.kind === 'wip') {
    if (S.indexByHash.has('WIP')) showWip(); else select(S.headHash);
  } else if (v.kind === 'commit' && S.indexByHash.has(v.hash)) {
    // nada que recargar: el commit es inmutable
  } else if (v.kind === 'compare' || v.kind === 'stash') {
    // se mantiene
  } else {
    select(S.indexByHash.has('WIP') ? 'WIP' : S.headHash);
  }
}

function renderBanner() {
  const b = $('#banner');
  const st = S.repoState;
  if (!st) { b.hidden = true; return; }
  const names = { merge: 'Merge', rebase: 'Rebase', 'cherry-pick': 'Cherry-pick', revert: 'Revert' };
  const c = S.status.conflicts;
  const files = S.status.unstaged.filter((f) => f.conflict).map((f) => f.path);
  const hint = c ? `${c} archivo${c === 1 ? '' : 's'} con conflicto: ${files.slice(0, 3).join(', ')}${files.length > 3 ? '…' : ''}.` : `Sin conflictos pendientes: ${st === 'merge' ? 'haz commit para terminar.' : 'pulsa Continuar.'}`;
  b.innerHTML = `<span>⚠️ <b>${names[st]} en progreso.</b> ${esc(hint)}</span><span class="grow"></span>
    ${c ? '<button data-b="resolve">Resolver</button>' : ''}${st !== 'merge' ? `<button data-b="continue" ${c ? 'disabled' : ''}>Continuar</button>` : ''}<button data-b="abort">Abortar ${esc(names[st].toLowerCase())}</button>`;
  b.hidden = false;
}
$('#banner').addEventListener('click', async (e) => {
  const a = e.target.dataset.b;
  if (!a) return;
  const st = S.repoState;
  if (a === 'abort' && await confirmBox(`Abortar ${st}`, 'Se descartará la operación en curso y volverás al estado anterior.', 'Abortar', true)) op('Abortando…', [st, '--abort']);
  if (a === 'continue') op('Continuando…', [st, '--continue']).then(() => { if (S.status.conflicts) openFirstConflict(); });
  if (a === 'resolve') openFirstConflict();
});

// ============================================================ sidebar
function trackBadge(track) {
  if (!track) return '';
  if (track.includes('gone')) return '<span class="track"><span class="gone">✕ remoto</span></span>';
  const a = /ahead (\d+)/.exec(track), b = /behind (\d+)/.exec(track);
  return `<span class="track">${a ? `<span class="up">↑${a[1]}</span>` : ''}${b ? `<span class="down">↓${b[1]}</span>` : ''}</span>`;
}

function sbSection(key, title, count, inner) {
  const col = S.collapsed[key] ? ' collapsed' : '';
  const clean = key === 'local' ? '<button class="sb-clean" data-clean="1" title="Limpiar ramas ya fusionadas o borradas en el remoto">Limpiar</button>' : '';
  return `<div class="sb-section${col}" data-key="${key}"><div class="sb-section-head"><span class="chev">▾</span>${title}${clean}<span class="count">${count}</span></div><div class="sb-items">${inner}</div></div>`;
}
function sbItem({ kind, name, hash, icon, extra = '', cls = '', label }) {
  const active = hash && hash === S.selected ? ' active' : '';
  return `<div class="sb-item ${cls}${active}" data-kind="${kind}" data-name="${esc(name)}" data-hash="${esc(hash || '')}" title="${esc(name)}"><span class="ico">${icon}</span><span class="name">${esc(label || name)}</span>${extra}</div>`;
}

function renderSidebar() {
  const f = S.refFilter.toLowerCase();
  const m = (n) => !f || n.toLowerCase().includes(f);
  const empty = (t) => `<div class="sb-empty">${t}</div>`;

  const locals = S.branches.filter((b) => m(b.name));
  let html = sbSection('local', 'Local', locals.length,
    locals.map((b) => sbItem({ kind: 'branch', name: b.name, hash: b.hash, icon: b.current ? '●' : '⎇', extra: trackBadge(b.track), cls: b.current ? 'current' : '' })).join('') || empty('Sin ramas'));

  const remotes = S.remoteBranches.filter((b) => m(b.name));
  let rhtml = '';
  for (const r of S.remotes) {
    const items = remotes.filter((b) => b.remote === r);
    rhtml += `<div class="sb-sub">☁ ${esc(r)}</div>` + (items.map((b) => sbItem({ kind: 'remote', name: b.name, hash: b.hash, icon: '⎇', label: b.name.slice(r.length + 1) })).join('') || empty('Sin ramas (haz fetch)'));
  }
  html += sbSection('remote', 'Remotos', remotes.length, rhtml || empty('Sin remotos'));

  const tags = S.tags.filter((t) => m(t.name));
  html += sbSection('tags', 'Tags', tags.length, tags.map((t) => sbItem({ kind: 'tag', name: t.name, hash: t.hash, icon: '🏷' })).join('') || empty('Sin tags'));

  const stashes = S.stashes.filter((s) => m(s.subject));
  html += sbSection('stash', 'Stashes', stashes.length, stashes.map((s) => sbItem({ kind: 'stash', name: s.ref, hash: s.hash, icon: '⇣', label: s.subject })).join('') || empty('Sin stashes'));
  $('#refs').innerHTML = html;
}

$('#ref-filter').addEventListener('input', (e) => { S.refFilter = e.target.value; renderSidebar(); });
$('#refs').addEventListener('click', (e) => {
  if (e.target.dataset.clean) { cleanupBranches(); return; }
  const head = e.target.closest('.sb-section-head');
  if (head) {
    const key = head.parentElement.dataset.key;
    S.collapsed[key] = !S.collapsed[key];
    localStorage.setItem('collapsed', JSON.stringify(S.collapsed));
    head.parentElement.classList.toggle('collapsed');
    return;
  }
  const it = e.target.closest('.sb-item');
  if (!it) return;
  if (it.dataset.kind === 'stash') { showStash(it.dataset.name, it.dataset.hash); return; }
  select(it.dataset.hash, true);
});
$('#refs').addEventListener('dblclick', (e) => {
  const it = e.target.closest('.sb-item');
  if (!it) return;
  const { kind, name } = it.dataset;
  if (kind === 'branch') checkoutBranch(name);
  else if (kind === 'remote') checkoutRemote(name);
  else if (kind === 'tag') checkoutCommit(name);
});
$('#refs').addEventListener('contextmenu', (e) => {
  const it = e.target.closest('.sb-item');
  if (!it) return;
  const { kind, name, hash } = it.dataset;
  const cur = S.headBranch;
  if (kind === 'branch') {
    const b = S.branches.find((x) => x.name === name);
    showMenu(e, [
      { header: name },
      { label: 'Checkout', cmd: `git checkout ${name}`, action: () => checkoutBranch(name), disabled: b.current },
      cur && !b.current && { label: `Merge «${name}» en «${cur}»`, cmd: `git merge ${name}`, action: () => mergeRef(name) },
      cur && !b.current && { label: `Rebase «${cur}» sobre «${name}»`, cmd: `git rebase ${name}`, action: () => rebaseOnto(name) },
      '-',
      { label: 'Push', cmd: b.upstream ? 'git push' : `git push -u origin ${name}`, action: () => pushBranch(name) },
      b.upstream && { label: `Pull (fast-forward) desde ${b.upstream}`, action: () => b.current ? pull() : op('Actualizando…', ['fetch', b.upstream.split('/')[0], `${b.upstream.split('/').slice(1).join('/')}:${name}`]) },
      '-',
      { label: 'Nueva rama desde aquí…', cmd: `git checkout -b <nombre> ${name}`, action: () => createBranch(name) },
      { label: 'Crear tag aquí…', action: () => createTag(hash) },
      { label: 'Renombrar…', cmd: `git branch -m ${name} <nuevo>`, action: () => renameBranch(name) },
      { label: 'Comparar con HEAD', action: () => startCompare(name, 'HEAD'), disabled: b.current },
      { label: 'Copiar nombre', action: () => bridge.copy(name) },
      '-',
      { label: 'Eliminar rama…', cmd: `git branch -d ${name}`, danger: true, action: () => deleteBranch(name), disabled: b.current },
    ]);
  } else if (kind === 'remote') {
    showMenu(e, [
      { header: name },
      { label: 'Checkout (crear rama local)', cmd: `git checkout --track ${name}`, action: () => checkoutRemote(name) },
      cur && { label: `Merge en «${cur}»`, cmd: `git merge ${name}`, action: () => mergeRef(name) },
      cur && { label: `Rebase «${cur}» sobre esta`, cmd: `git rebase ${name}`, action: () => rebaseOnto(name) },
      { label: 'Comparar con HEAD', action: () => startCompare(name, 'HEAD') },
      { label: 'Copiar nombre', action: () => bridge.copy(name) },
      '-',
      { label: 'Eliminar rama remota…', cmd: `git push ${name.split('/')[0]} --delete ${name.split('/').slice(1).join('/')}`, danger: true, action: () => deleteRemoteBranch(name) },
    ]);
  } else if (kind === 'tag') {
    showMenu(e, [
      { header: name },
      { label: 'Checkout (HEAD desacoplado)', cmd: `git checkout --detach ${name}`, action: () => checkoutCommit(name) },
      { label: 'Nueva rama desde este tag…', action: () => createBranch(name) },
      { label: 'Push tag', cmd: `git push origin refs/tags/${name}`, action: () => pushTag(name), disabled: !S.remotes.length },
      { label: 'Comparar con HEAD', action: () => startCompare(name, 'HEAD') },
      { label: 'Copiar nombre', action: () => bridge.copy(name) },
      '-',
      { label: 'Eliminar tag local', cmd: `git tag -d ${name}`, danger: true, action: async () => { if (await confirmBox('Eliminar tag', `¿Eliminar el tag «${name}»?`, 'Eliminar', true)) op('Eliminando…', ['tag', '-d', name]); } },
    ]);
  } else if (kind === 'stash') {
    showMenu(e, [
      { header: name },
      { label: 'Aplicar', cmd: `git stash apply ${name}`, action: () => op('Aplicando stash…', ['stash', 'apply', name]) },
      { label: 'Pop (aplicar y eliminar)', cmd: `git stash pop ${name}`, action: () => op('Aplicando stash…', ['stash', 'pop', name]) },
      '-',
      { label: 'Eliminar stash…', cmd: `git stash drop ${name}`, danger: true, action: async () => { if (await confirmBox('Eliminar stash', `¿Eliminar ${name}? No se puede deshacer.`, 'Eliminar', true)) op('Eliminando…', ['stash', 'drop', name]); } },
    ]);
  }
});

// ============================================================ grafo
let rafPending = false;
function renderGraph() {
  const n = S.commits.length;
  $('#empty-graph').hidden = n > 0;
  const lanes = Math.min(S.layout ? S.layout.maxLanes : 1, MAX_LANES);
  const gw = PAD * 2 + lanes * LANE_W;
  document.documentElement.style.setProperty('--graph-w', gw + 'px');
  S.graphW = gw;
  $('#graph-spacer').style.height = (n * ROW_H + (S.hasMore ? 40 : 0)) + 'px';
  drawVisible();
}

function scheduleDraw() {
  if (rafPending) return;
  rafPending = true;
  requestAnimationFrame(() => { rafPending = false; drawVisible(); });
}

function refPills(hash) {
  const refs = S.refsByHash.get(hash) || [];
  const color = laneColor(hash);
  const out = [];
  if (hash === S.headHash && !S.headBranch) out.push('<span class="pill detached">HEAD</span>');
  const sorted = refs.slice().sort((a, b) => (b.current ? 1 : 0) - (a.current ? 1 : 0) || ['head', 'remote', 'tag'].indexOf(a.type) - ['head', 'remote', 'tag'].indexOf(b.type));
  sorted.slice(0, 3).forEach((r) => {
    if (r.type === 'tag') out.push(`<span class="pill tag" title="tag ${esc(r.name)}">🏷 ${esc(r.name)}</span>`);
    else if (r.type === 'remote') out.push(`<span class="pill remote" style="background:${color}" title="${esc(r.name)}">☁ ${esc(r.name)}</span>`);
    else out.push(`<span class="pill ${r.current ? 'current' : ''}" style="background:${color}" title="rama ${esc(r.name)}">${r.current ? '✓ ' : ''}${esc(r.name)}</span>`);
  });
  if (sorted.length > 3) out.push(`<span class="pill more" title="${esc(sorted.slice(3).map((r) => r.name).join(', '))}">+${sorted.length - 3}</span>`);
  return out.join('');
}

function drawVisible() {
  const sc = $('#graph-scroll');
  const top = sc.scrollTop, h = sc.clientHeight;
  const n = S.commits.length;
  const first = Math.max(0, Math.floor(top / ROW_H) - 4);
  const last = Math.min(n, Math.ceil((top + h) / ROW_H) + 4);

  const matchSet = S.search ? new Set(S.matches) : null;
  let html = '';
  for (let i = first; i < last; i++) {
    const c = S.commits[i];
    const cls = ['row'];
    if (c.hash === S.selected) cls.push('sel');
    if (S.compare && S.compare.includes(c.hash)) cls.push('cmp');
    if (c.wip) cls.push('wip');
    if (c.hash === S.headHash) cls.push('head');
    if (matchSet) cls.push(matchSet.has(i) ? 'match' : 'dim');
    let msg;
    if (c.wip) {
      const st = S.status;
      msg = `<span class="subj">// WIP</span>${st.staged.length ? `<span class="wip-badge s">✓ ${st.staged.length} preparados</span>` : ''}${st.unstaged.length - st.conflicts ? `<span class="wip-badge u">✎ ${st.unstaged.length - st.conflicts} sin preparar</span>` : ''}${st.conflicts ? `<span class="wip-badge c">⚠ ${st.conflicts} conflicto${st.conflicts === 1 ? '' : 's'}</span>` : ''}`;
    } else {
      msg = refPills(c.hash) + `<span class="subj">${esc(c.subject)}</span>`;
    }
    html += `<div class="${cls.join(' ')}" data-i="${i}" style="top:${i * ROW_H}px">
      <div class="c-msg">${msg}</div>
      <div class="c-author">${c.wip ? '' : avatar(c.author, c.email) + `<span class="nm">${esc(c.author)}</span>`}</div>
      <div class="c-date">${c.wip ? '' : fmtDate(c.time)}</div>
      <div class="c-sha">${c.wip ? '' : shortSha(c.hash)}</div></div>`;
  }
  if (S.hasMore && last >= n) html += `<div class="load-more" style="top:${n * ROW_H}px">Cargando más commits…</div>`;
  $('#rows').innerHTML = html;

  const cv = $('#graph-canvas');
  const dpr = window.devicePixelRatio || 1;
  const w = S.graphW || 60;
  cv.style.top = top + 'px';
  cv.style.width = w + 'px';
  cv.style.height = h + 'px';
  cv.width = Math.ceil(w * dpr);
  cv.height = Math.ceil(h * dpr);
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, -top * dpr);
  ctx.clearRect(0, top, w, h);
  if (n) Graph.drawGraph(ctx, S.layout, S.commits, first, last, { rowH: ROW_H, laneW: LANE_W, pad: PAD, colors: COLORS, maxLanes: MAX_LANES, headHash: S.headHash });

  if (S.hasMore && !S.loadingMore && top + h > n * ROW_H - 200) {
    S.loadingMore = true;
    S.logLimit += LOG_STEP;
    loadAll();
  }
}

$('#graph-scroll').addEventListener('scroll', scheduleDraw);
window.addEventListener('resize', scheduleDraw);

function rowFromEvent(e) {
  const r = e.target.closest('.row');
  return r ? S.commits[+r.dataset.i] : null;
}
$('#rows').addEventListener('click', (e) => {
  const c = rowFromEvent(e);
  if (!c) return;
  if ((e.metaKey || e.ctrlKey) && S.selected && S.selected !== c.hash && !c.wip && S.selected !== 'WIP') {
    startCompare(S.selected, c.hash);
    return;
  }
  select(c.hash);
});
$('#rows').addEventListener('contextmenu', (e) => {
  const c = rowFromEvent(e);
  if (!c) return;
  if (c.wip) {
    showMenu(e, [
      { label: 'Preparar todo (stage all)', cmd: 'git add -A', action: () => op('Preparando…', ['add', '-A']) },
      { label: 'Guardar en stash…', cmd: 'git stash push -u', action: stashSave },
      '-',
      { label: 'Descartar TODOS los cambios…', cmd: 'git reset --hard && git clean -fd', danger: true, action: discardAll },
    ]);
    return;
  }
  const sel = S.selected && S.selected !== c.hash && S.selected !== 'WIP' ? S.selected : null;
  const branchesHere = (S.refsByHash.get(c.hash) || []).filter((r) => r.type === 'head' && !r.current);
  showMenu(e, [
    { header: `${shortSha(c.hash)} · ${c.subject}` },
    ...branchesHere.map((r) => ({ label: `Checkout «${r.name}»`, cmd: `git checkout ${r.name}`, action: () => checkoutBranch(r.name) })),
    { label: 'Checkout de este commit (desacoplado)', cmd: `git checkout --detach ${shortSha(c.hash)}`, action: () => checkoutCommit(c.hash) },
    { label: 'Crear rama aquí…', cmd: `git checkout -b <nombre> ${shortSha(c.hash)}`, action: () => createBranch(c.hash) },
    { label: 'Crear tag aquí…', cmd: `git tag <nombre> ${shortSha(c.hash)}`, action: () => createTag(c.hash) },
    '-',
    S.headHash && { label: 'Cherry-pick en la rama actual', cmd: `git cherry-pick ${shortSha(c.hash)}`, action: () => cherryPick(c), disabled: c.hash === S.headHash },
    S.headHash && { label: 'Revertir este commit', cmd: `git revert ${shortSha(c.hash)}`, action: () => revertCommit(c) },
    S.headHash && { label: `Reset de «${S.headBranch || 'HEAD'}» aquí — soft`, cmd: `git reset --soft ${shortSha(c.hash)}`, action: () => resetTo(c.hash, 'soft') },
    S.headHash && { label: `Reset de «${S.headBranch || 'HEAD'}» aquí — mixed`, cmd: `git reset --mixed ${shortSha(c.hash)}`, action: () => resetTo(c.hash, 'mixed') },
    S.headHash && { label: `Reset de «${S.headBranch || 'HEAD'}» aquí — hard…`, cmd: `git reset --hard ${shortSha(c.hash)}`, danger: true, action: () => resetTo(c.hash, 'hard') },
    '-',
    sel && { label: `Comparar con ${shortSha(sel)} (seleccionado)`, cmd: `git diff ${shortSha(sel)} ${shortSha(c.hash)}`, action: () => startCompare(sel, c.hash) },
    { label: 'Comparar con HEAD', cmd: `git diff ${shortSha(c.hash)} HEAD`, action: () => startCompare(c.hash, 'HEAD'), disabled: c.hash === S.headHash },
    { label: 'Comparar con directorio de trabajo', cmd: `git diff ${shortSha(c.hash)}`, action: () => startCompare(c.hash, null) },
    '-',
    { label: 'Copiar SHA', action: () => bridge.copy(c.hash) },
    { label: 'Copiar mensaje', action: () => bridge.copy(c.subject) },
  ]);
});

function scrollToIndex(i) {
  const sc = $('#graph-scroll');
  const y = i * ROW_H;
  if (y < sc.scrollTop || y + ROW_H > sc.scrollTop + sc.clientHeight) sc.scrollTop = y - sc.clientHeight / 3;
}

function select(hash, scroll = false) {
  if (!hash) { $('#detail').innerHTML = ''; return; }
  S.selected = hash;
  S.compare = null;
  closeDiff();
  const i = S.indexByHash.get(hash);
  if (scroll && i != null) scrollToIndex(i);
  scheduleDraw();
  $('#refs').querySelectorAll('.sb-item').forEach((el) => el.classList.toggle('active', el.dataset.hash === hash));
  if (hash === 'WIP') showWip();
  else showCommit(hash);
}

// Teclado: flechas para moverse, Esc para cerrar diff
document.addEventListener('keydown', (e) => {
  if ($('#modal-root').children.length) return;
  const tag = document.activeElement && document.activeElement.tagName;
  if (e.key === 'Escape') {
    hideMenu();
    if (dashVisible() && S.repo) { hideDashboard(); return; }
    if (!$('#diff-view').hidden) { closeDiff(); return; }
    if (tag === 'INPUT') document.activeElement.blur();
    return;
  }
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && S.diff && S.diff.kind === 'history' && !$('#diff-view').hidden) {
    e.preventDefault();
    const n = S.diff.list.length;
    historySelect(Math.max(0, Math.min(n - 1, S.diff.sel + (e.key === 'ArrowDown' ? 1 : -1))));
    return;
  }
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && $('#diff-view').hidden && S.commits.length) {
    e.preventDefault();
    const i = S.indexByHash.get(S.selected) ?? -1;
    const j = Math.max(0, Math.min(S.commits.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
    select(S.commits[j].hash, true);
  }
});

// ============================================================ búsqueda
function updateSearch(jump = true) {
  const q = S.search.trim().toLowerCase();
  S.matches = [];
  if (q) {
    S.commits.forEach((c, i) => {
      if (c.wip) return;
      if (c.subject.toLowerCase().includes(q) || c.author.toLowerCase().includes(q) || c.hash.startsWith(q) || (c.email || '').toLowerCase().includes(q)) S.matches.push(i);
    });
  }
  if (jump) { S.matchPos = -1; }
  scheduleDraw();
}
$('#search').addEventListener('input', (e) => { S.search = e.target.value; updateSearch(); });
$('#search').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !S.matches.length) return;
  S.matchPos = (S.matchPos + (e.shiftKey ? -1 : 1) + S.matches.length) % S.matches.length;
  const i = S.matches[S.matchPos];
  select(S.commits[i].hash, true);
});

// ============================================================ detalle: commit
function fileRow(f, extra = '', attrs = '') {
  const label = f.orig ? `${fileLabel(f.orig)} → ${fileLabel(f.path)}` : fileLabel(f.path);
  return `<div class="file" data-path="${esc(f.path)}" data-orig="${esc(f.orig || '')}" ${attrs} title="${esc(f.path)}">
    <span class="st st-${esc(f.code)}">${f.code === '?' ? '+' : esc(f.code)}</span><span class="fname">${label}</span>${extra}</div>`;
}

async function showCommit(hash) {
  S.view = { kind: 'commit', hash };
  const r = await bridge.git(['show', '-s', '--format=%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%cn%x1f%ce%x1f%ct%x1f%B', hash]);
  if (S.view.hash !== hash) return;
  if (!r.ok) { $('#detail').innerHTML = `<div class="d-pad">${esc(cleanErr(r.stderr))}</div>`; return; }
  const [full, parents, an, ae, at, cn, ce, ct, body] = r.stdout.split('\x1f');
  const ps = parents ? parents.trim().split(' ').filter(Boolean) : [];
  const parent = ps[0] || null;
  const fr = parent
    ? await bridge.git(['diff', '--name-status', '-M', '-z', parent, full])
    : await bridge.git(['diff-tree', '--root', '-r', '--no-commit-id', '--name-status', '-M', '-z', full]);
  const nr = parent
    ? await bridge.git(['diff', '--shortstat', parent, full])
    : await bridge.git(['diff-tree', '--root', '--shortstat', '--no-commit-id', full]);
  if (S.view.hash !== hash) return;
  const files = parseNameStatus(fr.stdout);
  const msg = (body || '').trim();
  const nl = msg.indexOf('\n');
  const subject = nl === -1 ? msg : msg.slice(0, nl);
  const rest = nl === -1 ? '' : msg.slice(nl + 1).trim();
  const ins = /(\d+) insertion/.exec(nr.stdout), del = /(\d+) deletion/.exec(nr.stdout);
  S.view.files = files;
  S.view.parent = parent;

  $('#detail').innerHTML = `<div class="d-pad">
      <div class="d-subject">${esc(subject)}</div>
      ${rest ? `<pre class="d-body">${esc(rest)}</pre>` : ''}
      <div class="d-meta">${avatar(an, ae)}<div><b>${esc(an)}</b> &lt;${esc(ae)}&gt;<br>${fmtDate(+at)}</div></div>
      ${cn !== an || ce !== ae ? `<div class="d-kv">Commiteado por ${esc(cn)} · ${fmtDate(+ct)}</div>` : ''}
      <div class="d-kv">commit <code>${shortSha(full)}</code><button class="mini-btn" data-act="copy" data-v="${full}">Copiar SHA</button></div>
      <div class="d-kv">${ps.length > 1 ? 'Merge de' : 'Padre'}: ${ps.map((p) => `<span class="link" data-goto="${p}">${shortSha(p)}</span>`).join(' ') || '<i>ninguno (commit raíz)</i>'}</div>
      <div class="d-refs">${refPills(full)}</div>
    </div>
    <div class="d-section">Archivos <span class="stat">${files.length}</span><span class="grow"></span>
      <span class="stat">${ins ? `<span class="add-c">+${ins[1]}</span> ` : ''}${del ? `<span class="del-c">−${del[1]}</span>` : ''}</span></div>
    ${ps.length > 1 ? '<div class="empty-note">Cambios respecto al primer padre.</div>' : ''}
    <div class="files" data-list="commit">${files.map((f) => fileRow(f)).join('') || '<div class="empty-note">Sin cambios de archivos.</div>'}</div>`;
}

async function showStash(ref, hash) {
  S.selected = hash; S.compare = null; closeDiff(); scheduleDraw();
  S.view = { kind: 'stash', hash, ref };
  const fr = await bridge.git(['diff', '--name-status', '-M', '-z', `${hash}^1`, hash]);
  const ur = await bridge.git(['show', '--name-only', '--format=', '-z', `${hash}^3`]);
  const files = parseNameStatus(fr.stdout);
  const untracked = ur.ok ? ur.stdout.split('\0').filter(Boolean).map((p) => ({ code: '?', path: p })) : [];
  const st = S.stashes.find((s) => s.ref === ref);
  S.view.files = files;
  S.view.parent = `${hash}^1`;
  S.view.untracked = untracked;
  $('#detail').innerHTML = `<div class="d-pad"><div class="d-subject">${esc(st ? st.subject : ref)}</div>
      <div class="d-kv"><code>${esc(ref)}</code></div>
      <div class="d-kv" style="gap:8px;margin-top:12px">
        <button class="btn" data-act="stash-apply">Aplicar</button><button class="primary" data-act="stash-pop">Pop</button><button class="btn danger" data-act="stash-drop">Eliminar</button>
      </div></div>
    <div class="d-section">Archivos <span class="stat">${files.length}</span></div>
    <div class="files" data-list="commit">${files.map((f) => fileRow(f, f.code === 'D' ? '' : '<span class="acts"><button data-act="stash-restore" title="Restaurar solo este archivo a tus cambios">↩</button></span>')).join('')}</div>
    ${untracked.length ? `<div class="d-section">No rastreados <span class="stat">${untracked.length}</span></div><div class="files" data-list="stash-untracked">${untracked.map((f) => fileRow(f, '<span class="acts"><button data-act="stash-restore" title="Restaurar solo este archivo a tus cambios">↩</button></span>')).join('')}</div>` : ''}
    <div class="empty-note">Pasa el mouse sobre un archivo y usa ↩ para traer solo ese archivo, sin aplicar todo el stash.</div>`;
}

// ============================================================ detalle: WIP
function showWip() {
  S.view = { kind: 'wip' };
  const st = S.status;
  // Mantener solo la selección de archivos que siguen con cambios
  const alive = new Set([...st.unstaged.map((f) => 'unstaged|' + f.path), ...st.staged.map((f) => 'staged|' + f.path)]);
  [...S.wipSel].forEach((k) => { if (!alive.has(k)) S.wipSel.delete(k); });
  const selAttr = (area, f) => `data-area="${area}"${S.wipSel.has(area + '|' + f.path) ? ' data-sel="1"' : ''}`;
  const unstagedHtml = st.unstaged.map((f) => fileRow(f, `<span class="acts">
      ${f.conflict ? '<button data-act="resolve" title="Marcar como resuelto (stage) — git add">✓</button>' : '<button data-act="stage" title="Preparar (stage) — git add">+</button>'}
      <button class="danger" data-act="discard" title="Descartar cambios — ${f.untracked ? 'git clean -f' : 'git restore'}">⟲</button></span>`, selAttr('unstaged', f))).join('');
  const stagedHtml = st.staged.map((f) => fileRow(f, '<span class="acts"><button data-act="unstage" title="Quitar de staging — git restore --staged">−</button></span>', selAttr('staged', f))).join('');
  const merging = S.repoState === 'merge';
  $('#detail').innerHTML = `
    ${!S.hasGitignore && st.unstaged.some((f) => f.untracked) ? `<div class="gi-hint"><img src="icon.png" alt=""><span>Este repositorio no tiene <code>.gitignore</code>. <span class="link-txt" data-act="gi-create">Crear uno con plantillas sugeridas</span></span></div>` : ''}
    <div class="d-section" style="border-top:0">Sin preparar <span class="stat">${st.unstaged.length}</span><span class="grow"></span>
      ${st.unstaged.length ? '<button class="mini-btn" data-act="stage-all">Preparar todo</button>' : ''}</div>
    ${st.unstaged.length + st.staged.length > 1 ? `<div class="sel-hint">${S.wipSel.size ? `${S.wipSel.size} seleccionado${S.wipSel.size === 1 ? '' : 's'} · <span class="link-txt" data-act="stash-selected">Guardar en stash</span> · <span class="link-txt" data-act="clear-sel">Quitar selección</span>` : `${MOD}+clic para seleccionar varios archivos`}</div>` : ''}
    <div class="files" data-list="wip">${unstagedHtml || '<div class="empty-note">Nada por preparar.</div>'}</div>
    <div class="d-section">Preparados <span class="stat">${st.staged.length}</span><span class="grow"></span>
      ${st.staged.length ? '<button class="mini-btn" data-act="unstage-all">Quitar todo</button>' : ''}</div>
    <div class="files" data-list="wip">${stagedHtml || '<div class="empty-note">Usa + para preparar archivos.</div>'}</div>
    <div class="commit-box">
      <input id="c-summary" type="text" maxlength="200" placeholder="${merging ? 'Resumen (vacío = mensaje de merge por defecto)' : 'Resumen del commit'}" value="${esc(S.draft.summary)}">
      <textarea id="c-desc" placeholder="Descripción (opcional)">${esc(S.draft.desc)}</textarea>
      <div class="row2"><label><input type="checkbox" id="c-amend" ${S.draft.amend ? 'checked' : ''} ${S.headHash ? '' : 'disabled'}> Modificar último commit (amend)</label></div>
      <button class="primary" id="c-commit">${commitLabel()}</button>
      <code class="learn-cmd" id="c-cmd"></code>
      <div class="guardian-note"><img src="icon.png" alt=""> Pusky revisará tus cambios antes del commit.</div>
    </div>`;
  updateCommitBtn();
}
function commitLabel() {
  const n = S.status.staged.length;
  return S.draft.amend ? 'Amend del último commit' : `Commit de ${n} archivo${n === 1 ? '' : 's'}`;
}
function updateCommitBtn() {
  const b = $('#c-commit');
  if (!b) return;
  b.textContent = commitLabel();
  const merging = S.repoState === 'merge';
  b.disabled = !(S.draft.amend || (S.status.staged.length && (S.draft.summary.trim() || merging)));
  const cc = $('#c-cmd');
  if (cc) {
    const sum = S.draft.summary.trim();
    const args = ['commit'];
    if (sum) args.push('-m', sum + (S.draft.desc.trim() ? '\n…' : ''));
    else if (S.draft.amend || merging) args.push('--no-edit');
    else args.push('-m', '<mensaje>');
    if (S.draft.amend) args.push('--amend');
    cc.textContent = '$ ' + Learn.format(args);
  }
}

$('#detail').addEventListener('input', (e) => {
  if (e.target.id === 'c-summary') S.draft.summary = e.target.value;
  if (e.target.id === 'c-desc') S.draft.desc = e.target.value;
  if (e.target.id === 'c-amend') {
    S.draft.amend = e.target.checked;
    if (S.draft.amend && !S.draft.summary) {
      bridge.git(['log', '-1', '--format=%B']).then((r) => {
        const m = r.stdout.trim(); const i = m.indexOf('\n');
        S.draft.summary = i === -1 ? m : m.slice(0, i);
        S.draft.desc = i === -1 ? '' : m.slice(i + 1).trim();
        if ($('#c-summary')) { $('#c-summary').value = S.draft.summary; $('#c-desc').value = S.draft.desc; }
        updateCommitBtn();
      });
    }
  }
  updateCommitBtn();
});
$('#detail').addEventListener('contextmenu', (e) => {
  const fileEl = e.target.closest('.file');
  if (!fileEl) return;
  if (fileEl.parentElement.dataset.list !== 'wip') {
    const p = fileEl.dataset.path;
    const v = S.view;
    showMenu(e, [
      { header: p },
      { label: 'Ver historial', cmd: `git log --follow -- ${p}`, action: () => openHistory(p, v.kind === 'commit' ? v.hash : null) },
      { label: 'Copiar ruta', action: () => bridge.copy(p) },
    ]);
    return;
  }
  const area = fileEl.dataset.area, path = fileEl.dataset.path;
  const key = area + '|' + path;
  if (!S.wipSel.has(key)) { S.wipSel = new Set([key]); S.wipAnchor = key; showWip(); }
  const paths = selectedWipPaths();
  const many = paths.length > 1;
  const f = (area === 'staged' ? S.status.staged : S.status.unstaged).find((x) => x.path === path);
  showMenu(e, [
    { header: many ? `${paths.length} archivos seleccionados` : path },
    !many && f && !f.untracked && { label: 'Ver historial', cmd: `git log --follow -- ${path}`, action: () => openHistory(path) },
    { label: many ? 'Guardar en stash solo estos archivos…' : 'Guardar en stash solo este archivo…', cmd: `git stash push -- ${many ? '<archivos>' : path}`, action: () => stashSave({ paths }) },
    '-',
    area === 'unstaged' && { label: many ? 'Preparar estos archivos' : 'Preparar', cmd: 'git add -- <archivos>', action: () => op('Preparando…', ['add', '--', ...paths]) },
    area === 'staged' && { label: many ? 'Quitar de staging' : 'Quitar de staging', cmd: 'git restore --staged -- <archivos>', action: () => unstage(paths) },
    !many && area === 'unstaged' && f && { label: 'Descartar cambios…', danger: true, action: () => discardFile(f) },
    '-',
    { header: 'Ignorar en .gitignore' },
    ...(many
      ? [{ label: `Ignorar estos ${paths.length} archivos`, action: () => ignoreRules(paths.map((p) => '/' + Gitignore.escRule(p))) }]
      : Gitignore.optionsFor(path).map((o) => ({ label: o.label, cmd: `echo "${o.rule}" >> .gitignore`, action: () => ignoreRules([o.rule]) }))),
    { label: 'Editar .gitignore…', action: () => openGitignoreEditor() },
    '-',
    !many && { label: 'Mostrar en Finder', action: () => bridge.reveal(path) },
    !many && { label: 'Copiar ruta', action: () => bridge.copy(path) },
  ]);
});
$('#detail').addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && (e.target.id === 'c-summary' || e.target.id === 'c-desc')) doCommit();
});

async function doCommit() {
  const { summary, desc, amend } = S.draft;
  const merging = S.repoState === 'merge';
  let args;
  if (!summary.trim()) {
    if (amend) args = ['commit', '--amend', '--no-edit'];
    else if (merging) args = ['commit', '--no-edit'];
    else { toast('Escribe un resumen para el commit.', 'error'); return; }
  } else {
    args = ['commit', '-m', summary.trim() + (desc.trim() ? '\n\n' + desc.trim() : '')];
    if (amend) args.push('--amend');
  }
  if (!amend && !S.status.staged.length) { toast('No hay archivos preparados.', 'error'); return; }
  if (!(await guardianCheck())) return;
  const r = await op('Haciendo commit…', args);
  if (r.ok) {
    S.draft = { summary: '', desc: '', amend: false };
    toast(amend ? 'Commit modificado' : 'Commit creado', 'ok');
    select(S.indexByHash.has('WIP') ? 'WIP' : S.headHash);
  }
}

$('#detail').addEventListener('click', async (e) => {
  if (e.target.id === 'c-commit') { doCommit(); return; }
  const goto = e.target.dataset.goto;
  if (goto) {
    if (S.indexByHash.has(goto)) select(goto, true);
    else toast('Ese commit no está cargado en el grafo (desplázate para cargar más).');
    return;
  }
  const act = e.target.dataset.act;
  const fileEl = e.target.closest('.file');
  if (act) {
    e.stopPropagation();
    const path = fileEl && fileEl.dataset.path;
    const f = fileEl && [...S.status.unstaged, ...S.status.staged].find((x) => x.path === path);
    switch (act) {
      case 'copy': bridge.copy(e.target.dataset.v); toast('Copiado', 'ok', 1500); return;
      case 'stage': case 'resolve': await op('Preparando…', ['add', '--', path]); return;
      case 'unstage': await unstage([path, ...(f && f.orig ? [f.orig] : [])]); return;
      case 'discard': discardFile(f); return;
      case 'stage-all': op('Preparando…', ['add', '-A']); return;
      case 'stash-selected': stashSave({ paths: selectedWipPaths() }); return;
      case 'clear-sel': S.wipSel.clear(); showWip(); return;
      case 'gi-create': openGitignoreEditor(); return;
      case 'stash-restore': restoreFromStash(fileEl); return;
      case 'unstage-all': unstageAll(); return;
      case 'stash-apply': op('Aplicando stash…', ['stash', 'apply', S.view.ref]); return;
      case 'stash-pop': op('Aplicando stash…', ['stash', 'pop', S.view.ref]).then((r) => r.ok && select(S.indexByHash.has('WIP') ? 'WIP' : S.headHash)); return;
      case 'stash-drop':
        if (await confirmBox('Eliminar stash', `¿Eliminar ${S.view.ref}? No se puede deshacer.`, 'Eliminar', true)) {
          await op('Eliminando…', ['stash', 'drop', S.view.ref]); select(S.headHash);
        }
        return;
      case 'cmp-swap': startCompare(S.view.b, S.view.a, S.view.bLabel, S.view.aLabel); return;
      case 'cmp-exit': select(S.headHash); return;
    }
    return;
  }
  if (fileEl) {
    $('#detail').querySelectorAll('.file.active').forEach((x) => x.classList.remove('active'));
    fileEl.classList.add('active');
    const list = fileEl.parentElement.dataset.list;
    const path = fileEl.dataset.path, orig = fileEl.dataset.orig || null;
    const v = S.view;
    if (list === 'wip') {
      const area = fileEl.dataset.area;
      const key = area + '|' + path;
      if (e.metaKey || e.ctrlKey) {
        if (S.wipSel.has(key)) S.wipSel.delete(key); else S.wipSel.add(key);
        S.wipAnchor = key;
        showWip();
        return;
      }
      if (e.shiftKey && S.wipAnchor && S.wipAnchor.split('|')[0] === area) {
        const listFiles = (area === 'staged' ? S.status.staged : S.status.unstaged).map((x) => area + '|' + x.path);
        const a = listFiles.indexOf(S.wipAnchor), b = listFiles.indexOf(key);
        if (a !== -1 && b !== -1) listFiles.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((k) => S.wipSel.add(k));
        showWip();
        return;
      }
      S.wipSel = new Set([key]);
      S.wipAnchor = key;
      $('#detail').querySelectorAll('.file[data-sel]').forEach((x) => x.removeAttribute('data-sel'));
      fileEl.setAttribute('data-sel', '1');
      const f = (area === 'staged' ? S.status.staged : S.status.unstaged).find((x) => x.path === path);
      if (f && f.conflict) openConflict(path);
      else openDiff({ kind: area, file: f });
    } else if (list === 'commit') openDiff({ kind: 'commit', hash: v.hash, parent: v.parent, file: { path, orig } });
    else if (list === 'stash-untracked') openDiff({ kind: 'stash-untracked', hash: v.hash, file: { path } });
    else if (list === 'compare') openDiff({ kind: 'compare', a: v.a, b: v.b, aLabel: v.aLabel, bLabel: v.bLabel, file: { path, orig } });
  }
});

// ============================================================ .gitignore
async function trackedIgnored() {
  const r = await bridge.git(['ls-files', '-z', '--cached', '--ignored', '--exclude-standard']);
  return new Set(r.ok ? r.stdout.split('\0').filter(Boolean) : []);
}

// Después de cambiar el .gitignore: si hay archivos ya seguidos que ahora coinciden, ofrecer dejar de seguirlos
async function offerUntrack(before) {
  const after = await trackedIgnored();
  const nuevos = [...after].filter((p) => !before.has(p));
  if (!nuevos.length) return;
  const list = nuevos.slice(0, 12).join('\n') + (nuevos.length > 12 ? `\n… y ${nuevos.length - 12} más` : '');
  const ok = await modal({
    title: 'Estos archivos ya están en el repositorio',
    message: `Ignorar solo afecta a archivos nuevos. Estos ${nuevos.length} archivo${nuevos.length === 1 ? '' : 's'} ya tienen commits, así que Git los seguirá incluyendo:\n\n${list}\n\n¿Dejar de seguirlos? Se quitan del repositorio, pero NO se borran de tu disco. El cambio queda preparado para tu próximo commit.`,
    ok: 'Dejar de seguirlos', cancel: 'Dejarlos como están',
  });
  if (!ok) return;
  const r = await op('Dejando de seguir…', ['rm', '--cached', '-q', '--', ...nuevos], { quiet: true });
  if (r.ok) toast('Listo. Haz commit para que el cambio quede en el repositorio.', 'ok', 6000);
  else toast(cleanErr(r.stderr), 'error');
}

async function ignoreRules(rules, { header = null, quiet = false } = {}) {
  const cur = await bridge.gitignoreRead();
  if (!cur.ok) { toast(cur.error || 'No pude leer el .gitignore.', 'error'); return false; }
  const before = await trackedIgnored();
  const m = Gitignore.merge(cur.content, rules, header);
  if (!m.added.length) { if (!quiet) toast('Esas reglas ya estaban en el .gitignore.'); return true; }
  const w = await bridge.gitignoreWrite(m.content);
  if (!w.ok) { toast(w.error || 'No pude guardar el .gitignore.', 'error'); return false; }
  learnLog(['add-to-gitignore', ...m.added], true);
  S.wipSel.clear();
  if (!quiet) toast(`Agregado a .gitignore: ${m.added.join(', ')}`, 'ok');
  await loadAll();
  await offerUntrack(before);
  return true;
}

async function openGitignoreEditor() {
  if (!S.repo) return;
  const cur = await bridge.gitignoreRead();
  if (!cur.ok) { toast(cur.error || 'No pude leer el .gitignore.', 'error'); return; }
  const markers = await bridge.repoMarkers();
  const suggested = new Set(Gitignore.suggest(markers, bridge.platform));
  let content = cur.content;
  if (!cur.exists) {
    // Repo sin .gitignore: empezar con las plantillas sugeridas
    for (const t of Gitignore.TEMPLATES.filter((x) => suggested.has(x.id))) content = Gitignore.merge(content, t.rules, t.label).content;
  }
  const before = await trackedIgnored();

  const saved = await new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'modal-back';
    const chips = Gitignore.TEMPLATES.map((t) => `<button class="gi-chip ${suggested.has(t.id) ? 'sug' : ''}" data-tpl="${t.id}" title="${esc(t.rules.join('  '))}">+ ${esc(t.label)}${suggested.has(t.id) ? ' <span>sugerida</span>' : ''}</button>`).join('');
    back.innerHTML = `<div class="modal gi-modal">
      <h3>.gitignore ${cur.exists ? '' : '<span class="gi-new">nuevo</span>'}</h3>
      <p>Cada línea es una regla: <code>*.log</code> ignora por extensión, <code>dist/</code> una carpeta en cualquier nivel, <code>/config.json</code> solo en la raíz, y <code>!archivo</code> hace una excepción. Las líneas con <code>#</code> son comentarios.</p>
      <div class="gi-chips">${chips}</div>
      <div class="gi-cols">
        <textarea id="gi-text" spellcheck="false">${esc(content)}</textarea>
        <div class="gi-prev"><div class="gi-cap">Vista previa</div><div id="gi-prev-body"><div class="empty-note">Calculando…</div></div></div>
      </div>
      <div class="btns"><button class="btn" data-r="0">Cancelar</button><button class="primary" data-r="1">Guardar .gitignore</button></div>
    </div>`;
    const ta = back.querySelector('#gi-text');
    let timer = null, seq = 0;
    const preview = async () => {
      const my = ++seq;
      const rules = ta.value.split('\n').map((l) => l.replace(/\s+$/, '')).filter((l) => l && !l.startsWith('#')).slice(0, 400);
      const ex = rules.map((r) => '--exclude=' + r);
      const [un, tr] = rules.length ? await Promise.all([
        bridge.git(['ls-files', '-z', '--others', '--ignored', '--directory', ...ex]),
        bridge.git(['ls-files', '-z', '--cached', '--ignored', ...ex]),
      ]) : [{ stdout: '' }, { stdout: '' }];
      if (my !== seq) return;
      const ign = un.stdout.split('\0').filter(Boolean);
      const trk = tr.stdout.split('\0').filter(Boolean);
      const li = (arr) => arr.slice(0, 150).map((p) => `<div class="gi-item">${fileLabel(p)}</div>`).join('') + (arr.length > 150 ? `<div class="empty-note">… y ${arr.length - 150} más</div>` : '');
      back.querySelector('#gi-prev-body').innerHTML =
        `<div class="gi-sec">Se ignorarán <b>${ign.length}</b> ${ign.length === 1 ? 'elemento' : 'elementos'}</div>${ign.length ? li(ign) : '<div class="empty-note">Ningún archivo nuevo coincide.</div>'}` +
        (trk.length ? `<div class="gi-sec warn">Ya están en el repositorio (${trk.length})</div><div class="empty-note">Coinciden con las reglas, pero Git los seguirá incluyendo hasta que dejes de seguirlos. Al guardar te ofreceré hacerlo.</div>${li(trk)}` : '');
    };
    const schedule = () => { clearTimeout(timer); timer = setTimeout(preview, 350); };
    const close = (v) => { back.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(null); }
      if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); close(ta.value); }
    };
    back.addEventListener('click', (e) => {
      if (e.target === back) close(null);
      const chip = e.target.closest('[data-tpl]');
      if (chip) {
        const t = Gitignore.TEMPLATES.find((x) => x.id === chip.dataset.tpl);
        const m = Gitignore.merge(ta.value, t.rules, t.label);
        ta.value = m.content;
        chip.classList.add('done');
        if (!m.added.length) toast(`Las reglas de ${t.label} ya estaban.`);
        schedule();
        return;
      }
      const r = e.target.dataset && e.target.dataset.r;
      if (r === '0') close(null);
      if (r === '1') close(ta.value);
    });
    ta.addEventListener('input', schedule);
    document.addEventListener('keydown', onKey, true);
    $('#modal-root').appendChild(back);
    ta.focus();
    preview();
  });
  if (saved === null) return;
  const w = await bridge.gitignoreWrite(saved);
  if (!w.ok) { toast(w.error || 'No pude guardar el .gitignore.', 'error'); return; }
  learnLog(['edit-gitignore'], true);
  toast('.gitignore guardado. Recuerda hacer commit de él para que aplique para todos.', 'ok', 6000);
  await loadAll();
  await offerUntrack(before);
}

// ============================================================ modo aprendizaje
const TOOLBAR_CMDS = {
  fetch: 'git fetch --all --prune --tags', pull: 'git pull --no-rebase', push: 'git push',
  branch: 'git checkout -b <nombre>', stash: 'git stash push [-u] [-- <archivos>]', pop: 'git stash pop', refresh: 'git status, git log…',
};
function applyLearn() {
  document.body.classList.toggle('learning', S.learn);
  $('#btn-learn').classList.toggle('on', S.learn);
  $('#learn-panel').hidden = !S.learn;
  document.querySelectorAll('#toolbar [data-cmd]').forEach((b) => {
    const base = b.dataset.baseTitle ?? (b.dataset.baseTitle = b.title);
    const cmd = TOOLBAR_CMDS[b.dataset.cmd];
    b.title = S.learn && cmd ? `${base}\n$ ${cmd}` : base;
  });
  if (S.view.kind === 'wip') updateCommitBtn();
  scheduleDraw();
}
function toggleLearn() {
  S.learn = !S.learn;
  localStorage.setItem('learn', S.learn ? '1' : '0');
  applyLearn();
  if (S.learn) toast('Modo aprendizaje activado: verás el comando de Git detrás de cada acción y una explicación abajo.', 'info', 5000);
}
function learnLog(args, ok, auto = false) {
  if (!S.learn) return;
  const el = document.createElement('div');
  el.className = 'lp-item' + (ok ? '' : ' fail');
  const t = new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
  const exp = Learn.explain(args);
  el.innerHTML = `<div class="lp-line"><code>$ ${esc(Learn.format(args))}</code>${auto ? '<span class="lp-tag">automático</span>' : ''}${ok ? '' : '<span class="lp-tag err">falló</span>'}<span class="lp-time">${t}</span></div>${exp ? `<div class="lp-exp">${esc(exp)}</div>` : ''}`;
  const list = $('#lp-list');
  const empty = list.querySelector('.lp-empty');
  if (empty) empty.remove();
  list.prepend(el);
  while (list.children.length > 80) list.lastChild.remove();
}
$('#btn-learn').onclick = toggleLearn;
$('#lp-clear').onclick = () => { $('#lp-list').innerHTML = '<div class="lp-empty">Aquí aparecerán los comandos de Git que ejecute GitPusky.</div>'; };
$('#lp-close').onclick = toggleLearn;

// ============================================================ Pusky guardián
const GUARDIAN_MAX_DIFF = 20 * 1024 * 1024;

async function guardianCheck() {
  setBusy('Pusky está revisando…');
  let findings;
  try {
    const [diffR, filesR] = await Promise.all([
      bridge.git(['diff', '--cached', '-U0', '--no-color', '--no-ext-diff', '--diff-filter=ACMR']),
      bridge.git(['diff', '--cached', '--name-only', '-z', '--diff-filter=ACMR']),
    ]);
    const paths = filesR.stdout.split('\0').filter(Boolean);
    let files = paths.map((p) => ({ path: p, size: 0 }));
    if (paths.length) {
      const sz = await bridge.git(['ls-files', '-z', '--format=%(objectsize)%x09%(path)', '--', ...paths]);
      if (sz.ok) {
        files = sz.stdout.split('\0').filter(Boolean).map((l) => {
          const i = l.indexOf('\t');
          return { size: +l.slice(0, i) || 0, path: l.slice(i + 1) };
        });
      }
    }
    findings = Guardian.scan(diffR.stdout.slice(0, GUARDIAN_MAX_DIFF), files);
  } finally { setBusy(null); }
  if (!findings.length) return true;

  const choice = await guardianModal(findings);
  if (choice === 'commit') return true;
  if (choice === 'ignore') {
    const files = [...new Set(findings.filter((f) => f.kind === 'archivo').map((f) => f.path))];
    const others = [...new Set(findings.filter((f) => f.kind !== 'archivo').map((f) => f.path))].filter((p) => !files.includes(p));
    await unstage([...files, ...others]);
    await ignoreRules(files.map((p) => '/' + Gitignore.escRule(p)), { header: 'Archivos sensibles (Pusky guardián)', quiet: true });
    toast(`Pusky quitó de staging y agregó a .gitignore: ${files.join(', ')}.${others.length ? `\nTambién quitó de staging (sin ignorar): ${others.join(', ')}.` : ''}`, 'ok', 8000);
    return false;
  }
  if (choice === 'unstage') {
    const paths = [...new Set(findings.map((f) => f.path))];
    await unstage(paths);
    toast(`Pusky quitó de staging: ${paths.join(', ')}.\nSi no deben subirse nunca, agrégalos a .gitignore.`, 'ok', 7000);
  }
  return false;
}

function guardianModal(findings) {
  return new Promise((resolve) => {
    const highs = findings.filter((f) => f.level === 'alto').length;
    const rows = findings.map((f) => `
      <div class="g-row">
        <span class="g-level ${f.level === 'alto' ? 'hi' : 'mid'}">${f.level === 'alto' ? 'Alto' : 'Revisar'}</span>
        <div class="g-info">
          <div class="g-label">${esc(f.label)}</div>
          <div class="g-path">${esc(f.path)}${f.line ? `<span>:${f.line}</span>` : ''}</div>
          ${f.preview && f.kind === 'secreto' ? `<code class="g-prev">${esc(f.preview)}</code>` : ''}
        </div>
      </div>`).join('');
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal guardian">
      <div class="g-head"><img src="icon.png" alt=""><div>
        <h3>Pusky olfateó algo</h3>
        <p>${highs ? 'Encontré cosas que normalmente <b>no deben subirse</b> a un repositorio.' : 'Encontré algo que vale la pena revisar.'} Los valores se muestran ocultos.</p>
      </div></div>
      <div class="g-list">${rows}</div>
      <p class="g-hint">¿Falso positivo? Agrega un comentario con <code>${Guardian.IGNORE_MARK}</code> en esa línea y Pusky la dejará pasar.</p>
      <div class="btns">
        <button class="btn" data-g="cancel">Cancelar</button>
        <button class="btn" data-g="unstage">Quitar de staging los archivos marcados</button>
        ${findings.some((f) => f.kind === 'archivo') ? '<button class="btn" data-g="ignore">Quitar y agregar a .gitignore</button>' : ''}
        <button class="primary danger" data-g="commit">Hacer commit de todos modos</button>
      </div></div>`;
    const close = (v) => { back.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close('cancel'); } };
    back.addEventListener('click', (e) => {
      if (e.target === back) close('cancel');
      const g = e.target.dataset && e.target.dataset.g;
      if (g) close(g);
    });
    document.addEventListener('keydown', onKey, true);
    $('#modal-root').appendChild(back);
    back.querySelector('[data-g=cancel]').focus();
  });
}

// Avisa si algún remoto tiene usuario/contraseña o token escritos en su URL
const remoteWarned = new Set();
async function checkRemoteCredentials() {
  const repo = S.repo;
  if (remoteWarned.has(repo)) return;
  remoteWarned.add(repo);
  const r = await bridge.git(['remote', '-v']);
  const found = Guardian.remoteCredentials(r.stdout);
  for (const f of found) {
    if (S.repo !== repo) return;
    const fix = await modal({
      title: 'Pusky encontró un token en un remoto',
      message: `La dirección del remoto «${f.name}» incluye credenciales:\n${f.url}\n\nQuedan guardadas en texto plano en .git/config, y cualquier programa o persona con acceso a esta carpeta puede leerlas.\n\nSi las quitas, la dirección queda así:\n${f.clean}\n\nDespués, Git usará las credenciales guardadas en tu sistema (Llavero de macOS o Administrador de credenciales de Windows). Si no tienes ninguna guardada, te las pedirá la próxima vez que hagas push desde la terminal.`,
      ok: 'Quitar credenciales de la URL', cancel: 'Ahora no',
    });
    if (!fix) continue;
    const a = await bridge.git(['remote', 'set-url', f.name, f.clean]);
    const again = Guardian.remoteCredentials((await bridge.git(['remote', '-v'])).stdout).find((x) => x.name === f.name);
    if (again) await bridge.git(['remote', 'set-url', '--push', f.name, f.clean]);
    if (a.ok) toast(`Listo: «${f.name}» ya no guarda credenciales en su dirección.`, 'ok');
    else toast(cleanErr(a.stderr), 'error');
  }
}

async function unstage(paths) {
  if (S.headHash) await op('Quitando de staging…', ['restore', '--staged', '--', ...paths]);
  else await op('Quitando de staging…', ['rm', '--cached', '-q', '--', ...paths]);
}
async function unstageAll() {
  if (S.headHash) await op('Quitando de staging…', ['reset', '-q']);
  else await op('Quitando de staging…', ['rm', '--cached', '-r', '-q', '.']);
}
async function discardFile(f) {
  if (!f) return;
  if (!await confirmBox('Descartar cambios', `Se perderán los cambios de «${f.path}». No se puede deshacer.`, 'Descartar', true)) return;
  if (f.untracked) await op('Descartando…', ['clean', '-f', '--', f.path]);
  else if (f.conflict) await op('Descartando…', ['checkout', '--ours', '--', f.path]);
  else await op('Descartando…', ['restore', '--', f.path]);
  closeDiff();
}
async function discardAll() {
  if (!await confirmBox('Descartar TODO', 'Se perderán todos los cambios sin commit (incluidos archivos nuevos sin rastrear). No se puede deshacer.', 'Descartar todo', true)) return;
  await bridge.git(['reset', '--hard', '-q']);
  await op('Descartando…', ['clean', '-fd']);
}

// ============================================================ comparación
async function startCompare(a, b, aLabel, bLabel) {
  // b === null → directorio de trabajo
  closeDiff();
  const label = (ref) => {
    if (ref === null) return 'Directorio de trabajo';
    if (/^[0-9a-f]{40}$/.test(ref)) {
      const refs = S.refsByHash.get(ref);
      return refs && refs.length ? `${refs[0].name} (${shortSha(ref)})` : shortSha(ref);
    }
    return ref;
  };
  aLabel = aLabel || label(a); bLabel = bLabel || label(b);
  const resolve = async (ref) => { if (ref === null) return null; const r = await bridge.git(['rev-parse', '--verify', '-q', ref + '^{commit}']); return r.ok ? r.stdout.trim() : null; };
  const [ha, hb] = await Promise.all([resolve(a), resolve(b)]);
  S.compare = [ha, hb].filter(Boolean);
  S.selected = null;
  document.querySelectorAll('#refs .sb-item.active').forEach((el) => el.classList.remove('active'));
  scheduleDraw();
  S.view = { kind: 'compare', a: ha, b: hb, aLabel, bLabel };
  const args = ['diff', '--name-status', '-M', '-z', ha];
  if (hb) args.push(hb);
  const [fr, nr, ab] = await Promise.all([
    bridge.git(args),
    bridge.git(['diff', '--shortstat', ha, ...(hb ? [hb] : [])]),
    hb ? bridge.git(['rev-list', '--left-right', '--count', `${ha}...${hb}`]) : Promise.resolve({ ok: false }),
  ]);
  const files = parseNameStatus(fr.stdout);
  const ins = /(\d+) insertion/.exec(nr.stdout), del = /(\d+) deletion/.exec(nr.stdout);
  const counts = ab.ok ? ab.stdout.trim().split(/\s+/) : null;
  $('#detail').innerHTML = `<div class="d-pad cmp-head">
      <div class="d-subject">Comparación</div>
      <div class="side"><span class="tag-a">A</span><b>${esc(aLabel)}</b></div>
      <div class="side"><span class="tag-b">B</span><b>${esc(bLabel)}</b></div>
      ${counts ? `<div class="d-kv">A tiene ${counts[0]} commit(s) que B no tiene · B tiene ${counts[1]} que A no tiene</div>` : ''}
      <div class="d-kv" style="gap:8px">${hb ? '<button class="mini-btn" data-act="cmp-swap">⇄ Invertir</button>' : ''}<button class="mini-btn" data-act="cmp-exit">Salir de la comparación</button></div>
    </div>
    <div class="d-section">Archivos distintos <span class="stat">${files.length}</span><span class="grow"></span>
      <span class="stat">${ins ? `<span class="add-c">+${ins[1]}</span> ` : ''}${del ? `<span class="del-c">−${del[1]}</span>` : ''}</span></div>
    <div class="files" data-list="compare">${files.map((f) => fileRow(f)).join('') || '<div class="empty-note">Son idénticos.</div>'}</div>`;
  toast(`Tip: ${MOD}+clic en otro commit compara contra el seleccionado.`, 'info', 3000);
}

// ============================================================ visor de diff
async function openDiff(spec) {
  S.diff = spec;
  $('#dv-mode').style.display = '';
  const f = spec.file;
  const paths = f.orig ? [f.orig, f.path] : [f.path];
  let args, sub;
  switch (spec.kind) {
    case 'unstaged':
      if (f.untracked) { args = ['diff', '--no-index', '--', '/dev/null', f.path]; sub = 'Archivo nuevo (sin rastrear)'; }
      else { args = ['diff', '--', f.path]; sub = f.conflict ? 'Conflicto de merge' : 'Cambios sin preparar'; }
      break;
    case 'staged':
      args = ['diff', '--cached', '-M', '--', ...paths]; sub = 'Cambios preparados (staged)';
      break;
    case 'commit':
      args = spec.parent ? ['diff', '-M', spec.parent, spec.hash, '--', ...paths] : ['show', '--format=', '-M', spec.hash, '--', ...paths];
      sub = `Commit ${shortSha(spec.hash)}`;
      break;
    case 'stash-untracked':
      args = ['show', '--format=', `${spec.hash}^3`, '--', f.path]; sub = 'Archivo sin rastrear del stash';
      break;
    case 'compare':
      args = ['diff', '-M', spec.a, ...(spec.b ? [spec.b] : []), '--', ...paths];
      sub = `A: ${spec.aLabel}  →  B: ${spec.bLabel}`;
      break;
  }
  $('#dv-path').textContent = f.orig ? `${f.orig} → ${f.path}` : f.path;
  $('#dv-sub').textContent = sub;
  const acts = [];
  if (spec.kind === 'unstaged') acts.push(`<button class="mini-btn" data-dv="stage">${f.conflict ? 'Marcar resuelto' : 'Preparar archivo'}</button>`, '<button class="mini-btn" data-dv="discard">Descartar</button>');
  if (spec.kind === 'staged') acts.push('<button class="mini-btn" data-dv="unstage">Quitar de staging</button>');
  if (spec.kind === 'unstaged' || spec.kind === 'staged') acts.push('<button class="mini-btn" data-dv="reveal">Mostrar en Finder</button>');
  if (!f.untracked && spec.kind !== 'stash-untracked') acts.push('<button class="mini-btn" data-dv="history" title="Ver el historial de este archivo">🕘 Historial</button>');
  $('#dv-actions').innerHTML = acts.join('');
  $('#dv-body').innerHTML = '<div class="dv-msg">Cargando…</div>';
  $('#diff-view').hidden = false;
  const r = await bridge.git(args);
  if (S.diff !== spec) return;
  if (!r.ok && !r.stdout) { $('#dv-body').innerHTML = `<div class="dv-msg">${esc(cleanErr(r.stderr))}</div>`; return; }
  spec.parsed = Diff.parseDiff(r.stdout);
  renderDiff();
}

function renderDiff() {
  const d = S.diff && S.diff.parsed;
  $('#dv-mode').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.mode === S.diffMode));
  if (!d) return;
  let html;
  if (d.binary) html = '<div class="dv-msg">Archivo binario — no se puede mostrar la diferencia.</div>';
  else if (!d.hunks.length) html = `<div class="dv-msg">Sin cambios de contenido${d.meta.some((m) => /mode|rename|similarity/.test(m)) ? ' (solo cambio de nombre o permisos)' : ''}.</div>`;
  else html = (S.diffMode === 'split' && !d.combined ? Diff.renderSplit(d) : Diff.renderUnified(d)) +
    (d.truncated ? '<div class="dv-msg">Diff demasiado grande: se muestra solo una parte.</div>' : '');
  $('#dv-body').innerHTML = html;
  $('#dv-sub').textContent = $('#dv-sub').textContent.replace(/ · \+\d+ −\d+$/, '') + (d.hunks.length ? ` · +${d.adds} −${d.dels}` : '');
}

// ============================================================ conflictos
function conflictFiles() { return S.status.unstaged.filter((f) => f.conflict).map((f) => f.path); }
function conflictToast(what) {
  const n = S.status.conflicts;
  toast(`${what} se detuvo: hay conflictos en ${n} archivo${n === 1 ? '' : 's'}. Resuélvelos aquí, bloque por bloque, o aborta la operación.`, 'error', 8000);
}
function openFirstConflict() {
  select('WIP');
  const files = conflictFiles();
  if (files.length) openConflict(files[0]);
}

// Nombres reales de cada lado, en lugar de "ours/theirs" (que en un rebase se invierten)
async function conflictLabels() {
  const g = async (args) => { const r = await bridge.git(args); return r.ok ? r.stdout.trim() : ''; };
  const info = async (ref) => { const t = await g(['log', '-1', '--format=%s%x1f%an', ref]); const [subject, author] = t.split('\x1f'); return t ? `${subject} · ${author}` : ''; };
  const clean = (n) => n.replace(/^remotes\//, '').replace(/[~^].*$/, '');
  const st = S.repoState;
  const head = S.headBranch || 'HEAD';
  if (st === 'merge') {
    const name = clean(await g(['name-rev', '--name-only', '--exclude=refs/tags/*', 'MERGE_HEAD'])) || 'lo que llega';
    return { op: `merge de «${name}» en «${head}»`, ours: { short: head, role: 'Tu rama', desc: await info('HEAD') }, theirs: { short: name, role: 'Lo que llega', desc: await info('MERGE_HEAD') } };
  }
  if (st === 'rebase') {
    const onto = clean(await g(['name-rev', '--name-only', '--refs=refs/heads/*', '--refs=refs/remotes/*', 'HEAD'])) || 'destino';
    return { op: `rebase sobre «${onto}»`, ours: { short: onto, role: 'Rama destino', desc: await info('HEAD') }, theirs: { short: 'tu commit', role: 'Tu commit (se está aplicando)', desc: await info('REBASE_HEAD') } };
  }
  if (st === 'cherry-pick') return { op: `cherry-pick en «${head}»`, ours: { short: head, role: 'Tu rama', desc: await info('HEAD') }, theirs: { short: 'el cherry-pick', role: 'El commit que copias', desc: await info('CHERRY_PICK_HEAD') } };
  if (st === 'revert') return { op: `revert en «${head}»`, ours: { short: head, role: 'Tu rama', desc: await info('HEAD') }, theirs: { short: 'el revert', role: 'Lo que deshace el revert', desc: await info('REVERT_HEAD') } };
  return { op: 'cambios aplicados (por ejemplo, un stash)', ours: { short: head, role: 'Tu versión', desc: await info('HEAD') }, theirs: { short: 'lo que llega', role: 'Lo que llega', desc: '' } };
}

async function openConflict(path) {
  const spec = { kind: 'conflict', path, cur: 0, res: [] };
  S.diff = spec;
  $('#dv-path').textContent = path;
  $('#dv-sub').textContent = 'Cargando…';
  $('#dv-actions').innerHTML = '';
  $('#dv-mode').style.display = 'none';
  $('#dv-body').innerHTML = '<div class="dv-msg">Cargando las versiones…</div>';
  $('#diff-view').hidden = false;
  const [data, labels] = await Promise.all([bridge.conflictLoad(path), conflictLabels()]);
  if (S.diff !== spec) return;
  if (!data.ok) { $('#dv-body').innerHTML = `<div class="dv-msg">${esc(data.error)}</div>`; return; }
  spec.data = data;
  spec.labels = labels;
  if (!data.binary && !data.tooBig && data.has.ours && data.has.theirs) {
    spec.parsed = Conflict.parse(data.merged);
    spec.res = new Array(spec.parsed.count).fill(null);
  }
  renderConflict();
}

function conflictHeader() {
  const h = S.diff;
  const files = conflictFiles();
  const n = h.parsed ? h.parsed.count : 0;
  const done = h.res.filter(Boolean).length;
  $('#dv-path').textContent = h.path;
  $('#dv-sub').textContent = `${h.labels.op}${n ? ` · ${done} de ${n} bloque${n === 1 ? '' : 's'} resuelto${n === 1 ? '' : 's'}` : ''}`;
  $('#dv-actions').innerHTML = files.length > 1
    ? `<span class="mute" style="font-size:11px">Archivos:</span>${files.map((f) => `<button class="mini-btn ${f === h.path ? 'on' : ''}" data-cfile="${esc(f)}">${esc(f.split('/').pop())}</button>`).join('')}` : '';
}

function renderConflict() {
  const h = S.diff;
  const d = h.data, L = h.labels;
  conflictHeader();
  // Casos sin bloques: binario, muy grande o borrado en un lado
  if (!h.parsed) {
    let why, btns;
    if (!d.has.ours || !d.has.theirs) {
      const deleter = !d.has.ours ? L.ours : L.theirs, keeper = !d.has.ours ? L.theirs : L.ours;
      why = `«${deleter.short}» borró este archivo y «${keeper.short}» lo modificó. Decide si se queda o se va.`;
      btns = `<button class="btn" data-cfw="${!d.has.ours ? 'theirs' : 'ours'}">Conservarlo (versión de ${esc(keeper.short)})</button><button class="btn danger" data-cfw="delete">Borrarlo</button>`;
    } else {
      why = d.binary ? 'Es un archivo binario (por ejemplo, una imagen): no se puede combinar por partes. Elige una de las dos versiones completas.'
        : 'El archivo es demasiado grande para el editor. Elige una de las dos versiones completas, o resuélvelo en tu editor y márcalo como resuelto.';
      btns = `<button class="btn" data-cfw="ours">Usar el de ${esc(L.ours.short)}</button><button class="btn" data-cfw="theirs">Usar el de ${esc(L.theirs.short)}</button>`;
    }
    $('#dv-body').innerHTML = `<div class="cf-simple"><img src="icon.png" alt=""><p>${esc(why)}</p><div class="cf-simple-btns">${btns}</div></div>`;
    return;
  }
  const n = h.parsed.count;
  const outside = d.working !== null && !Conflict.hasMarkers(d.working) && n > 0;
  $('#dv-body').innerHTML = `<div class="cf">
    ${outside ? `<div class="cf-note">El archivo ya no tiene marcas de conflicto: parece que lo resolviste en otro editor. <button class="mini-btn" data-cfw="asis">Marcar resuelto tal como está</button></div>` : ''}
    <div class="cf-top" id="cf-top"></div>
    <div class="cf-res"><div class="cf-ph"><b>Resultado</b><span class="mute">lo que Git unió solo ya está incluido; en los bloques puedes elegir o escribir</span><span class="grow"></span><span id="cf-chips"></span></div>
      <div class="cf-res-body" id="cf-res"></div></div>
    <div class="cf-foot">
      <button class="btn" data-cfn="-1">◀ Bloque anterior</button><button class="btn" data-cfn="1">Bloque siguiente ▶</button><span class="grow"></span>
      <button class="btn" data-cfw="ours">Usar todo el archivo de ${esc(L.ours.short)}</button><button class="btn" data-cfw="theirs">Usar todo el de ${esc(L.theirs.short)}</button>
      <button class="primary" id="cf-save" data-cfw="save">Guardar y marcar resuelto</button>
    </div></div>`;
  renderConflictResult();
  renderConflictTop();
}

const lineHTML = (lines, cls = '') => lines.map((l) => `<div class="${cls}">${esc(l) || ' '}</div>`).join('');

function renderConflictTop() {
  const h = S.diff, L = h.labels;
  const regs = h.parsed.regions;
  const blocks = regs.map((r, i) => [r, i]).filter(([r]) => r.type === 'conflict');
  if (!blocks.length) { $('#cf-top').innerHTML = '<div class="cf-note ok">Git pudo unir todo este archivo: revisa el resultado y guárdalo.</div>'; return; }
  const [r, idx] = blocks[h.cur];
  const before = regs[idx - 1] && regs[idx - 1].type === 'common' ? regs[idx - 1].lines.slice(-3) : [];
  const after = regs[idx + 1] && regs[idx + 1].type === 'common' ? regs[idx + 1].lines.slice(0, 3) : [];
  const pane = (side, cls, extra) => {
    const lab = h.labels[side];
    return `<div class="cf-pane"><div class="cf-ph"><span class="pill" style="background:${side === 'ours' ? '#3fb6f2' : '#f2a33f'}">${esc(lab.short)}</span><b>${esc(lab.role)}</b><span class="grow"></span><span class="mute cf-desc">${esc(lab.desc)}</span></div>
      <div class="cf-code">${lineHTML(before, 'ctx')}${r[side].length ? lineHTML(r[side], cls) : `<div class="${cls} empty">(nada: este lado quitó estas líneas)</div>`}${lineHTML(after, 'ctx')}</div>
      <div class="cf-acts"><button class="btn" data-cf="${side}">Usar el de ${esc(lab.short)}</button>${extra}</div></div>`;
  };
  $('#cf-top').innerHTML = `<div class="cf-blockcap">Bloque ${h.cur + 1} de ${blocks.length}</div><div class="cf-two">
    ${pane('ours', 'mine', '')}
    ${pane('theirs', 'theirs', `<button class="btn" data-cf="ours-theirs">Ambos (${esc(L.ours.short)} primero)</button><button class="btn" data-cf="theirs-ours">Ambos (${esc(L.theirs.short)} primero)</button><button class="btn" data-cf="none">Ninguno</button>`)}
  </div>${r.base.length ? `<details class="cf-base"><summary>Cómo era antes de los dos cambios</summary><div class="cf-code">${lineHTML(r.base, 'base')}</div></details>` : ''}`;
  $('#cf-res').querySelectorAll('.cf-block').forEach((el) => el.classList.toggle('cur', +el.dataset.k === h.cur));
}

function renderConflictResult() {
  const h = S.diff;
  let k = 0;
  $('#cf-res').innerHTML = h.parsed.regions.map((r) => {
    if (r.type === 'common') {
      const ls = r.lines;
      if (ls.length > 10) return `<div class="cf-common">${lineHTML(ls.slice(0, 3))}<div class="cf-fold">… ${ls.length - 6} líneas iguales …</div>${lineHTML(ls.slice(-3))}</div>`;
      return `<div class="cf-common">${lineHTML(ls)}</div>`;
    }
    const i = k++;
    const res = h.res[i];
    return `<div class="cf-block ${res ? 'done' : 'pending'} ${i === h.cur ? 'cur' : ''}" data-k="${i}"><div class="cf-block-tag">${res ? (res.edited ? 'editado a mano' : '✓ resuelto') : 'pendiente: elige una opción arriba o escribe aquí'}</div>
      <textarea class="cf-ta" data-k="${i}" spellcheck="false" rows="${Math.max(1, res ? res.lines.length : 1)}" placeholder="‹ bloque ${i + 1} sin resolver ›">${res ? esc(res.lines.join('\n')) : ''}</textarea></div>`;
  }).join('');
  updateConflictStatus();
}

function updateConflictStatus() {
  const h = S.diff;
  const n = h.parsed.count, done = h.res.filter(Boolean).length;
  $('#cf-chips').innerHTML = `<span class="db-chip ${done === n ? 'g' : 'y'}">${done} de ${n} resuelto${n === 1 ? '' : 's'}</span>`;
  const save = $('#cf-save');
  if (save) { save.disabled = done < n; save.title = done < n ? 'Resuelve todos los bloques primero' : ''; }
  conflictHeader();
}

async function resolveBlock(how) {
  const h = S.diff;
  const blocks = h.parsed.regions.filter((r) => r.type === 'conflict');
  const prev = h.res[h.cur];
  if (prev && prev.edited && !await confirmBox('Reemplazar el bloque', 'Editaste este bloque a mano. ¿Reemplazar tu texto por la opción elegida?', 'Reemplazar')) return;
  h.res[h.cur] = { lines: Conflict.choose(how, blocks[h.cur]), how, edited: false };
  const next = h.res.findIndex((x, i) => !x && i > h.cur);
  const anyPending = h.res.findIndex((x) => !x);
  if (next !== -1) h.cur = next; else if (anyPending !== -1) h.cur = anyPending;
  renderConflictResult();
  renderConflictTop();
}

async function finishConflictFile(how) {
  const h = S.diff, L = h.labels, path = h.path;
  let ok = true;
  if (how === 'save' || how === 'asis') {
    const content = how === 'asis' ? h.data.working : Conflict.build(h.parsed, h.res);
    if (content === null) { toast('Faltan bloques por resolver.', 'error'); return; }
    if (Conflict.hasMarkers(content) && !await confirmBox('Quedan marcas de conflicto', 'El resultado todavía tiene líneas <<<<<<< o >>>>>>>. ¿Guardarlo así de todos modos?', 'Guardar así')) return;
    const w = await bridge.conflictWrite(path, content);
    learnLog(['resolve-conflict', path], w.ok);
    if (!w.ok) { toast(w.error || 'No pude guardar el archivo.', 'error'); return; }
    ok = (await op('Marcando resuelto…', ['add', '--', path], { refresh: false })).ok;
  } else if (how === 'ours' || how === 'theirs') {
    const side = L[how];
    if (h.parsed && !await confirmBox('Usar el archivo completo', `Todo «${path}» quedará como en «${side.short}», y se descartan los cambios del otro lado en este archivo.`, 'Usar este')) return;
    ok = (await op('Resolviendo…', ['checkout', `--${how}`, '--', path], { refresh: false })).ok && (await op('Marcando resuelto…', ['add', '--', path], { refresh: false })).ok;
  } else if (how === 'delete') {
    if (!await confirmBox('Borrar el archivo', `«${path}» se borrará como parte de esta operación.`, 'Borrar', true)) return;
    ok = (await op('Resolviendo…', ['rm', '-q', '--', path], { refresh: false })).ok;
  }
  await loadAll();
  if (!ok) return;
  const left = conflictFiles();
  if (left.length) { toast(`«${path}» resuelto. Quedan ${left.length} archivo${left.length === 1 ? '' : 's'} con conflicto.`, 'ok'); openConflict(left[0]); return; }
  closeDiff();
  select('WIP');
  const st = S.repoState;
  toast(st === 'merge' ? 'No quedan conflictos. Haz commit para terminar el merge (puedes dejar el mensaje vacío para usar el de Git).'
    : st ? 'No quedan conflictos. Pulsa Continuar en la barra amarilla para seguir.' : 'No quedan conflictos. Los archivos quedaron preparados.', 'ok', 8000);
}

$('#dv-body').addEventListener('click', (e) => {
  const h = S.diff;
  if (!h || h.kind !== 'conflict') return;
  const t = e.target.dataset || {};
  if (t.cf) { resolveBlock(t.cf); return; }
  if (t.cfn) {
    const n = h.parsed.count;
    h.cur = (h.cur + +t.cfn + n) % n;
    renderConflictTop();
    const el = $('#cf-res').querySelector(`.cf-block[data-k="${h.cur}"]`);
    if (el) el.scrollIntoView({ block: 'nearest' });
    return;
  }
  if (t.cfw && !e.target.disabled) finishConflictFile(t.cfw);
});
$('#dv-body').addEventListener('focusin', (e) => {
  const h = S.diff;
  if (!h || h.kind !== 'conflict' || !e.target.classList.contains('cf-ta')) return;
  const k = +e.target.dataset.k;
  if (k !== h.cur) { h.cur = k; renderConflictTop(); }
});
$('#dv-body').addEventListener('input', (e) => {
  const h = S.diff;
  if (!h || h.kind !== 'conflict' || !e.target.classList.contains('cf-ta')) return;
  const k = +e.target.dataset.k;
  const v = e.target.value;
  h.res[k] = { lines: v === '' ? [] : v.split('\n'), how: 'manual', edited: true };
  e.target.rows = Math.max(1, v.split('\n').length);
  const blk = e.target.closest('.cf-block');
  blk.classList.remove('pending'); blk.classList.add('done');
  blk.querySelector('.cf-block-tag').textContent = 'editado a mano';
  updateConflictStatus();
});
$('#dv-actions').addEventListener('click', (e) => {
  const f = e.target.dataset && e.target.dataset.cfile;
  if (f && S.diff && S.diff.kind === 'conflict' && f !== S.diff.path) openConflict(f);
});

// ============================================================ historial de un archivo
const HIST_VIEWS = { changes: 'Cambios', file: 'Archivo completo', blame: 'Quién cambió cada línea' };
const HIST_MAX_LINES = 6000;

async function openHistory(path, atHash = null) {
  const spec = { kind: 'history', path, list: [], sel: 0, view: localStorage.getItem('histView') || 'changes', vsCurrent: false };
  S.diff = spec;
  $('#dv-path').textContent = path;
  $('#dv-sub').textContent = 'Cargando historial…';
  $('#dv-actions').innerHTML = '';
  $('#dv-body').innerHTML = '<div class="dv-msg">Cargando…</div>';
  $('#diff-view').hidden = false;
  const args = ['log', '--follow', '-M', `--format=${History.LOG_FORMAT}`, '--numstat', '-z', '--', path];
  const r = await bridge.git(args);
  learnLog(['log', '--follow', '--', path], r.ok);
  if (S.diff !== spec) return;
  spec.list = History.parseLog(r.stdout);
  if (!spec.list.length) { $('#dv-sub').textContent = ''; $('#dv-body').innerHTML = '<div class="dv-msg">Este archivo todavía no tiene commits.</div>'; return; }
  const i = atHash ? spec.list.findIndex((c) => c.hash === atHash) : -1;
  spec.sel = i === -1 ? 0 : i;
  renderHistory();
}

function renderHistory() {
  const h = S.diff;
  const list = h.list, n = list.length, c = list[h.sel];
  const people = new Set(list.map((x) => x.email || x.author)).size;
  $('#dv-path').textContent = h.path;
  $('#dv-sub').textContent = `${n} versi${n === 1 ? 'ón' : 'ones'} · ${people} persona${people === 1 ? '' : 's'}${list.some((x) => x.renamed) ? ' · sigue renombres' : ''}`;
  const canRestore = c.path === h.path && h.sel > 0;
  $('#dv-actions').innerHTML =
    `<div class="seg hv-seg">${Object.entries(HIST_VIEWS).map(([k, l]) => `<button data-hv="${k}" class="${!h.vsCurrent && h.view === k ? 'on' : ''}">${l}</button>`).join('')}</div>` +
    `<button class="mini-btn ${h.vsCurrent ? 'on' : ''}" data-hact="vs" title="Diferencias entre esta versión y tu archivo actual">Comparar con la actual</button>` +
    `<button class="mini-btn" data-hact="restore" ${canRestore ? '' : 'disabled'} title="${canRestore ? 'Traer esta versión a tu archivo como un cambio sin commit' : h.sel === 0 ? 'Es la versión más reciente' : 'El archivo tenía otro nombre en esta versión'}">Restaurar esta versión…</button>` +
    `<button class="mini-btn" data-hact="goto" title="Seleccionar este commit en el grafo">Ir al commit</button>`;
  $('#dv-mode').style.display = h.vsCurrent || h.view === 'changes' ? '' : 'none';
  $('#dv-mode').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.mode === S.diffMode));
  const events = list.map((x, i) => {
    const tag = x.created ? ' · <span class="hv-tag cr">creado</span>' : x.renamed ? ` · <span class="hv-tag rn" title="Antes: ${esc(x.oldPath)}">renombrado</span>` : '';
    const stat = x.binary ? '<span class="mute">bin</span>' : `${x.adds ? `<span class="add-c">+${x.adds}</span>` : ''} ${x.dels ? `<span class="del-c">−${x.dels}</span>` : ''}`;
    return `<div class="hv-ev ${i === h.sel ? 'sel' : ''}" data-hi="${i}">${avatar(x.author, x.email)}<div class="hv-txt"><div class="hv-subj">${esc(x.subject)}</div><div class="hv-meta">${esc(x.author)} · ${esc(Dashboard.ago(x.time))}${tag}</div></div><span class="hv-stat">${stat}</span></div>`;
  }).join('');
  $('#dv-body').innerHTML = `<div class="hv">
    <div class="hv-tl">
      <div class="hv-slider"><span class="mute">antes</span><input type="range" id="hv-range" min="0" max="${n - 1}" step="1" value="${n - 1 - h.sel}" ${n < 2 ? 'disabled' : ''}><span class="mute">ahora</span></div>
      <div class="hv-list">${events}</div>
    </div>
    <div class="hv-main"><div class="hv-cap" id="hv-cap"></div><div id="hv-content"><div class="dv-msg">Cargando…</div></div></div>
  </div>`;
  const selEl = $('#dv-body').querySelector('.hv-ev.sel');
  if (selEl) selEl.scrollIntoView({ block: 'nearest' });
  loadHistoryContent();
}

function historySelect(i) {
  if (!S.diff || S.diff.kind !== 'history' || i === S.diff.sel) return;
  S.diff.sel = i;
  renderHistory();
}

async function loadHistoryContent() {
  const h = S.diff;
  if (!h || h.kind !== 'history') return;
  const c = h.list[h.sel];
  const token = (h.token = (h.token || 0) + 1);
  const cap = $('#hv-cap'), box = $('#hv-content');
  const label = h.vsCurrent ? `Diferencias entre <b>${esc(c.subject)}</b> (${shortSha(c.hash)}) y tu archivo actual`
    : h.view === 'changes' ? `Qué cambió en <b>${esc(c.subject)}</b> (${shortSha(c.hash)})${c.renamed ? ` · renombrado desde <code>${esc(c.oldPath)}</code>` : ''}`
    : h.view === 'file' ? `El archivo como estaba en <b>${esc(c.subject)}</b> (${shortSha(c.hash)})`
    : `Quién escribió cada línea, en la versión de <b>${esc(c.subject)}</b> (${shortSha(c.hash)})`;
  cap.innerHTML = label;
  let html = '';
  if (h.vsCurrent || h.view === 'changes') {
    let args;
    if (h.vsCurrent) args = ['diff', '-M', c.hash, '--', ...(c.path !== h.path ? [c.path, h.path] : [h.path])];
    else if (c.parents[0]) args = ['diff', '-M', c.parents[0], c.hash, '--', ...(c.oldPath && c.renamed ? [c.oldPath, c.path] : [c.path])];
    else args = ['show', '--format=', '-M', c.hash, '--', c.path];
    const r = await bridge.git(args);
    if (token !== h.token) return;
    const d = Diff.parseDiff(r.stdout);
    if (d.binary) html = '<div class="dv-msg">Archivo binario: no se puede mostrar la diferencia.</div>';
    else if (!d.hunks.length) html = `<div class="dv-msg">${h.vsCurrent ? 'Tu archivo actual es igual a esta versión.' : c.renamed ? 'Solo se cambió el nombre o la carpeta; el contenido es el mismo.' : 'Sin cambios de contenido en este commit.'}</div>`;
    else html = S.diffMode === 'split' ? Diff.renderSplit(d) : Diff.renderUnified(d);
  } else if (h.view === 'file') {
    const r = await bridge.git(['show', `${c.hash}:${c.path}`]);
    if (token !== h.token) return;
    if (!r.ok) html = `<div class="dv-msg">${esc(cleanErr(r.stderr))}</div>`;
    else if (r.stdout.includes('\0')) html = '<div class="dv-msg">Archivo binario.</div>';
    else {
      const lines = r.stdout.replace(/\n$/, '').split('\n');
      html = `<table class="diff unified hv-file"><colgroup><col class="ln"><col></colgroup>${lines.slice(0, HIST_MAX_LINES).map((t, i) => `<tr><td class="ln">${i + 1}</td><td class="code">${esc(t)}</td></tr>`).join('')}</table>` +
        (lines.length > HIST_MAX_LINES ? `<div class="dv-msg">Se muestran las primeras ${HIST_MAX_LINES} líneas.</div>` : '');
    }
  } else {
    const r = await bridge.git(['blame', '--porcelain', c.hash, '--', c.path]);
    learnLog(['blame', shortSha(c.hash), '--', c.path], r.ok);
    if (token !== h.token) return;
    if (!r.ok) html = `<div class="dv-msg">${esc(cleanErr(r.stderr))}</div>`;
    else {
      const b = History.parseBlame(r.stdout);
      const age = History.ageScale(b.lines);
      let prev = null;
      html = `<div class="hv-blame">${b.lines.slice(0, HIST_MAX_LINES).map((l) => {
        const a = age(l.time);
        const band = `hsl(32 85% ${Math.round(20 + a * 38)}%)`;
        const first = l.hash !== prev;
        prev = l.hash;
        return `<div class="hb-row ${l.hash === c.hash ? 'hl' : ''} ${first ? 'first' : ''}">
          <span class="hb-who" data-bh="${l.hash}" style="border-left-color:${band}" title="${esc(l.author)} · ${esc(fmtDate(l.time / 1000))}\n${esc(l.summary)}">${first ? `${esc(History.shortName(l.author))} · ${esc(Dashboard.ago(l.time))}` : ''}</span>
          <span class="hb-num">${l.lineNo}</span><span class="hb-src">${esc(l.text)}</span></div>`;
      }).join('')}</div>`;
    }
  }
  box.innerHTML = html;
}

$('#dv-actions').addEventListener('click', async (e) => {
  const h = S.diff;
  if (!h || h.kind !== 'history') return;
  const v = e.target.dataset.hv, a = e.target.dataset.hact;
  if (v) { h.view = v; h.vsCurrent = false; localStorage.setItem('histView', v); renderHistory(); return; }
  if (a === 'vs') { h.vsCurrent = !h.vsCurrent; renderHistory(); return; }
  const c = h.list[h.sel];
  if (a === 'goto') {
    if (S.indexByHash.has(c.hash)) select(c.hash, true);
    else toast('Ese commit no está cargado en el grafo (desplázate para cargar más).');
    return;
  }
  if (a === 'restore' && !e.target.disabled) {
    const dirty = [...S.status.staged, ...S.status.unstaged].some((f) => f.path === h.path);
    const ok = await confirmBox('Restaurar versión', `«${h.path}» quedará como estaba en «${c.subject}» (${shortSha(c.hash)}), como un cambio sin commit.${dirty ? '\n\nOjo: el archivo tiene cambios sin commit, y esos cambios se reemplazarán.' : '\n\nSi te arrepientes, solo descarta ese cambio.'}`, 'Restaurar', dirty);
    if (!ok) return;
    const r = await op('Restaurando…', ['restore', `--source=${c.hash}`, '--', h.path], { quiet: true });
    if (r.ok) toast(`«${h.path}» restaurado a la versión de ${shortSha(c.hash)}.`, 'ok');
    else toast(cleanErr(r.stderr), 'error');
  }
});
$('#dv-body').addEventListener('click', (e) => {
  if (!S.diff || S.diff.kind !== 'history') return;
  const ev = e.target.closest('.hv-ev');
  if (ev) { historySelect(+ev.dataset.hi); return; }
  const who = e.target.closest('[data-bh]');
  if (who) {
    const i = S.diff.list.findIndex((x) => x.hash === who.dataset.bh);
    if (i !== -1) { S.diff.view = 'changes'; S.diff.vsCurrent = false; historySelect(i); if (S.diff.sel === i) renderHistory(); }
  }
});
$('#dv-body').addEventListener('input', (e) => {
  if (e.target.id !== 'hv-range' || !S.diff || S.diff.kind !== 'history') return;
  historySelect(S.diff.list.length - 1 - +e.target.value);
});

function closeDiff() {
  $('#dv-mode').style.display = '';
  S.diff = null;
  $('#diff-view').hidden = true;
  const det = document.getElementById('detail');
  if (det) det.querySelectorAll('.file.active').forEach((x) => x.classList.remove('active'));
}
$('#dv-close').onclick = closeDiff;
$('#dv-mode').addEventListener('click', (e) => {
  const m = e.target.dataset.mode;
  if (!m) return;
  S.diffMode = m;
  localStorage.setItem('diffMode', m);
  if (S.diff && S.diff.kind === 'history') { $('#dv-mode').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.mode === m)); loadHistoryContent(); return; }
  renderDiff();
});
$('#dv-actions').addEventListener('click', async (e) => {
  const a = e.target.dataset.dv;
  if (!a || !S.diff) return;
  const f = S.diff.file;
  if (a === 'stage') { await op('Preparando…', ['add', '--', f.path]); closeDiff(); }
  if (a === 'unstage') { await unstage([f.path, ...(f.orig ? [f.orig] : [])]); closeDiff(); }
  if (a === 'discard') discardFile(f);
  if (a === 'reveal') bridge.reveal(f.path);
  if (a === 'history') openHistory(f.path, S.diff.kind === 'commit' ? S.diff.hash : null);
});

// ============================================================ acciones git
async function checkoutBranch(name) {
  if (name === S.headBranch) return;
  const r = await op(`Checkout ${name}…`, ['checkout', name], { quiet: true });
  if (!r.ok) toast(cleanErr(r.stderr) + '\n\nSugerencia: haz commit o stash de tus cambios antes de cambiar de rama.', 'error');
  else { toast(`Ahora en «${name}»`, 'ok'); select(S.indexByHash.has('WIP') ? 'WIP' : S.headHash, true); }
}
async function checkoutRemote(full) {
  const local = full.split('/').slice(1).join('/');
  if (S.branches.some((b) => b.name === local)) return checkoutBranch(local);
  const r = await op(`Checkout ${local}…`, ['checkout', '--track', full]);
  if (r.ok) toast(`Rama local «${local}» creada siguiendo a ${full}`, 'ok');
}
async function checkoutCommit(ref) {
  if (!await confirmBox('Checkout desacoplado', `HEAD quedará apuntando a ${/^[0-9a-f]{40}$/.test(ref) ? shortSha(ref) : ref} sin rama. Para guardar trabajo nuevo aquí, crea una rama después.`)) return;
  op('Checkout…', ['checkout', '--detach', ref]);
}
async function createBranch(at) {
  if (!S.headHash && !at) { toast('Haz un primer commit antes de crear ramas.', 'error'); return; }
  const v = await modal({
    title: 'Nueva rama',
    message: at && at !== S.headHash ? `Desde: ${/^[0-9a-f]{40}$/.test(at) ? shortSha(at) : at}` : `Desde: ${S.headBranch || 'HEAD'}`,
    fields: [{ name: 'name', label: 'Nombre', placeholder: 'feature/mi-cambio', required: true }, { name: 'co', label: 'Cambiar a la nueva rama', type: 'checkbox', value: true }],
    ok: 'Crear rama',
  });
  if (!v) return;
  const name = v.name.trim().replace(/\s+/g, '-');
  const args = v.co ? ['checkout', '-b', name, ...(at ? [at] : [])] : ['branch', name, ...(at ? [at] : [])];
  const r = await op('Creando rama…', args);
  if (r.ok) toast(`Rama «${name}» creada`, 'ok');
}
async function createTag(at) {
  const v = await modal({
    title: 'Nuevo tag', message: `En ${shortSha(at)}`,
    fields: [{ name: 'name', label: 'Nombre', placeholder: 'v1.0.0', required: true }, { name: 'msg', label: 'Mensaje (opcional → tag anotado)', type: 'textarea' }, { name: 'push', label: 'Hacer push del tag al remoto', type: 'checkbox', value: false }],
    ok: 'Crear tag',
  });
  if (!v) return;
  const name = v.name.trim();
  const args = v.msg.trim() ? ['tag', '-a', name, '-m', v.msg.trim(), at] : ['tag', name, at];
  const r = await op('Creando tag…', args);
  if (r.ok && v.push) pushTag(name);
  else if (r.ok) toast(`Tag «${name}» creado`, 'ok');
}
async function pushTag(name) {
  const remote = await pickRemote();
  if (remote) op('Push del tag…', ['push', remote, `refs/tags/${name}`], { ok: `Tag «${name}» enviado a ${remote}` });
}
async function renameBranch(name) {
  const v = await modal({ title: 'Renombrar rama', fields: [{ name: 'name', label: 'Nuevo nombre', value: name, required: true }], ok: 'Renombrar' });
  if (v && v.name.trim() !== name) op('Renombrando…', ['branch', '-m', name, v.name.trim()]);
}
async function deleteBranch(name) {
  if (!await confirmBox('Eliminar rama', `¿Eliminar la rama local «${name}»?`, 'Eliminar', true)) return;
  const r = await op('Eliminando…', ['branch', '-d', name], { quiet: true });
  if (r.ok) { toast(`Rama «${name}» eliminada`, 'ok'); return; }
  if (/not fully merged/.test(r.stderr)) {
    if (await confirmBox('La rama no está fusionada', `«${name}» tiene commits que no están en ninguna otra rama. Si la eliminas, podrías perderlos.`, 'Eliminar de todos modos', true)) op('Eliminando…', ['branch', '-D', name]);
  } else toast(cleanErr(r.stderr), 'error');
}
async function deleteRemoteBranch(full) {
  const [remote, ...rest] = full.split('/');
  const branch = rest.join('/');
  if (await confirmBox('Eliminar rama remota', `Se eliminará «${branch}» en el servidor «${remote}». Afecta a todo el equipo.`, 'Eliminar en remoto', true)) {
    op('Eliminando en remoto…', ['push', remote, '--delete', branch], { ok: `Rama remota ${full} eliminada` });
  }
}
async function mergeRef(ref) {
  const v = await previewOperation({ kind: 'merge', ref });
  if (!v) return;
  const args = ['merge', '--no-edit'];
  if (v.squash) args.push('--squash'); else if (v.noff) args.push('--no-ff');
  args.push(ref);
  const r = await op('Merge…', args, { quiet: true });
  if (r.ok) toast(v.squash ? 'Cambios aplastados y preparados: escribe el mensaje y haz commit.' : `«${ref}» fusionada en «${S.headBranch}»`, 'ok');
  else if (/CONFLICT|conflict/.test(r.stdout + r.stderr)) { conflictToast('El merge'); openFirstConflict(); }
  else toast(cleanErr(r.stderr || r.stdout), 'error');
}
async function rebaseOnto(ref) {
  if (!await previewOperation({ kind: 'rebase', ref })) return;
  const r = await op('Rebase…', ['rebase', ref], { quiet: true });
  if (r.ok) toast('Rebase completado', 'ok');
  else if (S.repoState === 'rebase') { conflictToast('El rebase'); openFirstConflict(); }
  else toast(cleanErr(r.stderr || r.stdout), 'error');
}
async function cherryPick(c) {
  const args = ['cherry-pick', ...(c.parents.length > 1 ? ['-m', '1'] : []), c.hash];
  const r = await op('Cherry-pick…', args, { quiet: true });
  if (r.ok) toast('Cherry-pick aplicado', 'ok');
  else if (S.repoState) { conflictToast('El cherry-pick'); openFirstConflict(); }
  else toast(cleanErr(r.stderr || r.stdout), 'error');
}
async function revertCommit(c) {
  if (!await confirmBox('Revertir commit', `Se creará un commit nuevo que deshace «${c.subject}».`, 'Revertir')) return;
  const r = await op('Revert…', ['revert', '--no-edit', ...(c.parents.length > 1 ? ['-m', '1'] : []), c.hash], { quiet: true });
  if (r.ok) toast('Commit revertido', 'ok');
  else if (S.repoState) { conflictToast('El revert'); openFirstConflict(); }
  else toast(cleanErr(r.stderr || r.stdout), 'error');
}
async function resetTo(hash, mode) {
  if (!await previewOperation({ kind: 'reset', ref: hash, mode })) return;
  op('Reset…', ['reset', `--${mode}`, hash], { ok: `Reset ${mode} a ${shortSha(hash)}` });
}

// ============================================================ vista previa de merge / rebase / reset
const PV_ROW = 24, PV_LANE = 14, PV_PAD = 8, PV_LANES = 8, PV_MAX = 14;
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

async function gatherPreview(ref) {
  const rev = async (r) => { const x = await bridge.git(['rev-parse', '--verify', '-q', r + '^{commit}']); return x.ok ? x.stdout.trim() : null; };
  const head = S.headHash, target = await rev(ref);
  if (!head || !target) return null;
  const mb = await bridge.git(['merge-base', head, target]);
  const base = mb.ok ? mb.stdout.trim() : null;
  const logArgs = ['log', '--topo-order', `--max-count=${PV_MAX}`, '--format=%H%x1f%P%x1f%s', head, target];
  if (base) {
    const bp = await bridge.git(['rev-parse', base + '^@']);
    const parents = bp.ok ? bp.stdout.split('\n').filter(Boolean) : [];
    if (parents.length) logArgs.push('--not', ...parents);
  }
  const [logR, aheadR, behindR, ownR] = await Promise.all([
    bridge.git(logArgs),
    bridge.git(['rev-list', '--count', `${target}..${head}`]),
    bridge.git(['rev-list', '--count', `${head}..${target}`]),
    bridge.git(['rev-list', '--topo-order', '--no-merges', `${target}..${head}`]),
  ]);
  const commits = logR.stdout.split('\n').filter(Boolean).map((l) => {
    const [hash, parents, subject] = l.split('\x1f');
    return { hash, parents: parents ? parents.split(' ') : [], subject: subject || '' };
  });
  const labels = new Map();
  for (const c of commits) {
    const refs = (S.refsByHash.get(c.hash) || []).map((r) => ({ name: r.name, type: r.type, current: !!r.current }));
    if (refs.length) labels.set(c.hash, refs);
  }
  const ahead = +aheadR.stdout.trim() || 0, behind = +behindR.stdout.trim() || 0;
  return {
    head, target, base, commits, labels, ahead, behind,
    own: ownR.stdout.split('\n').filter(Boolean),
    truncated: ahead + behind + 1 > commits.length,
  };
}

function miniGraphHTML(list, id) {
  const layout = Graph.computeLayout(list);
  const lanes = Math.min(layout.maxLanes, PV_LANES);
  const w = PV_PAD * 2 + lanes * PV_LANE;
  const rows = list.map((c) => {
    const pills = c.labels.map((l) => {
      const cls = l.type === 'tag' ? 'tag' : l.type === 'remote' ? 'remote' : (l.current ? 'current' : '');
      const color = l.type === 'tag' ? '' : `style="background:${COLORS[layout.rows[list.indexOf(c)].col % COLORS.length]}"`;
      return `<span class="pill ${cls} ${l.moved ? 'moved' : ''}" ${color}>${l.type === 'tag' ? '🏷 ' : l.type === 'remote' ? '☁ ' : ''}${esc(l.name)}</span>`;
    }).join('');
    return `<div class="mg-row ${c.ghost ? 'ghost' : ''} ${c.isNew ? 'new' : ''}" style="padding-left:${w}px">${pills}<span class="subj">${esc(c.subject)}</span>${c.isNew ? '<span class="mg-badge">nuevo</span>' : ''}${c.ghost ? '<span class="mg-badge gh">fuera de la rama</span>' : ''}</div>`;
  }).join('');
  return { html: `<div class="mg" id="${id}" style="height:${list.length * PV_ROW}px"><canvas></canvas>${rows}</div>`, layout, w };
}

function drawMiniGraph(id, list, layout, w) {
  const el = document.getElementById(id);
  if (!el) return;
  const cv = el.querySelector('canvas');
  const h = list.length * PV_ROW, dpr = window.devicePixelRatio || 1;
  cv.style.width = w + 'px'; cv.style.height = h + 'px';
  cv.width = Math.ceil(w * dpr); cv.height = Math.ceil(h * dpr);
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const head = list.find((c) => c.labels.some((l) => l.current));
  Graph.drawGraph(ctx, layout, list, 0, list.length, { rowH: PV_ROW, laneW: PV_LANE, pad: PV_PAD, colors: COLORS, maxLanes: PV_LANES, headHash: head ? head.hash : null });
}

// Describe la operación según los datos y las opciones elegidas
function describePreview(o, d, opts) {
  const h = S.headBranch, t = o.ref.length === 40 ? shortSha(o.ref) : o.ref;
  const warn = [];
  let kind = 'none', text = '', disabled = false;
  if (o.kind === 'merge') {
    if (d.behind === 0) { text = `«${t}» ya está incluida en «${h}». No hay nada que fusionar.`; disabled = true; }
    else if (opts.squash) { kind = 'squash'; text = `Los cambios de ${plural(d.behind, 'commit', 'commits')} de «${t}» quedarán preparados en «${h}» como un solo cambio, sin commit todavía. El grafo no cambia hasta que hagas el commit.`; }
    else if (d.ahead === 0 && !opts.noff) { kind = 'ff'; text = `«${h}» no tiene commits propios, así que solo avanza ${plural(d.behind, 'commit', 'commits')} hasta «${t}» (fast-forward). No se crea commit de merge.`; }
    else { kind = 'merge'; text = `Se crea un commit de merge que une ${plural(d.behind, 'commit', 'commits')} de «${t}» con ${d.ahead ? plural(d.ahead, 'commit propio', 'commits propios') + ' de' : ''} «${h}».`; }
    if (!disabled && d.conflicts && d.conflicts.length) warn.push({ level: 'hi', text: `Habrá conflictos en: ${d.conflicts.slice(0, 6).join(', ')}${d.conflicts.length > 6 ? ` y ${d.conflicts.length - 6} más` : ''}. Tendrás que resolverlos antes de terminar el merge.` });
    else if (!disabled && d.conflicts) warn.push({ level: 'ok', text: 'Sin conflictos: Git puede fusionar todo automáticamente.' });
  } else if (o.kind === 'rebase') {
    if (d.behind === 0) { text = `«${h}» ya está encima de «${t}». No hay nada que hacer.`; disabled = true; }
    else if (d.own.length === 0) { kind = 'ff'; text = `«${h}» no tiene commits propios: solo avanza ${plural(d.behind, 'commit', 'commits')} hasta «${t}».`; }
    else {
      kind = 'rebase';
      text = `${plural(d.own.length, 'commit', 'commits')} de «${h}» se reescriben encima de «${t}», que trae ${plural(d.behind, 'commit nuevo', 'commits nuevos')}. Los commits reescritos tendrán identificadores nuevos.`;
      if (d.pushed) warn.push({ level: 'hi', text: `${plural(d.pushed, 'de estos commits ya está', 'de estos commits ya están')} en el servidor. Después del rebase tendrás que hacer push forzado, y quien haya descargado esa rama tendrá problemas. Si la rama es compartida, mejor usa merge.` });
      if (d.conflicts && d.conflicts.length) warn.push({ level: 'mid', text: `Es probable que haya conflictos en: ${d.conflicts.slice(0, 6).join(', ')}. El rebase se detendrá en cada commit que choque.` });
    }
  } else if (o.kind === 'reset') {
    kind = 'reset';
    const leaving = d.ahead, gaining = d.behind;
    const mode = { soft: 'quedan preparados (staged)', mixed: 'quedan en tus archivos sin preparar', hard: 'se BORRAN' }[o.mode];
    text = `«${h || 'HEAD'}» pasa a apuntar a ${t}.`;
    if (leaving) text += ` ${plural(leaving, 'commit sale', 'commits salen')} de la rama, y sus cambios ${mode}.`;
    if (gaining) text += ` La rama también gana ${plural(gaining, 'commit', 'commits')} que antes no tenía.`;
    if (!leaving && !gaining) text += ' La rama ya está ahí; solo cambia el estado de tus archivos.';
    if (d.orphans) warn.push({ level: 'hi', text: `${plural(d.orphans, 'commit no está', 'commits no están')} en ninguna otra rama ni tag. Después del reset solo se podrán recuperar con el reflog.` });
    if (o.mode === 'hard' && d.dirty) warn.push({ level: 'hi', text: `Se perderán los cambios sin commit de ${plural(d.dirty, 'archivo', 'archivos')}. Esto no se puede deshacer.` });
    if (d.pushed && leaving) warn.push({ level: 'mid', text: 'Algunos de los commits que salen ya están en el servidor. Si haces push después, tendrá que ser forzado.' });
  }
  if (d.truncated) warn.push({ level: 'info', text: `Se muestran los ${PV_MAX} commits más recientes involucrados.` });
  return { kind, text, warn, disabled };
}

async function previewOperation(o) {
  if (S.repoState) { toast('Termina o aborta primero la operación en curso.', 'error'); return null; }
  setBusy('Preparando vista previa…');
  let d;
  try {
    d = await gatherPreview(o.ref);
    if (d) {
      const cur = S.branches.find((b) => b.current);
      if (o.kind !== 'reset') {
        const mt = await bridge.git(['merge-tree', '--write-tree', '--name-only', '--no-messages', d.head, d.target]);
        d.conflicts = mt.code === 0 ? [] : mt.code === 1 ? mt.stdout.split('\n').slice(1).filter(Boolean) : null;
      }
      if (cur && cur.upstream) {
        const up = await bridge.git(['rev-list', '--count', `${d.target}..${d.head}`, '--not', cur.upstream]);
        const notPushed = up.ok ? +up.stdout.trim() : d.ahead;
        d.pushed = Math.max(0, (o.kind === 'rebase' ? d.own.length : d.ahead) - notPushed);
      }
      if (o.kind === 'reset') {
        // Commits que solo están en esta rama: al moverla quedarían sin ninguna referencia
        const orphanArgs = ['rev-list', d.head, '--not', d.target];
        if (S.headBranch) orphanArgs.push(`--exclude=${S.headBranch}`);
        orphanArgs.push('--branches', '--remotes', '--tags');
        const orf = await bridge.git(orphanArgs);
        d.orphanSet = new Set(orf.ok ? orf.stdout.split('\n').filter(Boolean) : []);
        d.orphans = d.orphanSet.size;
        d.dirty = S.status.staged.length + S.status.unstaged.filter((f) => !f.untracked).length;
      }
    }
  } finally { setBusy(null); }
  if (!d) { toast('No se pudo preparar la vista previa.', 'error'); return null; }

  const titles = { merge: `Merge de «${o.ref}» en «${S.headBranch}»`, rebase: `Rebase de «${S.headBranch}» sobre «${o.ref}»`, reset: `Reset ${o.mode} de «${S.headBranch || 'HEAD'}» a ${shortSha(o.ref)}` };
  const opts = { noff: false, squash: false };

  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'modal-back';
    const render = () => {
      const desc = describePreview(o, d, opts);
      const sc = Preview.scenario({
        kind: desc.kind === 'ff' && o.kind === 'rebase' ? 'ff' : desc.kind,
        commits: d.commits, labels: d.labels, head: d.head, target: d.target,
        headName: S.headBranch, targetName: o.ref, own: d.own, orphans: d.orphanSet,
      });
      const b = miniGraphHTML(sc.before, 'pv-before'), a = miniGraphHTML(sc.after, 'pv-after');
      const warnHTML = desc.warn.map((w) => `<div class="pv-warn ${w.level}">${esc(w.text)}</div>`).join('');
      const optsHTML = o.kind === 'merge' && !desc.disabled ? `<div class="pv-opts">
          <label><input type="checkbox" data-o="noff" ${opts.noff ? 'checked' : ''} ${opts.squash ? 'disabled' : ''}> Crear siempre commit de merge (--no-ff)</label>
          <label><input type="checkbox" data-o="squash" ${opts.squash ? 'checked' : ''}> Squash: juntar todo en cambios preparados, sin commit</label></div>` : '';
      const cmd = o.kind === 'merge' ? Learn.format(['merge', ...(opts.squash ? ['--squash'] : opts.noff ? ['--no-ff'] : []), o.ref])
        : o.kind === 'rebase' ? Learn.format(['rebase', o.ref]) : Learn.format(['reset', `--${o.mode}`, shortSha(o.ref)]);
      back.innerHTML = `<div class="modal preview">
        <h3>${esc(titles[o.kind])}</h3>
        <p class="pv-text">${esc(desc.text)}</p>
        ${warnHTML}
        <div class="pv-cols">
          <div><div class="pv-cap">Ahora</div>${b.html}</div>
          <div><div class="pv-cap">Después</div>${a.html}</div>
        </div>
        ${optsHTML}
        <code class="learn-cmd pv-cmd">$ ${esc(cmd)}</code>
        <div class="btns"><button class="btn" data-r="0">Cancelar</button>
          <button class="primary ${o.kind === 'reset' && o.mode === 'hard' ? 'danger' : ''}" data-r="1" ${desc.disabled ? 'disabled' : ''}>${o.kind === 'merge' ? 'Hacer merge' : o.kind === 'rebase' ? 'Hacer rebase' : `Reset ${o.mode}`}</button></div>
      </div>`;
      requestAnimationFrame(() => { drawMiniGraph('pv-before', sc.before, b.layout, b.w); drawMiniGraph('pv-after', sc.after, a.layout, a.w); });
    };
    const close = (v) => { back.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(null); } };
    back.addEventListener('click', (e) => {
      if (e.target === back) close(null);
      const r = e.target.dataset && e.target.dataset.r;
      if (r === '0') close(null);
      if (r === '1' && !e.target.disabled) close({ ...opts });
    });
    back.addEventListener('change', (e) => {
      const k = e.target.dataset && e.target.dataset.o;
      if (!k) return;
      opts[k] = e.target.checked;
      if (k === 'squash' && opts.squash) opts.noff = false;
      render();
    });
    document.addEventListener('keydown', onKey, true);
    $('#modal-root').appendChild(back);
    render();
  });
}

const PROTECTED_BRANCHES = ['main', 'master', 'develop', 'dev'];
async function cleanupBranches() {
  if (!S.headBranch) { toast('Cambia a una rama (por ejemplo master) antes de limpiar.', 'error'); return; }
  if (S.remotes.length) {
    setBusy('Actualizando remotos…');
    await bridge.git(['fetch', '--all', '--prune', '--quiet']);
    setBusy(null);
    await loadAll();
  }
  const r = await bridge.git(['branch', '--merged', 'HEAD', '--format=%(refname:short)']);
  const merged = new Set(r.stdout.split('\n').filter(Boolean));
  const cands = S.branches.filter((b) => !b.current && !PROTECTED_BRANCHES.includes(b.name) &&
    (merged.has(b.name) || (b.track || '').includes('gone')));
  if (!cands.length) { toast(`No hay ramas locales fusionadas en «${S.headBranch}» ni borradas en el remoto.`, 'ok'); return; }
  const v = await modal({
    title: 'Limpiar ramas locales',
    message: `Las ramas marcadas se eliminarán de tu Mac (no del servidor). Los commits fusionados siguen en el historial de «${S.headBranch}».`,
    fields: cands.map((b, i) => ({
      name: 'b' + i, type: 'checkbox', value: merged.has(b.name),
      label: merged.has(b.name) ? `${b.name} — ya fusionada en ${S.headBranch}` : `${b.name} — borrada en el remoto, con commits que no están en ${S.headBranch}`,
    })),
    ok: 'Eliminar seleccionadas', danger: true,
  });
  if (!v) return;
  const chosen = cands.filter((_, i) => v['b' + i]);
  if (!chosen.length) return;
  setBusy('Eliminando ramas…');
  const errors = [];
  for (const b of chosen) {
    const bargs = ['branch', merged.has(b.name) ? '-d' : '-D', b.name];
    const res = await bridge.git(bargs);
    learnLog(bargs, res.ok);
    if (!res.ok) errors.push(`${b.name}: ${cleanErr(res.stderr)}`);
  }
  setBusy(null);
  await loadAll();
  const n = chosen.length - errors.length;
  if (n) toast(`${n} rama${n === 1 ? '' : 's'} eliminada${n === 1 ? '' : 's'}`, 'ok');
  if (errors.length) toast(errors.join('\n'), 'error');
}

async function pickRemote() {
  if (!S.remotes.length) { toast('Este repositorio no tiene remotos configurados.', 'error'); return null; }
  if (S.remotes.length === 1) return S.remotes[0];
  const v = await modal({ title: 'Elegir remoto', fields: [{ name: 'r', label: 'Remoto', type: 'select', options: S.remotes, value: S.remotes.includes('origin') ? 'origin' : S.remotes[0] }], ok: 'Continuar' });
  return v ? v.r : null;
}
async function fetchAll() {
  if (!S.remotes.length) { toast('No hay remotos configurados.', 'error'); return; }
  S.lastFetch = Date.now();
  op('Fetch…', ['fetch', '--all', '--prune', '--tags'], { ok: 'Fetch completado' });
}
async function pull() {
  if (!S.headBranch) { toast('HEAD está desacoplado: cambia a una rama para hacer pull.', 'error'); return; }
  const b = S.branches.find((x) => x.current);
  if (!b || !b.upstream) { toast(`«${S.headBranch}» no sigue a ninguna rama remota. Haz push primero para configurarla.`, 'error'); return; }
  const r = await op('Pull…', ['pull', '--no-rebase', '--no-edit'], { quiet: true });
  if (r.ok) toast(/Already up to date|Ya está actualizado/.test(r.stdout) ? 'Ya estás al día' : 'Pull completado', 'ok');
  else if (S.repoState === 'merge') { conflictToast('El pull'); openFirstConflict(); }
  else toast(cleanErr(r.stderr || r.stdout), 'error');
}
async function pushBranch(name) {
  const b = S.branches.find((x) => x.name === name);
  if (b && b.upstream && !b.track.includes('gone')) {
    const [remote, ...rest] = b.upstream.split('/');
    const r = await op('Push…', ['push', remote, `${name}:${rest.join('/')}`], { quiet: true });
    if (r.ok) toast(`Push de «${name}» completado`, 'ok');
    else if (/rejected|non-fast-forward|fetch first/.test(r.stderr)) {
      if (await confirmBox('Push rechazado', 'El remoto tiene commits que tú no tienes. Lo normal es hacer Pull primero.\n\n¿Forzar el push? (sobrescribe el remoto con --force-with-lease)', 'Forzar push', true)) {
        op('Push forzado…', ['push', '--force-with-lease', remote, `${name}:${rest.join('/')}`], { ok: 'Push forzado completado' });
      }
    } else toast(cleanErr(r.stderr), 'error');
  } else {
    const remote = await pickRemote();
    if (remote) op('Push…', ['push', '-u', remote, name], { ok: `«${name}» publicada en ${remote}` });
  }
}
function push() {
  if (!S.headBranch) { toast('HEAD está desacoplado: cambia a una rama para hacer push.', 'error'); return; }
  pushBranch(S.headBranch);
}
function selectedWipPaths() {
  return [...new Set([...S.wipSel].map((k) => k.slice(k.indexOf('|') + 1)))];
}

// Ventana de stash: elegir qué archivos guardar (git stash push -- <archivos>) o solo lo preparado (--staged)
async function stashSave({ paths } = {}) {
  const st = S.status;
  if (!st.staged.length && !st.unstaged.length) { toast('No hay cambios que guardar.'); return; }
  if (S.repoState || st.conflicts) { toast('No se puede hacer stash mientras hay un merge, rebase o conflictos pendientes.', 'error'); return; }
  // Un archivo por ruta, con sus marcas
  const byPath = new Map();
  for (const f of st.staged) byPath.set(f.path, { path: f.path, orig: f.orig || null, code: f.code, staged: true, unstaged: false, untracked: false });
  for (const f of st.unstaged) {
    const x = byPath.get(f.path) || { path: f.path, orig: null, code: f.code, staged: false, unstaged: false, untracked: false };
    x.unstaged = true; x.untracked = !!f.untracked;
    byPath.set(f.path, x);
  }
  const files = [...byPath.values()];
  const chosen = new Set(paths && paths.length ? paths : files.map((f) => f.path));
  let stagedOnly = false;
  // git stash push --staged falla (y deja el stash creado) si un archivo tiene parte preparada y parte sin preparar
  const mixed = files.filter((f) => f.staged && f.unstaged).map((f) => f.path);
  const stagedOnlyOk = st.staged.length > 0 && mixed.length === 0;

  const v = await new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'modal-back';
    const build = () => {
      const sel = files.filter((f) => chosen.has(f.path));
      const all = sel.length === files.length;
      const args = ['stash', 'push'];
      if (stagedOnly) args.push('--staged');
      else if (sel.some((f) => f.untracked)) args.push('-u');
      const msg = (back.querySelector('#st-msg') || {}).value || '';
      if (msg.trim()) args.push('-m', msg.trim());
      if (!stagedOnly && !all) args.push('--', ...sel.flatMap((f) => f.orig ? [f.orig, f.path] : [f.path]));
      return { sel, args, all };
    };
    const render = () => {
      const { sel, args } = build();
      const n = stagedOnly ? st.staged.length : sel.length;
      const rest = files.length - (stagedOnly ? files.filter((f) => f.staged && !f.unstaged).length : sel.length);
      const rows = files.map((f) => {
        const on = stagedOnly ? f.staged : chosen.has(f.path);
        const notes = [
          f.staged && f.unstaged ? '<span class="st-note" title="Tiene una parte preparada y otra sin preparar: el stash se lleva las dos.">mixto</span>' : '',
          f.untracked ? '<span class="st-note">nuevo</span>' : f.staged && !f.unstaged ? '<span class="st-note ok">preparado</span>' : '',
        ].join('');
        return `<label class="st-row ${stagedOnly ? 'dis' : ''}"><input type="checkbox" data-p="${esc(f.path)}" ${on ? 'checked' : ''} ${stagedOnly ? 'disabled' : ''}>
          <span class="st st-${esc(f.untracked ? '?' : f.code)}">${f.untracked ? '+' : esc(f.code)}</span><span class="fname">${f.orig ? fileLabel(f.orig) + ' → ' : ''}${fileLabel(f.path)}</span>${notes}</label>`;
      }).join('');
      const listEl = back.querySelector('.st-list');
      const keepScroll = listEl ? listEl.scrollTop : 0;
      const msgVal = (back.querySelector('#st-msg') || {}).value || '';
      back.innerHTML = `<div class="modal stash-modal">
        <h3>Guardar en stash</h3>
        <div class="st-tools">
          <button class="mini-btn" data-t="all" ${stagedOnly ? 'disabled' : ''}>Todos</button>
          <button class="mini-btn" data-t="none" ${stagedOnly ? 'disabled' : ''}>Ninguno</button>
          <label class="st-staged" title="${stagedOnlyOk ? 'Guarda solo los cambios preparados' : mixed.length ? 'No disponible: ' + esc(mixed.join(', ')) + ' tiene cambios preparados y sin preparar a la vez' : 'No hay cambios preparados'}"><input type="checkbox" data-t="staged" ${stagedOnly ? 'checked' : ''} ${stagedOnlyOk ? '' : 'disabled'}> Solo lo preparado (staged)</label>
        </div>
        <div class="st-list">${rows}</div>
        <div class="fld" style="margin-top:12px"><label>Descripción (para reconocerlo después)</label>
          <input id="st-msg" type="text" spellcheck="false" placeholder="Ej.: cambio B, para después del build" value="${esc(msgVal)}"></div>
        <p class="st-sum">${n ? `Se guardarán <b>${n}</b> archivo${n === 1 ? '' : 's'} en el stash${rest > 0 ? `; ${rest} seguirá${rest === 1 ? '' : 'n'} en tus cambios` : ''}.` : 'Elige al menos un archivo.'}
          ${!stagedOnly && sel.some((f) => f.staged && f.unstaged) ? '<br>Los archivos marcados como <i>mixto</i> se guardan completos (su parte preparada y la que no).' : ''}</p>
        <code class="learn-cmd">$ ${esc(Learn.format(args))}</code>
        <div class="btns"><button class="btn" data-r="0">Cancelar</button><button class="primary" data-r="1" ${n ? '' : 'disabled'}>Guardar en stash</button></div>
      </div>`;
      const nl = back.querySelector('.st-list');
      if (nl) nl.scrollTop = keepScroll;
    };
    const close = (val) => { back.remove(); document.removeEventListener('keydown', onKey, true); resolve(val); };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(null); }
      if (e.key === 'Enter' && e.target.id === 'st-msg') { e.preventDefault(); const b = back.querySelector('[data-r="1"]'); if (!b.disabled) close(build()); }
    };
    back.addEventListener('click', (e) => {
      if (e.target === back) close(null);
      const t = e.target.dataset || {};
      if (t.r === '0') close(null);
      if (t.r === '1' && !e.target.disabled) close(build());
      if (t.t === 'all') { files.forEach((f) => chosen.add(f.path)); render(); }
      if (t.t === 'none') { chosen.clear(); render(); }
    });
    back.addEventListener('change', (e) => {
      const t = e.target.dataset || {};
      if (t.p !== undefined) { if (e.target.checked) chosen.add(t.p); else chosen.delete(t.p); render(); }
      if (t.t === 'staged') { stagedOnly = e.target.checked && stagedOnlyOk; render(); }
    });
    back.addEventListener('input', (e) => {
      if (e.target.id === 'st-msg') { const c = back.querySelector('.learn-cmd'); if (c) c.textContent = '$ ' + Learn.format(build().args); }
    });
    document.addEventListener('keydown', onKey, true);
    $('#modal-root').appendChild(back);
    render();
    back.querySelector('#st-msg').focus();
  });
  if (!v) return;
  // Si hay cambios preparados en archivos que NO se eligieron, git stash push -- <archivos> también se los llevaría.
  // Se evita así: foto del índice → quitar todo de staging → stash solo de lo elegido → volver a preparar lo de los otros.
  const otherStaged = stagedOnly || v.all ? [] : st.staged.filter((f) => !chosen.has(f.path)).flatMap((f) => f.orig ? [f.orig, f.path] : [f.path]);
  const r = otherStaged.length ? await stashSubsetSafely(v.args, otherStaged) : await op('Guardando stash…', v.args, { quiet: true });
  if (r.ok) {
    S.wipSel.clear();
    toast(stagedOnly ? 'Lo preparado quedó guardado en el stash.' : v.all ? 'Cambios guardados en stash.' : `${v.sel.length} archivo${v.sel.length === 1 ? '' : 's'} guardado${v.sel.length === 1 ? '' : 's'} en el stash; el resto sigue en tus cambios.`, 'ok');
  } else toast(cleanErr(r.stderr || r.stdout), 'error');
}

async function stashSubsetSafely(stashArgs, otherStaged) {
  setBusy('Guardando stash…');
  const run = async (args) => { const r = await bridge.git(args); learnLog(args, r.ok); return r; };
  let result;
  try {
    const tree = await run(['write-tree']);
    if (!tree.ok) return tree;
    const T = tree.stdout.trim();
    await run(['reset', '-q']);
    result = await run(stashArgs);
    if (!result.ok) {
      await run(['read-tree', T]); // dejar lo preparado como estaba
      return result;
    }
    const back = await run(['restore', `--source=${T}`, '--staged', '--', ...otherStaged]);
    if (!back.ok) {
      toast(`El stash se creó, pero no pude volver a preparar: ${otherStaged.join(', ')}. Sus cambios siguen en tus archivos; prepáralos de nuevo.`, 'error', 12000);
    }
  } finally {
    setBusy(null);
    await loadAll();
  }
  return result;
}

// Trae un solo archivo de un stash a tus cambios, sin aplicar el resto
async function restoreFromStash(fileEl) {
  const v = S.view;
  if (!fileEl || v.kind !== 'stash') return;
  const path = fileEl.dataset.path;
  const untracked = fileEl.parentElement.dataset.list === 'stash-untracked';
  const source = untracked ? `${v.hash}^3` : v.hash;
  const dirty = [...S.status.staged, ...S.status.unstaged].some((f) => f.path === path);
  if (dirty && !await confirmBox('Restaurar archivo', `«${path}» tiene cambios ahora mismo. Si lo restauras desde ${v.ref}, esos cambios se reemplazan por la versión del stash.`, 'Reemplazar', true)) return;
  const r = await op('Restaurando…', ['restore', `--source=${source}`, '--', path], { quiet: true });
  if (r.ok) toast(`«${path}» restaurado desde ${v.ref}. El stash sigue guardado.`, 'ok');
  else toast(cleanErr(r.stderr), 'error');
}

function stashPop() {
  if (!S.stashes.length) { toast('No hay stashes.'); return; }
  op('Aplicando stash…', ['stash', 'pop'], { ok: 'Stash aplicado' });
}

// ============================================================ toolbar y menú
const commands = {
  open: async () => openResult(await bridge.openDialog()),
  clone: cloneRepo,
  refresh: () => loadAll(),
  fetch: fetchAll,
  pull,
  push,
  branch: () => createBranch(S.selected && S.selected !== 'WIP' ? S.selected : null),
  stash: stashSave,
  pop: stashPop,
  search: () => $('#search').focus(),
  reveal: () => bridge.reveal(),
  learn: () => toggleLearn(),
  gitignore: () => openGitignoreEditor(),
  dashboard: () => (dashVisible() && S.repo ? hideDashboard() : showDashboard()),
  focus: async () => {
    if (dashVisible() && !S.busy && !$('#modal-root').children.length) { loadDashboard(); autoFetchDashboard(); return; }
    if (!S.repo || S.busy || $('#modal-root').children.length) return;
    await loadAll();
    backgroundFetch();
  },
};
document.querySelectorAll('[data-cmd]').forEach((b) => { b.onclick = () => { if (S.repo) commands[b.dataset.cmd](); }; });
bridge.onMenu((cmd) => {
  if (!S.repo && !['open', 'clone', 'learn', 'dashboard', 'focus'].includes(cmd)) return;
  if (commands[cmd]) commands[cmd]();
});

// ============================================================ paneles redimensionables
document.querySelectorAll('.resizer').forEach((rz) => {
  rz.addEventListener('mousedown', (e) => {
    e.preventDefault();
    const target = rz.dataset.target;
    const el = document.getElementById(target);
    const startX = e.clientX, startW = el.getBoundingClientRect().width;
    rz.classList.add('active');
    const move = (ev) => {
      const dx = ev.clientX - startX;
      const w = Math.max(180, Math.min(700, target === 'sidebar' ? startW + dx : startW - dx));
      document.documentElement.style.setProperty(target === 'sidebar' ? '--sidebar-w' : '--detail-w', w + 'px');
      scheduleDraw();
    };
    const up = () => { rz.classList.remove('active'); removeEventListener('mousemove', move); removeEventListener('mouseup', up); };
    addEventListener('mousemove', move);
    addEventListener('mouseup', up);
  });
});

// ============================================================ inicio
applyLearn();
(async function init() {
  const last = localStorage.getItem('lastRepo');
  if (last) {
    const res = await bridge.openRepo(last);
    if (res.ok) { openResult(res); return; }
  }
  showWelcome();
})();
