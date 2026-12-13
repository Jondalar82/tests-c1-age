"use strict";
/* Tests C1 AGE — PWA sin dependencias. Datos en /data/*.json, progreso en localStorage. */

const $app = document.getElementById("app");
const LS_KEY = "tests-c1-age-v1";
const LETRAS = ["a", "b", "c", "d"];

let TEMARIO = null;      // {convocatoria, bloques:[{id,nombre,temas:[{id,titulo,programa}]}]}
let BANCO = [];          // preguntas originales
let SUPUESTOS = [];      // [{id,titulo,bloques,enunciado,preguntas:[...]}]
let OFICIAL = null;      // {titulo,fecha,preguntas:[...]} | null
let TEMA_INFO = new Map(); // "1.1" -> {bloque, bloqueNombre, titulo}
let PREGUNTA_POR_ID = new Map();

let estado = cargarEstado();
let sesion = null;       // sesión activa
let temporizador = null;
let deferredInstall = null;

function cargarEstado() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) return Object.assign({ historial: {}, favoritas: [], sesiones: [], ajustes: {} }, JSON.parse(raw));
  } catch (e) { /* almacenamiento no disponible */ }
  return { historial: {}, favoritas: [], sesiones: [], ajustes: {} };
}
function guardarEstado() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(estado)); } catch (e) { /* sin persistencia */ }
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const mezclar = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const fmtTiempo = (s) => { s = Math.max(0, Math.floor(s)); const m = Math.floor(s / 60); return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
const fmtFecha = (ts) => new Date(ts).toLocaleDateString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

async function cargarDatos() {
  const [temario, banco, supuestos] = await Promise.all([
    fetch("data/temario.json").then((r) => r.json()),
    fetch("data/banco.json").then((r) => r.json()),
    fetch("data/supuestos.json").then((r) => r.json()).catch(() => []),
  ]);
  TEMARIO = temario; BANCO = banco.preguntas || banco; SUPUESTOS = supuestos.supuestos || supuestos;
  try { OFICIAL = await fetch("data/examen-oficial.json").then((r) => (r.ok ? r.json() : null)); } catch (e) { OFICIAL = null; }
  for (const b of TEMARIO.bloques) for (const t of b.temas)
    TEMA_INFO.set(t.id, { bloque: b.id, bloqueNombre: b.nombre, titulo: t.titulo });
  for (const q of BANCO) PREGUNTA_POR_ID.set(q.id, q);
  for (const s of SUPUESTOS) for (const q of s.preguntas) PREGUNTA_POR_ID.set(q.id, q);
  if (OFICIAL) for (const q of OFICIAL.preguntas) PREGUNTA_POR_ID.set(q.id, q);
}

function statsGlobales() {
  let vistas = 0, aciertos = 0, fallos = 0;
  for (const h of Object.values(estado.historial)) { vistas++; aciertos += h.ok || 0; fallos += h.ko || 0; }
  const respondidas = aciertos + fallos;
  return { vistas, aciertos, fallos, pct: respondidas ? Math.round((aciertos / respondidas) * 100) : null };
}
function totalPreguntas() {
  return BANCO.length + SUPUESTOS.reduce((n, s) => n + s.preguntas.length, 0) + (OFICIAL ? OFICIAL.preguntas.length : 0);
}
function fallosIds() {
  return Object.entries(estado.historial).filter(([, h]) => h.ultimo === "ko").map(([id]) => id).filter((id) => PREGUNTA_POR_ID.has(id));
}

/* ---------- Navegación ---------- */
function irA(vista) {
  detenerTemporizador();
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.view === vista));
  window.scrollTo(0, 0);
  ({ inicio: vistaInicio, practicar: vistaPracticar, simulacro: vistaSimulacro, temario: vistaTemario, stats: vistaStats }[vista] || vistaInicio)();
}
document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => {
  if (sesion && !sesion.terminada && !confirm("Tienes un test en curso. ¿Salir y perderlo?")) return;
  sesion = null; irA(t.dataset.view);
}));
document.getElementById("btn-home").addEventListener("click", () => {
  if (sesion && !sesion.terminada && !confirm("Tienes un test en curso. ¿Salir y perderlo?")) return;
  sesion = null; irA("inicio");
});

/* ---------- Vista: inicio ---------- */
function vistaInicio() {
  const s = statsGlobales();
  const nFallos = fallosIds().length;
  $app.innerHTML = `
    <section class="card hero">
      <h1>Cuerpo General Administrativo (C1)</h1>
      <p>Ingreso libre · Temario 2026 · 45 temas en 6 bloques</p>
      <div class="hero-stats">
        <div class="hstat"><b>${totalPreguntas().toLocaleString("es-ES")}</b>preguntas</div>
        <div class="hstat"><b>${SUPUESTOS.length}</b>supuestos prácticos</div>
        <div class="hstat"><b>${s.pct === null ? "—" : s.pct + " %"}</b>aciertos</div>
        <div class="hstat"><b>${s.vistas}</b>preguntas vistas</div>
      </div>
    </section>
    <div class="mode-grid">
      <button class="mode" data-go="practicar"><span class="mode-ico" aria-hidden="true">✎</span><b>Practicar por temas</b>
        <span>Elige bloque, tema y número de preguntas. Corrección inmediata o al final.</span></button>
      <button class="mode" data-go="simulacro"><span class="mode-ico" aria-hidden="true">⏱</span><b>Simulacro oficial</b>
        <span>70 preguntas + supuesto de 20 en 100 minutos, con penalización de 1/3 por fallo.</span></button>
      <button class="mode" id="mode-supuestos"><span class="mode-ico" aria-hidden="true">▤</span><b>Supuestos prácticos</b>
        <span>${SUPUESTOS.length} casos de los bloques II a V, con 20 preguntas cada uno.</span></button>
      <button class="mode" id="mode-aleatorio"><span class="mode-ico" aria-hidden="true">⚄</span><b>Test aleatorio rápido</b>
        <span>20 preguntas mezcladas de todo el temario, corrección inmediata.</span></button>
      <button class="mode" id="mode-fallos" ${nFallos ? "" : "disabled style='opacity:.55'"}><span class="mode-ico" aria-hidden="true">↺</span><b>Repasar mis fallos</b>
        <span>${nFallos ? `${nFallos} preguntas falladas pendientes de repaso.` : "Aún no tienes fallos registrados. ¡A practicar!"}</span></button>
      <button class="mode" id="mode-favoritas" ${estado.favoritas.length ? "" : "disabled style='opacity:.55'"}><span class="mode-ico" aria-hidden="true">★</span><b>Preguntas favoritas</b>
        <span>${estado.favoritas.length ? `${estado.favoritas.length} marcadas con estrella.` : "Marca preguntas con ★ durante un test."}</span></button>
      ${OFICIAL ? `<button class="mode" id="mode-oficial"><span class="mode-ico" aria-hidden="true">⚖</span><b>Examen oficial anterior</b>
        <span>${esc(OFICIAL.titulo)} · ${OFICIAL.preguntas.length} preguntas con plantilla oficial.</span></button>` : ""}
      <button class="mode" data-go="temario"><span class="mode-ico" aria-hidden="true">☰</span><b>Temario 2026</b>
        <span>Los 45 temas del programa y acceso directo a practicar cada uno.</span></button>
    </div>
    ${estado.sesiones.length ? `<section class="card"><h2>Últimos tests</h2>${estado.sesiones.slice(0, 5).map((x) => `
      <div class="list-item"><div><b>${esc(x.titulo)}</b><div class="muted small">${fmtFecha(x.fecha)} · ${x.aciertos}✓ ${x.fallos}✗ ${x.blancos} en blanco</div></div>
      <b>${x.pct} %</b></div>`).join("")}</section>` : ""}
    <footer class="foot">Progreso guardado en este dispositivo, sin registro. Funciona sin conexión tras la primera visita.<br>
    Material de estudio no oficial: contrasta siempre con el BOE y la convocatoria vigente.</footer>`;
  $app.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => irA(b.dataset.go)));
  document.getElementById("mode-aleatorio").addEventListener("click", () =>
    iniciarSesion({ titulo: "Test aleatorio · 20 preguntas", preguntas: mezclar(BANCO).slice(0, 20), inmediata: true, penaliza: false }));
  document.getElementById("mode-supuestos").addEventListener("click", vistaSupuestos);
  const bf = document.getElementById("mode-fallos");
  if (bf && nFallos) bf.addEventListener("click", () =>
    iniciarSesion({ titulo: "Repaso de fallos", preguntas: mezclar(fallosIds().map((id) => PREGUNTA_POR_ID.get(id))).slice(0, 50), inmediata: true, penaliza: false }));
  const bv = document.getElementById("mode-favoritas");
  if (bv && estado.favoritas.length) bv.addEventListener("click", () =>
    iniciarSesion({ titulo: "Preguntas favoritas", preguntas: mezclar(estado.favoritas.map((id) => PREGUNTA_POR_ID.get(id)).filter(Boolean)), inmediata: true, penaliza: false }));
  const bo = document.getElementById("mode-oficial");
  if (bo) bo.addEventListener("click", () =>
    iniciarSesion({ titulo: OFICIAL.titulo, preguntas: [...OFICIAL.preguntas], inmediata: false, penaliza: true, minutos: 100, ordenOriginal: true, supuesto: OFICIAL.supuesto, corteParte: OFICIAL.preguntas.filter((q) => q.parte === 1).length }));
}

/* ---------- Vista: practicar ---------- */
function vistaPracticar(preset = {}) {
  const bloqueSel = preset.bloque ?? 0;
  const temaSel = preset.tema ?? "";
  $app.innerHTML = `
    <section class="card">
      <h2>Practicar por temas</h2>
      <label class="field"><span>Bloque</span>
        <select id="sel-bloque">
          <option value="0">Todos los bloques</option>
          ${TEMARIO.bloques.map((b) => `<option value="${b.id}" ${b.id === bloqueSel ? "selected" : ""}>Bloque ${["I","II","III","IV","V","VI"][b.id-1]} · ${esc(b.nombre)}</option>`).join("")}
        </select></label>
      <label class="field"><span>Tema</span><select id="sel-tema"></select></label>
      <label class="field"><span>Número de preguntas</span>
        <div class="chip-row" id="chips-num">
          ${[10, 20, 30, 50, 70].map((n) => `<button type="button" class="chip ${n === 20 ? "on" : ""}" data-n="${n}">${n}</button>`).join("")}
        </div></label>
      <div class="switch-row"><div><b>Corrección inmediata</b><div class="muted small">Ver la explicación tras cada respuesta</div></div>
        <label class="switch"><input type="checkbox" id="sw-inmediata" checked><i></i></label></div>
      <div class="switch-row"><div><b>Penalización por fallo</b><div class="muted small">Cada error resta 1/3 de acierto, como en el examen</div></div>
        <label class="switch"><input type="checkbox" id="sw-penaliza"><i></i></label></div>
      <div class="switch-row"><div><b>Solo preguntas no vistas</b><div class="muted small">Evita repetir las que ya has respondido</div></div>
        <label class="switch"><input type="checkbox" id="sw-nuevas"><i></i></label></div>
      <p class="muted small" id="disponibles"></p>
      <button class="btn btn-primary btn-block" id="btn-empezar" type="button">Empezar test</button>
    </section>`;
  const selBloque = document.getElementById("sel-bloque");
  const selTema = document.getElementById("sel-tema");
  let num = 20;
  function refrescarTemas() {
    const b = Number(selBloque.value);
    const temas = TEMARIO.bloques.filter((x) => !b || x.id === b)
      .flatMap((x) => x.temas.map((t) => ({ ...t, bloque: x.id })));
    selTema.innerHTML = `<option value="">Todos los temas${b ? " del bloque" : ""}</option>` +
      temas.map((t) => `<option value="${t.id}" ${t.id === temaSel ? "selected" : ""}>Tema ${t.id} · ${esc(t.titulo)}</option>`).join("");
    refrescarDisponibles();
  }
  function pool() {
    const b = Number(selBloque.value); const t = selTema.value;
    const soloNuevas = document.getElementById("sw-nuevas").checked;
    return BANCO.filter((q) => (!b || q.bloque === b) && (!t || q.tema === t) && (!soloNuevas || !estado.historial[q.id]));
  }
  function refrescarDisponibles() {
    const n = pool().length;
    document.getElementById("disponibles").textContent = `${n} preguntas disponibles con este filtro.`;
    document.getElementById("btn-empezar").disabled = n === 0;
  }
  selBloque.addEventListener("change", refrescarTemas);
  selTema.addEventListener("change", refrescarDisponibles);
  document.getElementById("sw-nuevas").addEventListener("change", refrescarDisponibles);
  document.getElementById("chips-num").addEventListener("click", (e) => {
    const chip = e.target.closest(".chip"); if (!chip) return;
    num = Number(chip.dataset.n);
    document.querySelectorAll("#chips-num .chip").forEach((c) => c.classList.toggle("on", c === chip));
  });
  document.getElementById("btn-empezar").addEventListener("click", () => {
    const b = Number(selBloque.value); const t = selTema.value;
    const titulo = t ? `Tema ${t} · ${TEMA_INFO.get(t).titulo}`
      : b ? `Bloque ${["I","II","III","IV","V","VI"][b-1]} · ${TEMARIO.bloques[b-1].nombre}` : "Test de todo el temario";
    iniciarSesion({
      titulo, preguntas: mezclar(pool()).slice(0, num),
      inmediata: document.getElementById("sw-inmediata").checked,
      penaliza: document.getElementById("sw-penaliza").checked,
    });
  });
  refrescarTemas();
}

/* ---------- Vista: simulacro y supuestos ---------- */
function vistaSimulacro() {
  $app.innerHTML = `
    <section class="card">
      <h2>Simulacro de examen oficial</h2>
      <p>Reproduce el ejercicio único de ingreso libre:</p>
      <ul>
        <li><b>Primera parte:</b> 70 preguntas — 40 de los bloques I a V y 30 del bloque VI (informática y ofimática).</li>
        <li><b>Segunda parte:</b> un supuesto práctico de 20 preguntas (bloques II a V), elegido al azar entre los disponibles.</li>
        <li><b>Tiempo total:</b> 100 minutos. <b>Penalización:</b> cada fallo resta 1/3; en blanco no resta.</li>
        <li>Sin corrección hasta el final. Al terminar verás la nota neta de cada parte por separado, como en el proceso real, donde ambas son eliminatorias.</li>
      </ul>
      <div class="notice">Las preguntas se extraen al azar del banco, así que cada simulacro es distinto. El supuesto se elige entre ${SUPUESTOS.length} casos.</div>
      <button class="btn btn-accent btn-block" id="btn-simulacro" type="button">Empezar simulacro (90 preguntas · 100 min)</button>
    </section>
    <section class="card">
      <h2>Otras modalidades</h2>
      <div class="list-item"><div><b>Solo primera parte</b><div class="muted small">70 preguntas (40 + 30) en 75 minutos</div></div>
        <button class="btn" id="btn-parte1" type="button">Empezar</button></div>
      <div class="list-item"><div><b>Solo supuesto práctico</b><div class="muted small">Un caso al azar, 20 preguntas en 25 minutos</div></div>
        <button class="btn" id="btn-solo-supuesto" type="button">Empezar</button></div>
      ${OFICIAL ? `<div class="list-item"><div><b>Examen oficial anterior</b><div class="muted small">${esc(OFICIAL.titulo)}</div></div>
        <button class="btn" id="btn-oficial2" type="button">Empezar</button></div>` : ""}
    </section>`;
  const parte1 = () => [
    ...mezclar(BANCO.filter((q) => q.bloque <= 5)).slice(0, 40),
    ...mezclar(BANCO.filter((q) => q.bloque === 6)).slice(0, 30),
  ];
  document.getElementById("btn-simulacro").addEventListener("click", () => {
    const sup = SUPUESTOS[Math.floor(Math.random() * SUPUESTOS.length)];
    iniciarSesion({
      titulo: "Simulacro oficial completo",
      preguntas: [...parte1(), ...sup.preguntas],
      inmediata: false, penaliza: true, minutos: 100,
      supuesto: sup, corteParte: 70,
    });
  });
  document.getElementById("btn-parte1").addEventListener("click", () =>
    iniciarSesion({ titulo: "Simulacro · Primera parte", preguntas: parte1(), inmediata: false, penaliza: true, minutos: 75 }));
  document.getElementById("btn-solo-supuesto").addEventListener("click", () => {
    const sup = SUPUESTOS[Math.floor(Math.random() * SUPUESTOS.length)];
    iniciarSesion({ titulo: `Supuesto · ${sup.titulo}`, preguntas: [...sup.preguntas], inmediata: false, penaliza: true, minutos: 25, supuesto: sup });
  });
  const bo = document.getElementById("btn-oficial2");
  if (bo) bo.addEventListener("click", () =>
    iniciarSesion({ titulo: OFICIAL.titulo, preguntas: [...OFICIAL.preguntas], inmediata: false, penaliza: true, minutos: 100, ordenOriginal: true, supuesto: OFICIAL.supuesto, corteParte: OFICIAL.preguntas.filter((q) => q.parte === 1).length }));
}

function vistaSupuestos() {
  $app.innerHTML = `<section class="card"><h2>Supuestos prácticos</h2>
    <p class="muted">Casos originales sobre los bloques II a V, como la segunda parte del examen. 20 preguntas por supuesto.</p>
    ${SUPUESTOS.map((s) => `<div class="list-item"><div><b>${esc(s.titulo)}</b>
      <div class="muted small">Bloques ${s.bloques.map((b) => ["I","II","III","IV","V","VI"][b-1]).join(" · ")} · ${s.preguntas.length} preguntas</div></div>
      <button class="btn" data-sup="${s.id}" type="button">Hacer</button></div>`).join("")}
    </section>`;
  $app.querySelectorAll("[data-sup]").forEach((b) => b.addEventListener("click", () => {
    const sup = SUPUESTOS.find((s) => s.id === b.dataset.sup);
    iniciarSesion({ titulo: `Supuesto · ${sup.titulo}`, preguntas: [...sup.preguntas], inmediata: true, penaliza: false, supuesto: sup });
  }));
}

/* ---------- Motor de sesión ---------- */
function iniciarSesion(cfg) {
  if (!cfg.preguntas.length) { alert("No hay preguntas disponibles con ese filtro."); return; }
  sesion = {
    titulo: cfg.titulo,
    inmediata: !!cfg.inmediata,
    penaliza: !!cfg.penaliza,
    supuesto: cfg.supuesto || null,
    corteParte: cfg.corteParte || null,
    indice: 0,
    terminada: false,
    inicio: Date.now(),
    limiteSeg: cfg.minutos ? cfg.minutos * 60 : null,
    items: cfg.preguntas.map((q) => {
      // Baraja las opciones salvo en exámenes oficiales (orden original de la plantilla)
      const orden = cfg.ordenOriginal ? [0, 1, 2, 3] : mezclar([0, 1, 2, 3]);
      return { q, orden, elegida: null, marcada: false, revelada: false };
    }),
  };
  pintarSesion();
  if (sesion.limiteSeg) arrancarTemporizador();
}

function arrancarTemporizador() {
  detenerTemporizador();
  temporizador = setInterval(() => {
    if (!sesion || sesion.terminada) { detenerTemporizador(); return; }
    const restante = sesion.limiteSeg - (Date.now() - sesion.inicio) / 1000;
    const el = document.getElementById("timer");
    if (el) { el.textContent = "⏱ " + fmtTiempo(restante); el.classList.toggle("low", restante < 300); }
    if (restante <= 0) { detenerTemporizador(); alert("Tiempo agotado. Se corrige el test."); terminarSesion(); }
  }, 500);
}
function detenerTemporizador() { if (temporizador) { clearInterval(temporizador); temporizador = null; } }

function pintarSesion() {
  const s = sesion;
  const item = s.items[s.indice];
  const q = item.q;
  const info = TEMA_INFO.get(q.tema);
  const respondidas = s.items.filter((i) => i.elegida !== null).length;
  const esSupuesto = s.supuesto && s.items.some((i) => i.q.id.startsWith(s.supuesto.id));
  const mostrarEnunciado = esSupuesto && q.id.startsWith(s.supuesto.id);
  const parte = s.corteParte ? (s.indice < s.corteParte ? "Primera parte" : "Segunda parte · Supuesto") : null;
  const fav = estado.favoritas.includes(q.id);

  $app.innerHTML = `
    <div class="session-head">
      <span><b>${esc(s.titulo)}</b>${parte ? ` · ${parte}` : ""}</span>
      ${s.limiteSeg ? `<span class="timer" id="timer">⏱ ${fmtTiempo(s.limiteSeg - (Date.now() - s.inicio) / 1000)}</span>` : ""}
    </div>
    <div class="progress"><i style="width:${(respondidas / s.items.length) * 100}%"></i></div>
    <section class="card">
      <div class="q-meta">
        <span class="tag">Pregunta ${s.indice + 1} de ${s.items.length}</span>
        ${info ? `<span class="tag">Tema ${q.tema} · ${esc(info.titulo)}</span>` : ""}
        ${q.origen === "oficial" ? `<span class="tag oficial">Examen oficial${q.numero ? " · nº " + q.numero : ""}</span>` : ""}
        ${q.dificultad ? `<span class="tag">${esc(q.dificultad)}</span>` : ""}
      </div>
      ${mostrarEnunciado ? `<details class="scenario" ${s.indice === (s.corteParte || 0) ? "open" : ""}>
        <summary>Enunciado del supuesto: ${esc(s.supuesto.titulo)}</summary>
        <div style="margin-top:8px">${esc(s.supuesto.enunciado)}</div></details>` : ""}
      <p class="q-text">${esc(q.pregunta)}</p>
      <div class="options" role="radiogroup" aria-label="Opciones de respuesta">
        ${item.orden.map((orig, pos) => {
          let cls = "option";
          if (item.revelada) {
            if (orig === q.correcta) cls += " ok";
            else if (item.elegida === pos) cls += " bad";
          } else if (item.elegida === pos) cls += " sel";
          return `<button type="button" class="${cls}" data-pos="${pos}" ${item.revelada ? "disabled" : ""}>
            <span class="letter">${LETRAS[pos]}</span><span>${esc(q.opciones[orig])}</span></button>`;
        }).join("")}
      </div>
      ${item.revelada ? `<div class="feedback ${item.elegida !== null && item.orden[item.elegida] === q.correcta ? "ok" : "bad"}">
        <b>${item.elegida === null ? "Sin responder." : item.orden[item.elegida] === q.correcta ? "¡Correcta!" : "Incorrecta."}</b>
        ${esc(q.explicacion || "")}
        ${q.fuente ? `<span class="fuente">Fuente: ${esc(q.fuente)}</span>` : ""}
      </div>` : ""}
      <div class="q-tools">
        <button class="btn" id="btn-fav" type="button">${fav ? "★ Favorita" : "☆ Favorita"}</button>
        <button class="btn" id="btn-flag" type="button">${item.marcada ? "⚑ Marcada" : "⚐ Marcar para revisar"}</button>
        ${s.inmediata && !item.revelada ? `<button class="btn" id="btn-revelar" type="button">Ver respuesta</button>` : ""}
      </div>
      <div class="session-nav">
        <button class="btn" id="btn-prev" type="button" ${s.indice === 0 ? "disabled" : ""}>← Anterior</button>
        ${s.indice < s.items.length - 1
          ? `<button class="btn btn-primary" id="btn-next" type="button">Siguiente →</button>`
          : `<button class="btn btn-accent" id="btn-finish" type="button">Terminar y corregir</button>`}
      </div>
      ${s.indice < s.items.length - 1 ? `<button class="btn btn-block" id="btn-finish2" type="button" style="margin-top:10px">Terminar y corregir (${respondidas}/${s.items.length} respondidas)</button>` : ""}
      <div class="palette" aria-label="Ir a la pregunta">
        ${s.items.map((it, i) => `<button type="button" data-i="${i}" class="${it.elegida !== null ? "answered" : ""} ${i === s.indice ? "current" : ""} ${it.marcada ? "flagged" : ""}">${i + 1}</button>`).join("")}
      </div>
    </section>`;

  $app.querySelectorAll(".option").forEach((b) => b.addEventListener("click", () => {
    item.elegida = Number(b.dataset.pos);
    if (s.inmediata) item.revelada = true;
    pintarSesion();
  }));
  const ir = (i) => { s.indice = Math.max(0, Math.min(s.items.length - 1, i)); pintarSesion(); window.scrollTo(0, 0); };
  document.getElementById("btn-prev")?.addEventListener("click", () => ir(s.indice - 1));
  document.getElementById("btn-next")?.addEventListener("click", () => ir(s.indice + 1));
  document.getElementById("btn-finish")?.addEventListener("click", confirmarFin);
  document.getElementById("btn-finish2")?.addEventListener("click", confirmarFin);
  $app.querySelectorAll(".palette button").forEach((b) => b.addEventListener("click", () => ir(Number(b.dataset.i))));
  document.getElementById("btn-fav").addEventListener("click", () => {
    const i = estado.favoritas.indexOf(q.id);
    if (i >= 0) estado.favoritas.splice(i, 1); else estado.favoritas.push(q.id);
    guardarEstado(); pintarSesion();
  });
  document.getElementById("btn-flag").addEventListener("click", () => { item.marcada = !item.marcada; pintarSesion(); });
  document.getElementById("btn-revelar")?.addEventListener("click", () => { item.revelada = true; pintarSesion(); });
}

function confirmarFin() {
  const sinResponder = sesion.items.filter((i) => i.elegida === null).length;
  if (sinResponder && !confirm(`Quedan ${sinResponder} preguntas sin responder (no penalizan). ¿Terminar y corregir?`)) return;
  terminarSesion();
}

function puntuar(items, penaliza) {
  let aciertos = 0, fallos = 0, blancos = 0;
  for (const it of items) {
    if (it.elegida === null) blancos++;
    else if (it.orden[it.elegida] === it.q.correcta) aciertos++;
    else fallos++;
  }
  const neto = penaliza ? aciertos - fallos / 3 : aciertos;
  return { aciertos, fallos, blancos, neto, total: items.length, pct: items.length ? Math.round((aciertos / items.length) * 100) : 0 };
}

function terminarSesion() {
  detenerTemporizador();
  const s = sesion;
  s.terminada = true;
  const r = puntuar(s.items, s.penaliza);
  const segundos = Math.round((Date.now() - s.inicio) / 1000);
  // Registrar historial por pregunta y la sesión
  for (const it of s.items) {
    if (it.elegida === null) continue;
    const ok = it.orden[it.elegida] === it.q.correcta;
    const h = estado.historial[it.q.id] || { ok: 0, ko: 0, ultimo: null, fecha: 0 };
    if (ok) h.ok++; else h.ko++;
    h.ultimo = ok ? "ok" : "ko"; h.fecha = Date.now();
    estado.historial[it.q.id] = h;
  }
  estado.sesiones.unshift({ titulo: s.titulo, fecha: Date.now(), ...r, segundos });
  estado.sesiones = estado.sesiones.slice(0, 50);
  guardarEstado();

  const partes = s.corteParte ? [
    { nombre: `Primera parte (${s.corteParte})`, r: puntuar(s.items.slice(0, s.corteParte), s.penaliza) },
    { nombre: `Supuesto práctico (${s.items.length - s.corteParte})`, r: puntuar(s.items.slice(s.corteParte), s.penaliza) },
  ] : null;

  $app.innerHTML = `
    <section class="card">
      <h2 style="text-align:center">${esc(s.titulo)}</h2>
      <div class="score-big">${r.pct} %</div>
      <p class="score-sub">${r.aciertos} aciertos de ${r.total} · tiempo ${fmtTiempo(segundos)}</p>
      <div class="result-grid">
        <div class="result-box"><b style="color:var(--ok)">${r.aciertos}</b><span>Aciertos</span></div>
        <div class="result-box"><b style="color:var(--bad)">${r.fallos}</b><span>Fallos</span></div>
        <div class="result-box"><b>${r.blancos}</b><span>En blanco</span></div>
        <div class="result-box"><b>${r.neto.toFixed(2).replace(".", ",")}</b><span>${s.penaliza ? "Nota neta (A − E/3)" : "Puntuación"}</span></div>
      </div>
      ${partes ? partes.map((p) => `<div class="list-item"><div><b>${p.nombre}</b>
        <div class="muted small">${p.r.aciertos}✓ · ${p.r.fallos}✗ · ${p.r.blancos} en blanco</div></div>
        <b>Neto ${p.r.neto.toFixed(2).replace(".", ",")} / ${p.r.total}</b></div>`).join("") : ""}
      <div class="session-nav">
        <button class="btn" id="btn-otra" type="button">Otro test</button>
        <button class="btn btn-primary" id="btn-inicio2" type="button">Ir al inicio</button>
      </div>
      ${r.fallos ? `<button class="btn btn-block" id="btn-repaso" type="button" style="margin-top:10px">Repasar ahora las ${r.fallos} falladas</button>` : ""}
    </section>
    <section class="card">
      <h2>Revisión pregunta a pregunta</h2>
      ${s.items.map((it, i) => revisionHTML(it, i)).join("")}
    </section>`;
  window.scrollTo(0, 0);
  document.getElementById("btn-inicio2").addEventListener("click", () => { sesion = null; irA("inicio"); });
  document.getElementById("btn-otra").addEventListener("click", () => { sesion = null; irA("practicar"); });
  document.getElementById("btn-repaso")?.addEventListener("click", () => {
    const falladas = s.items.filter((it) => it.elegida !== null && it.orden[it.elegida] !== it.q.correcta).map((it) => it.q);
    iniciarSesion({ titulo: "Repaso de fallos del test", preguntas: falladas, inmediata: true, penaliza: false, supuesto: s.supuesto });
  });
}

function revisionHTML(it, i) {
  const q = it.q;
  const info = TEMA_INFO.get(q.tema);
  const estadoTxt = it.elegida === null ? "⚪ En blanco" : it.orden[it.elegida] === q.correcta ? "✅ Acierto" : "❌ Fallo";
  return `<div class="review-item">
    <div class="q-meta"><span class="tag">${i + 1}. ${estadoTxt}</span>
    ${info ? `<span class="tag">Tema ${q.tema} · ${esc(info.titulo)}</span>` : ""}
    ${q.origen === "oficial" ? `<span class="tag oficial">Oficial</span>` : ""}</div>
    <p class="q-text">${esc(q.pregunta)}</p>
    ${it.orden.map((orig, pos) => `<div class="review-opt ${orig === q.correcta ? "ok" : it.elegida === pos ? "bad" : ""}">
      <b>${LETRAS[pos]})</b> ${esc(q.opciones[orig])}${orig === q.correcta ? " ✓" : it.elegida === pos ? " ✗ (tu respuesta)" : ""}</div>`).join("")}
    ${q.explicacion ? `<p class="small" style="margin-top:8px">${esc(q.explicacion)}</p>` : ""}
    ${q.fuente ? `<p class="small muted">Fuente: ${esc(q.fuente)}</p>` : ""}
  </div>`;
}

/* ---------- Vista: temario ---------- */
function vistaTemario() {
  $app.innerHTML = `
    <section class="card"><h2>Temario oficial 2026</h2>
    <p class="muted">${esc(TEMARIO.convocatoria)}. Pulsa «Practicar» para hacer un test de ese tema (20 preguntas por tema en el banco).</p></section>
    ${TEMARIO.bloques.map((b) => `
    <section class="card"><details class="block" ${b.id === 1 ? "open" : ""}>
      <summary>Bloque ${["I","II","III","IV","V","VI"][b.id-1]} · ${esc(b.nombre)} <span class="muted small">(${b.temas.length} temas)</span></summary>
      ${b.temas.map((t) => {
        const qs = BANCO.filter((q) => q.tema === t.id);
        const vistas = qs.filter((q) => estado.historial[q.id]).length;
        return `<div class="topic"><div class="topic-head">
          <div><b>Tema ${t.id}. ${esc(t.titulo)}</b>
          <p class="programa">${esc(t.programa)}</p>
          <div class="muted small">${qs.length} preguntas · ${vistas} vistas</div>
          <div class="bar"><i style="width:${qs.length ? (vistas / qs.length) * 100 : 0}%"></i></div></div>
          <button class="btn btn-primary" data-tema="${t.id}" data-bloque="${b.id}" type="button">Practicar</button>
        </div></div>`;
      }).join("")}
    </details></section>`).join("")}
    <footer class="foot">Programa según el Anexo III de la convocatoria 2026 y la guía de estudio aportada. La legislación aplicable es la vigente en la fecha del examen.</footer>`;
  $app.querySelectorAll("[data-tema]").forEach((btn) => btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.view === "practicar"));
    vistaPracticar({ bloque: Number(btn.dataset.bloque), tema: btn.dataset.tema });
    window.scrollTo(0, 0);
  }));
}

/* ---------- Vista: progreso ---------- */
function vistaStats() {
  const s = statsGlobales();
  const porBloque = TEMARIO.bloques.map((b) => {
    const qs = BANCO.filter((q) => q.bloque === b.id);
    let ok = 0, ko = 0, vistas = 0;
    for (const q of qs) { const h = estado.historial[q.id]; if (h) { vistas++; ok += h.ok; ko += h.ko; } }
    return { b, total: qs.length, vistas, pct: ok + ko ? Math.round((ok / (ok + ko)) * 100) : null };
  });
  $app.innerHTML = `
    <section class="card"><h2>Tu progreso</h2>
      <div class="result-grid">
        <div class="result-box"><b>${s.vistas}</b><span>Preguntas vistas</span></div>
        <div class="result-box"><b style="color:var(--ok)">${s.aciertos}</b><span>Aciertos totales</span></div>
        <div class="result-box"><b style="color:var(--bad)">${s.fallos}</b><span>Fallos totales</span></div>
        <div class="result-box"><b>${s.pct === null ? "—" : s.pct + " %"}</b><span>% de acierto</span></div>
      </div>
      ${porBloque.map(({ b, total, vistas, pct }) => `<div class="stat-row">
        <div class="stat-head"><span><b>Bloque ${["I","II","III","IV","V","VI"][b.id-1]}</b> · ${esc(b.nombre)}</span>
        <span>${pct === null ? "sin datos" : pct + " % acierto"}</span></div>
        <div class="muted small">${vistas} de ${total} preguntas vistas</div>
        <div class="bar"><i style="width:${total ? (vistas / total) * 100 : 0}%"></i></div></div>`).join("")}
    </section>
    <section class="card"><h2>Historial de tests</h2>
      ${estado.sesiones.length ? estado.sesiones.map((x) => `<div class="list-item">
        <div><b>${esc(x.titulo)}</b><div class="muted small">${fmtFecha(x.fecha)} · ${x.aciertos}✓ ${x.fallos}✗ ${x.blancos} en blanco · ${fmtTiempo(x.segundos || 0)}</div></div>
        <b>${x.pct} %</b></div>`).join("") : `<p class="muted">Todavía no has terminado ningún test.</p>`}
    </section>
    <section class="card"><h2>Datos</h2>
      <p class="muted small">El progreso se guarda solo en este navegador/dispositivo. Cada persona que use la web en su móvil tendrá su propio progreso.</p>
      <button class="btn" id="btn-borrar" type="button">Borrar mi progreso</button>
    </section>`;
  document.getElementById("btn-borrar").addEventListener("click", () => {
    if (!confirm("¿Borrar todo tu progreso, fallos y favoritas de este dispositivo?")) return;
    estado = { historial: {}, favoritas: [], sesiones: [], ajustes: {} };
    guardarEstado(); vistaStats();
  });
}

/* ---------- Instalación PWA y arranque ---------- */
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault(); deferredInstall = e;
  document.getElementById("btn-install").classList.remove("hidden");
});
document.getElementById("btn-install").addEventListener("click", async () => {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  await deferredInstall.userChoice;
  deferredInstall = null;
  document.getElementById("btn-install").classList.add("hidden");
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}

cargarDatos()
  .then(() => irA("inicio"))
  .catch(() => { $app.innerHTML = ""; $app.appendChild(document.getElementById("tpl-error").content.cloneNode(true)); });
