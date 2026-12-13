// Sitio de GitPusky: arma la página con contenido.js, lee el último Release de GitHub
// y cuenta visitas y clics en GoatCounter con un pixel (sin scripts de terceros).
"use strict";

const C = window.CONTENIDO;
const RELEASES = "https://github.com/" + C.repo + "/releases/latest";
const $ = (id) => document.getElementById(id);

function el(tag, clase, texto) {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto != null) e.textContent = texto;
  return e;
}

// Solo para textos de contenido.js que llevan <b>: se permite esa etiqueta y nada más.
function conNegritas(tag, texto) {
  const e = el(tag);
  String(texto).split(/(<b>.*?<\/b>)/).forEach((parte) => {
    const m = parte.match(/^<b>(.*)<\/b>$/);
    e.append(m ? el("b", null, m[1]) : document.createTextNode(parte));
  });
  return e;
}

// ---------- Estadísticas (GoatCounter, gitpusky.goatcounter.com) ----------
// Solo el nombre de la página o del evento. Solo en el sitio publicado.
const GC = "https://gitpusky.goatcounter.com/count";
const GC_ON = location.hostname === "chuckgarcia.github.io";
function contar(ruta, evento) {
  if (!GC_ON) return;
  try {
    const q = new URLSearchParams({ p: ruta, t: evento ? ruta : document.title, e: evento ? "true" : "false", rnd: Math.random().toString(36).slice(2) });
    if (!evento && document.referrer) q.set("r", document.referrer);
    const img = new Image();
    img.referrerPolicy = "no-referrer-when-downgrade";
    img.src = GC + "?" + q.toString();
  } catch (e) { /* sin estadísticas, no pasa nada */ }
}
document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-contar]");
  if (a) contar(a.dataset.contar, true);
});

// ---------- Sistema del visitante ----------
const UA = navigator.userAgent;
const esTelefono = /Android|iPhone|iPad|iPod|Mobile/i.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
const esWindows = /Windows/i.test(UA);
const soInicial = esWindows ? "windows" : "mac";

// ---------- Portada ----------
function portada() {
  const [a, b, c, d] = C.portada.titulo;
  const h1 = $("titulo");
  h1.replaceChildren(a, el("em", null, b), c, el("br"), d);
  $("intro").textContent = C.portada.texto;
  const comp = C.portada.composicion;
  $("comp-grafo").src = comp.grafo;
  $("comp-pusky").src = comp.pusky;
  $("composicion").setAttribute("aria-label", comp.alt);
}

function boton(principal, d, href, evento) {
  const a = el("a", principal ? "btn pri" : "btn");
  a.href = href;
  a.append(principal ? d.titulo : d.corto, el("small", null, d.detalle));
  if (evento) a.dataset.contar = evento;
  return a;
}

function descargas(rel) {
  const D = C.descargas;
  const caja = $("descargas");
  caja.replaceChildren();
  if (esTelefono) {
    caja.append(el("p", "nota", D.telefono));
    const b = el("button", "btn");
    b.type = "button";
    b.append(D.copiar.titulo, el("small", null, D.copiar.detalle));
    b.addEventListener("click", async () => {
      const url = location.origin + location.pathname;
      contar("copiar-enlace", true);
      try {
        if (navigator.share) { await navigator.share({ title: "GitPusky", url }); return; }
        await navigator.clipboard.writeText(url);
        b.firstChild.textContent = D.copiar.listo;
      } catch (e) { /* el visitante canceló */ }
    });
    caja.append(b);
  } else {
    const mac = boton(!esWindows, D.mac, rel?.dmg || RELEASES, "descargar-mac");
    const win = boton(esWindows, D.windows, rel?.exe || RELEASES, "descargar-windows");
    if (esWindows) caja.append(win, mac); else caja.append(mac, win);
  }
  const meta = $("meta");
  meta.replaceChildren();
  if (rel) {
    const notas = el("a", null, "Qué hay de nuevo");
    notas.href = rel.notas;
    meta.append("Versión " + rel.version + " · " + rel.fecha + " · ", notas, " · ");
  }
  meta.append(D.gratis);
  if (!esTelefono && !esWindows) meta.append(el("br"), el("span", "tenue", D.intel));
}

// Último Release: versión, fecha y los dos instaladores. Si algo falla, los botones
// se quedan apuntando a la página de Releases.
async function ultimoRelease() {
  try {
    const r = await fetch("https://api.github.com/repos/" + C.repo + "/releases/latest", { headers: { Accept: "application/vnd.github+json" } });
    if (!r.ok) return null;
    const j = await r.json();
    const version = String(j.tag_name || "").replace(/^v/, "");
    if (!/^\d+\.\d+\.\d+$/.test(version)) return null;
    const archivo = (re) => (j.assets || []).find((x) => re.test(x.name))?.browser_download_url;
    const seguro = (u) => (typeof u === "string" && u.startsWith("https://github.com/" + C.repo + "/") ? u : null);
    const fecha = new Date(j.published_at).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" });
    return {
      version,
      fecha,
      notas: seguro(j.html_url) || RELEASES,
      dmg: seguro(archivo(/\.dmg$/i)),
      exe: seguro(archivo(/\.exe$/i))
    };
  } catch (e) {
    return null;
  }
}

// ---------- Funciones y destacados ----------
function funciones() {
  $("funciones-titulo").textContent = C.funciones.titulo;
  $("funciones-lista").replaceChildren(...C.funciones.lista.map((f) => {
    const c = el("div", "funcion");
    c.append(el("span", "ic", f.icono), el("h3", null, f.titulo), el("p", null, f.texto));
    return c;
  }));
}

function destacados() {
  $("destacados").replaceChildren(...C.destacados.map((d, i) => {
    const s = el("section", "bloque");
    const w = el("div", "ancho duo" + (i % 2 ? " invertido" : ""));
    const t = el("div");
    t.append(el("h2", null, d.titulo), el("p", "tenue", d.texto));
    const ul = el("ul");
    d.puntos.forEach((p) => ul.append(el("li", null, p)));
    t.append(ul);
    const a = el("a", "zoom");
    a.href = d.captura.ruta;
    const img = el("img", "captura");
    img.src = d.captura.ruta;
    img.alt = d.captura.alt;
    img.loading = "lazy";
    a.append(img);
    w.append(t, a);
    s.append(w);
    return s;
  }));
}

// ---------- Instalar ----------
function pasos(so) {
  const lista = C.instalar[so];
  $("pasos").replaceChildren(...lista.map((p) => {
    if (typeof p === "string") return conNegritas("li", p);
    const li = conNegritas("li", p.texto);
    li.append(el("pre", "terminal", p.comando));
    return li;
  }));
  document.querySelectorAll(".pestanas [data-so]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.so === so)));
}

function instalar() {
  $("instalar-titulo").textContent = C.instalar.titulo;
  document.querySelectorAll(".pestanas [data-so]").forEach((b) => b.addEventListener("click", () => pasos(b.dataset.so)));
  pasos(soInicial);
}

function pie() {
  const p = $("pie");
  p.replaceChildren(el("span", null, C.pie.autor));
  C.pie.enlaces.forEach((l) => {
    const a = el("a", null, l.texto);
    a.href = l.url;
    a.rel = "noopener";
    p.append(a);
  });
}

// ---------- Arranque ----------
portada();
descargas(null);
funciones();
destacados();
instalar();
pie();
contar("/", false);
ultimoRelease().then((rel) => { if (rel) descargas(rel); });
