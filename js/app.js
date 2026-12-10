/* App pública: reportar, mapa e informes. */
(function () {
  const $ = id => document.getElementById(id);
  const ESTADOS = Object.keys(CATALOGO);

  /* ================= estado local ================= */
  let dispositivo = store.get("dispositivo", null);
  if (!dispositivo) { dispositivo = uuid(); store.set("dispositivo", dispositivo); }
  let ubic = store.get("ubicacion", null);
  let mis = store.get("mis", []);
  let catSec = store.get("cat_sectores", []);
  const guardarMis = () => store.set("mis", mis);
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}

  if (API.demo) {
    $("demo").hidden = false;
    const pintarRed = () => { $("demoRed").textContent = store.get("demo_sin_red", false) ? "Volver a tener señal" : "Simular sin señal"; };
    $("demoRed").onclick = () => { store.set("demo_sin_red", !store.get("demo_sin_red", false)); pintarRed(); sincronizar(); };
    pintarRed();
  }

  function toast(t, ms) { const el = $("toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, ms || 2800); }

  /* ================= catálogo de sectores ================= */
  /* Sectores de un municipio. Con zona (Iribarren Norte, etc.) solo los de esa zona más los que agregue la asociación. */
  const BASE = typeof SECTORES_BASE !== "undefined" ? SECTORES_BASE : [];
  const RETIRADOS = new Set((typeof SECTORES_RETIRADOS !== "undefined" ? SECTORES_RETIRADOS : []).map(claveSector));
  function sectoresDe(estado, municipio, zona) {
    const base = BASE.filter(x => x.estado === estado && x.municipio === municipio);
    const enBase = new Set(base.map(x => claveSector(x.nombre)));
    const viejos = new Set((typeof SECTORES_V5 !== "undefined" ? SECTORES_V5 : []).filter(x => x.municipio === municipio).map(x => claveSector(x.nombre)));
    const s = base.filter(x => !zona || x.zona === zona).map(x => x.nombre)
      .concat(catSec.filter(x => x.estado === estado && x.municipio === municipio && !enBase.has(claveSector(x.nombre)) && !RETIRADOS.has(claveSector(x.nombre)) && !(estado === "Lara" && (municipio === "Iribarren" || viejos.has(claveSector(x.nombre))))).map(x => x.nombre));
    const vistos = new Set(); return s.filter(n => { const k = claveSector(n); if (vistos.has(k)) return false; vistos.add(k); return true; }).sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
  }
  const zonasDe = (estado, municipio) => (typeof ZONAS !== "undefined" && ZONAS[estado + "|" + municipio]) || null;
  const nombreMun = u => u.municipio + (u.zona ? " " + u.zona : "");
  async function refrescarCatalogo() {
    try { const c = await API.catalogo(); catSec = c; store.set("cat_sectores", c); if (!$("setup").hidden) llenarSectores(); } catch (e) {}
  }

  /* ================= ubicación ================= */
  const uEst = $("uEst"), uMun = $("uMun"), uSec = $("uSec");
  ESTADOS.forEach(e => uEst.add(new Option(e, e)));
  const norm = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  let elegido = null;
  function llenarMunicipios() {
    uMun.innerHTML = ""; uMun.add(new Option("Elige tu municipio", ""));
    CATALOGO[uEst.value].forEach(m => { const z = zonasDe(uEst.value, m); if (z) z.forEach(x => uMun.add(new Option(m + " " + x, m + "|" + x))); else uMun.add(new Option(m, m)); });
    llenarSectores();
  }
  const munSel = () => { const [m, z] = uMun.value.split("|"); return { municipio: m, zona: z || null }; };
  function llenarSectores() {
    const lista = uMun.value ? sectoresDe(uEst.value, munSel().municipio, munSel().zona) : [];
    const q = norm(uSec.value.trim()), palabras = q.split(/\s+/).filter(Boolean);
    const box = $("uSug");
    if (!uMun.value) { box.innerHTML = ""; return; }
    if (!lista.length) { box.innerHTML = '<p>No tenemos la lista de sectores de este municipio. Escribe el nombre de tu sector.</p>'; return; }
    const hits = palabras.length ? lista.filter(s => palabras.every(p => norm(s).includes(p))) : lista;
    const marcar = s => { if (!palabras.length) return esc(s); let out = esc(s); palabras.forEach(p => { const i = norm(out).indexOf(p); if (i >= 0) out = out.slice(0, i) + "<mark>" + out.slice(i, i + p.length) + "</mark>" + out.slice(i + p.length); }); return out; };
    box.innerHTML = hits.slice(0, 40).map((s, i) => `<button type="button" role="option" data-i="${i}" aria-selected="${s === elegido}">${marcar(s)}</button>`).join("") +
      (hits.length ? "" : '<p>Ningún sector coincide. Si escribiste bien tu sector, guárdalo así y la asociación lo agregará a la lista.</p>');
    box.querySelectorAll("button").forEach(b => b.onclick = () => { elegido = hits[+b.dataset.i]; uSec.value = elegido; llenarSectores(); });
  }
  uEst.onchange = () => { elegido = null; uSec.value = ""; llenarMunicipios(); };
  uMun.onchange = () => { elegido = null; uSec.value = ""; llenarSectores(); };
  uSec.oninput = () => { elegido = null; llenarSectores(); };
  function abrirSetup() {
    $("setup").hidden = false; $("principal").hidden = true; $("uCancelar").hidden = !ubic || !!ubic.revisar; $("uErr").hidden = true;
    uEst.value = ubic ? ubic.estado : "Lara"; llenarMunicipios();
    if (ubic) {
      uMun.value = ubic.municipio + (ubic.zona ? "|" + ubic.zona : ""); if (!uMun.value) uMun.value = "";
      if (!ubic.revisar) { elegido = ubic.sector; uSec.value = ubic.sector; }
      llenarSectores();
    }
    $("uAviso").hidden = !(ubic && ubic.revisar);
  }
  $("uGuardar").onclick = () => {
    const err = t => { $("uErr").textContent = t; $("uErr").hidden = false; };
    if (!uMun.value) return err("Elige tu municipio.");
    const sector = uSec.value.trim().replace(/\s+/g, " ");
    if (sector.length < 2) return err("Busca y toca tu sector, o escribe su nombre.");
    ubic = { estado: uEst.value, municipio: munSel().municipio, zona: munSel().zona, sector };
    store.set("ubicacion", ubic); pintarPrincipal(); toast("Ubicación guardada");
  };
  $("uCancelar").onclick = () => { if (ubic && ubic.revisar) return; pintarPrincipal(); };
  /* La lista de sectores de Lara cambió: quien tenga un nombre viejo o Iribarren sin zona elige otra vez. */
  const ubicacionV5Retirada = u => u.estado === "Lara" && (typeof SECTORES_V5 !== "undefined" && SECTORES_V5.some(x => x.municipio === u.municipio && claveSector(x.nombre) === claveSector(u.sector))) && !BASE.some(x => x.estado === u.estado && x.municipio === u.municipio && (!u.zona || x.zona === u.zona) && claveSector(x.nombre) === claveSector(u.sector));
  if (ubic && !ubic.revisar && (RETIRADOS.has(claveSector(ubic.sector)) || ubicacionV5Retirada(ubic) || (zonasDe(ubic.estado, ubic.municipio) && !ubic.zona))) { ubic.revisar = true; store.set("ubicacion", ubic); }
  $("uCambiar").onclick = abrirSetup;

  /* ================= hoja inferior ================= */
  function abrirHoja(html, alListo) {
    $("hoja").innerHTML = html; $("velo").hidden = false; alListo && alListo($("hoja"));
    const f = $("hoja").querySelector("input,select,button"); f && f.focus({ preventScroll: true });
  }
  function cerrarHoja() { $("velo").hidden = true; $("hoja").innerHTML = ""; }
  $("velo").addEventListener("click", e => { if (e.target === $("velo")) cerrarHoja(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("velo").hidden) cerrarHoja(); });
  const ahoraHM = () => horaCcs(Date.now());
  const camposFecha = (pref, titulo, fecha, hora) => `<div class="row2"><label class="f" for="${pref}F">${titulo} · día<input type="date" id="${pref}F" value="${fecha}" max="${hoyCcs()}"></label><label class="f" for="${pref}H">Hora<input type="time" id="${pref}H" value="${hora}"></label></div>`;
  const radiosAlcance = `<div class="radios"><label><input type="radio" name="alc" value="sector" checked><span><b>En todo el sector</b><small>Los vecinos tampoco tienen luz.</small></span></label><label><input type="radio" name="alc" value="casa"><span><b>Solo en mi casa</b><small>Puede ser el breaker o la acometida. Se guarda, pero no cuenta en los informes.</small></span></label></div>`;
  const leerISO = (h, pref) => { const f = h.querySelector("#" + pref + "F").value, t = h.querySelector("#" + pref + "H").value; return f && t ? isoDesde(f, t) : null; };
  const errHoja = (h, t) => { const e = h.querySelector(".err"); e.textContent = t; e.hidden = false; };
  const futuro = iso => new Date(iso).getTime() > Date.now() + 2 * 60e3;

  function nuevo(tipo, alcance, inicio, fin) {
    const r = { id: uuid(), dispositivo, tipo, alcance, estado: ubic.estado, municipio: ubic.municipio, sector: ubic.sector, inicio, fin: fin || null, envio: "cola", creadoLocal: new Date().toISOString() };
    mis.unshift(r); if (mis.length > 200) mis.length = 200; guardarMis(); pintarPrincipal(); sincronizar();
    return r;
  }

  $("bCorte").onclick = () => abrirHoja(`<h3>Se fue la luz</h3><p class="small muted">${esc(ubic.sector)} · ${esc(nombreMun(ubic))}</p>${camposFecha("i", "Se fue", hoyCcs(), ahoraHM())}${radiosAlcance}<p class="err" hidden></p><button class="btn block" id="hOk">Registrar corte</button><button class="btn ghost block" id="hNo">Cancelar</button>`, h => {
    h.querySelector("#hNo").onclick = cerrarHoja;
    h.querySelector("#hOk").onclick = () => {
      const ini = leerISO(h, "i"); if (!ini) return errHoja(h, "Indica el día y la hora.");
      if (futuro(ini)) return errHoja(h, "La hora no puede ser en el futuro.");
      const alc = h.querySelector("input[name=alc]:checked").value;
      cerrarHoja(); nuevo("corte", alc, ini, null);
      toast(alc === "casa" ? "Guardado como falla solo de tu casa" : "Corte registrado. Avísanos cuando llegue la luz.", 3500);
    };
  });
  $("bFluct").onclick = () => abrirHoja(`<h3>Fluctuación</h3><p class="small muted">Bajones, subidas o parpadeos de la luz sin que se vaya del todo.</p>${camposFecha("i", "Cuándo", hoyCcs(), ahoraHM())}<p class="err" hidden></p><button class="btn block" id="hOk">Registrar fluctuación</button><button class="btn ghost block" id="hNo">Cancelar</button>`, h => {
    h.querySelector("#hNo").onclick = cerrarHoja;
    h.querySelector("#hOk").onclick = () => {
      const ini = leerISO(h, "i"); if (!ini) return errHoja(h, "Indica el día y la hora.");
      if (futuro(ini)) return errHoja(h, "La hora no puede ser en el futuro.");
      cerrarHoja(); nuevo("fluctuacion", "sector", ini, null); toast("Fluctuación registrada");
    };
  });
  $("bPasado").onclick = () => abrirHoja(`<h3>Corte que ya terminó</h3>${camposFecha("i", "Se fue", hoyCcs(), "")}${camposFecha("f", "Llegó", hoyCcs(), "")}${radiosAlcance}<p class="err" hidden></p><button class="btn block" id="hOk">Registrar corte</button><button class="btn ghost block" id="hNo">Cancelar</button>`, h => {
    h.querySelector("#hNo").onclick = cerrarHoja;
    h.querySelector("#hOk").onclick = () => {
      const ini = leerISO(h, "i"), fin = leerISO(h, "f");
      if (!ini || !fin) return errHoja(h, "Indica día y hora de salida y de llegada.");
      if (futuro(fin)) return errHoja(h, "La hora de llegada no puede ser en el futuro.");
      if (new Date(fin) <= new Date(ini)) return errHoja(h, "La luz tiene que llegar después de irse. Revisa el día de llegada.");
      if (new Date(fin) - new Date(ini) > 10 * 864e5) return errHoja(h, "Un corte no puede durar más de 10 días.");
      const alc = h.querySelector("input[name=alc]:checked").value;
      cerrarHoja(); nuevo("corte", alc, ini, fin); toast("Corte de " + fmtCorto(Math.round((new Date(fin) - new Date(ini)) / 60e3)) + " registrado");
    };
  });
  function cerrarCorte(id) {
    const r = mis.find(x => x.id === id); if (!r) return;
    abrirHoja(`<h3>Llegó la luz</h3><p class="small muted">Se fue el ${fechaCcs(r.inicio).split("-").reverse().join("/")} a las ${hora12(horaCcs(r.inicio))}.</p>${camposFecha("f", "Llegó", hoyCcs(), ahoraHM())}<p class="err" hidden></p><button class="btn block" id="hOk">Guardar hora de llegada</button><button class="btn ghost block" id="hSin">No sé a qué hora llegó</button><button class="btn ghost block" id="hNo">Cancelar</button>`, h => {
      h.querySelector("#hNo").onclick = cerrarHoja;
      h.querySelector("#hSin").onclick = () => { r.sinHora = true; guardarMis(); cerrarHoja(); pintarPrincipal(); toast("Listo. El corte cuenta, pero sin duración."); };
      h.querySelector("#hOk").onclick = () => {
        const fin = leerISO(h, "f"); if (!fin) return errHoja(h, "Indica el día y la hora.");
        if (futuro(fin)) return errHoja(h, "La hora no puede ser en el futuro.");
        if (new Date(fin) <= new Date(r.inicio)) return errHoja(h, "La hora de llegada es anterior a la salida. Si llegó al día siguiente, cambia el día.");
        if (new Date(fin) - new Date(r.inicio) > 10 * 864e5) return errHoja(h, "Un corte no puede durar más de 10 días.");
        r.fin = fin; if (r.envio !== "mal") r.envio = "cola"; guardarMis(); cerrarHoja(); pintarPrincipal(); sincronizar();
        toast("Listo: " + fmtCorto(Math.round((new Date(fin) - new Date(r.inicio)) / 60e3)) + " sin luz");
      };
    });
  }

  /* ================= pantalla principal ================= */
  const pendientes = () => mis.filter(r => r.tipo === "corte" && !r.fin && !r.sinHora && r.envio !== "mal");
  function pintarPrincipal() {
    if (!ubic || ubic.revisar) { if ($("setup").hidden) abrirSetup(); return; }
    $("setup").hidden = true; $("principal").hidden = false;
    $("uTxt").textContent = ubic.sector; $("uTxt2").textContent = nombreMun(ubic) + ", " + ubic.estado;
    const pend = pendientes();
    $("pendientes").innerHTML = pend.map(r => {
      const min = Math.max(0, Math.round((Date.now() - new Date(r.inicio)) / 60e3));
      const hoy = fechaCcs(r.inicio) === hoyCcs();
      return `<div class="pend"><div class="t">Sin luz desde ${hoy ? "las " : "el " + fechaCcs(r.inicio).slice(8) + "/" + fechaCcs(r.inicio).slice(5, 7) + " a las "}${hora12(horaCcs(r.inicio))}</div>
        <div class="small muted">${esc(r.sector)}${r.alcance === "casa" ? " · solo mi casa" : ""} · llevas ${fmtCorto(min - min % 5)}</div>
        <div class="ask">¿Ya llegó la luz?</div>
        <button class="btn block" data-cerrar="${r.id}">Sí, llegó la luz</button></div>`;
    }).join("");
    $("pendientes").hidden = !pend.length;
    $("pendientes").querySelectorAll("[data-cerrar]").forEach(b => b.onclick = () => cerrarCorte(b.dataset.cerrar));
    /* Mis reportes: los de hoy, más los de otros días que siguen abiertos, en espera o rechazados. */
    const hoyD = hoyCcs();
    const ult = mis.filter(r => fechaCcs(r.inicio) === hoyD || fechaCcs(r.creadoLocal || r.inicio) === hoyD || r.envio !== "ok" || (r.tipo === "corte" && !r.fin && !r.sinHora)).slice(0, 30);
    $("histCard").hidden = !ult.length;
    $("hist").innerHTML = ult.map(r => {
      const d = r.fin ? fmtCorto(Math.round((new Date(r.fin) - new Date(r.inicio)) / 60e3)) : (r.tipo === "corte" ? (r.sinHora ? "sin hora de llegada" : "en curso") : "");
      const est = r.envio === "ok" ? '<span class="estado-envio ok">Enviado</span>' : r.envio === "mal" ? '<span class="estado-envio mal" title="' + esc(r.error || "") + '">Rechazado</span>' : '<span class="estado-envio cola">En espera</span>';
      return `<div class="it"><span class="dot ${r.tipo === "fluctuacion" ? "f" : ""}"></span><span><b>${r.tipo === "corte" ? "Corte" : "Fluctuación"}</b> · ${fechaCcs(r.inicio).slice(8)}/${fechaCcs(r.inicio).slice(5, 7)} ${hora12(horaCcs(r.inicio))}${d ? " · " + d : ""}${r.alcance === "casa" ? ' <span class="chip">solo mi casa</span>' : ""}${r.envio === "mal" ? '<br><span class="small" style="color:var(--bad)">' + esc((r.error || "").replace("RECHAZO: ", "")) + "</span>" : ""}</span>${est}</div>`;
    }).join("");
    pintarSync();
    try { if (navigator.setAppBadge) pend.length ? navigator.setAppBadge(pend.length) : navigator.clearAppBadge(); } catch (e) {}
    document.title = (pend.length ? "(" + pend.length + ") " : "") + "Activos por la Luz";
  }
  function pintarSync() {
    const n = mis.filter(r => r.envio === "cola").length, el = $("sync");
    el.textContent = n ? pl(n, "reporte en espera", "reportes en espera") : "Todo enviado";
    el.classList.toggle("espera", n > 0);
    el.title = n ? "Se enviarán solos cuando vuelva la conexión" : "";
  }

  /* ================= envío y cola sin conexión ================= */
  let enviando = false;
  async function sincronizar() {
    if (enviando) return; enviando = true;
    let enviados = 0;
    try {
      for (const r of mis.filter(x => x.envio === "cola").reverse()) {
        try { await API.enviar(r); r.envio = "ok"; delete r.error; enviados++; }
        catch (e) { if (e.permanente) { r.envio = "mal"; r.error = e.message; } else break; }
        guardarMis();
      }
    } finally { enviando = false; pintarPrincipal(); }
    if (enviados > 1 && document.visibilityState === "visible") toast(pl(enviados, "reporte enviado", "reportes enviados"));
    if (enviados) invalidarDatos();
  }
  window.addEventListener("online", sincronizar);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { sincronizar(); pintarPrincipal(); } });
  setInterval(() => { if (mis.some(r => r.envio === "cola")) sincronizar(); }, 20000);
  setInterval(() => { if (!$("principal").hidden) pintarPrincipal(); }, 60000);

  /* ================= instalar ================= */
  let promptInstalar = null;
  const instalada = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); promptInstalar = e; $("instalar").hidden = false; $("bInstalar").hidden = false; });
  $("bInstalar").onclick = async () => { if (!promptInstalar) return; promptInstalar.prompt(); await promptInstalar.userChoice; promptInstalar = null; $("instalar").hidden = true; };
  if (!instalada() && /iphone|ipad|ipod/i.test(navigator.userAgent)) { $("instalar").hidden = false; $("instTxt").textContent = "En Safari, toca el botón Compartir y luego \"Agregar a inicio\". Así funciona sin internet."; }
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  /* ================= pestañas ================= */
  let vista = "reportar";
  function irA(v) {
    vista = v;
    document.querySelectorAll("nav.bottom button").forEach(b => { if (b.dataset.v === v) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
    ["reportar", "mapa", "informes"].forEach(x => $("v-" + x).hidden = x !== v);
    if (v === "mapa") iniciarMapa(); if (v === "informes") pintarInforme();
    window.scrollTo(0, 0);
  }
  document.querySelectorAll("nav.bottom button").forEach(b => b.onclick = () => irA(b.dataset.v));

  /* ================= datos compartidos (con copia sin conexión) ================= */
  const memo = new Map();
  function invalidarDatos() { memo.clear(); if (vista === "mapa" && mapaListo) cargarDia(); if (vista === "informes") pintarInforme(); }
  async function conCache(clave, fn, maxEdadMs) {
    const m = memo.get(clave); if (m && Date.now() - m.t < maxEdadMs) return m;
    try { const data = await fn(); const v = { data, t: Date.now(), offline: false }; memo.set(clave, v); store.set("c:" + clave, { data, t: v.t }); limpiarCache(); return v; }
    catch (e) { const c = store.get("c:" + clave, null); if (c) return { data: c.data, t: c.t, offline: true }; throw e; }
  }
  function limpiarCache() {
    try { const ks = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith("c:ev:")) ks.push(k); } ks.sort().slice(0, Math.max(0, ks.length - 4)).forEach(k => localStorage.removeItem(k)); } catch (e) {}
  }
  const eventosDesde = (dia) => conCache("ev:" + dia, () => API.eventos(sumarDias(dia, -1), dia), dia === hoyCcs() ? 60e3 : 600e3);
  const resumenMensual = () => conCache("rm", () => API.resumenMensual(), 600e3);
  const resumenDiario = anio => conCache("rd:" + anio, () => API.resumenDiario(anio + "-01-01"), 600e3);
  const notaOffline = v => v.offline ? "Sin conexión: mostrando datos guardados del " + fechaCcs(v.t).split("-").reverse().join("/") + " a las " + hora12(horaCcs(v.t)) + "." : "";

  /* ================= MAPA ================= */
  let mapaListo = false, MUNGEO = null, ESTGEO = null, gMun, gEst, gFl, path, DIA = API.demo ? "2026-09-30" : hoyCcs(), T = 0, EV = [], SPARK = [], SCOPE = "Venezuela";
  const lit = t => d3.interpolateRgb("#F4B23E", "#1B2238")(t);
  async function iniciarMapa() {
    if (mapaListo) { cargarDia(); return; }
    if (!window.d3) { setTimeout(iniciarMapa, 150); return; }
    try {
      [MUNGEO, ESTGEO] = await Promise.all([fetch("data/municipios.json").then(r => r.json()), fetch("data/estados.json").then(r => r.json())]);
    } catch (e) { $("mAviso").textContent = "No se pudo cargar el mapa. Abre la app una vez con internet."; return; }
    mapaListo = true;
    const svg = d3.select("#map"); gMun = svg.append("g"); gEst = svg.append("g"); gFl = svg.append("g");
    const sc = $("mScope"); ["Venezuela", ...ESTADOS].forEach(s => sc.add(new Option(s === "Venezuela" ? "Toda Venezuela" : s, s)));
    sc.onchange = () => { SCOPE = sc.value; dibujarMapa(); actualizar(); };
    $("mDia").max = hoyCcs(); $("mDia").value = DIA;
    $("mDia").onchange = e => { if (e.target.value) { DIA = e.target.value; cargarDia(); } };
    $("slider").oninput = () => { T = +$("slider").value; actualizar(); };
    let timer = null;
    $("play").onclick = () => {
      if (timer) { clearInterval(timer); timer = null; $("play").textContent = "▶"; return; }
      $("play").textContent = "❚❚"; const max = +$("slider").max;
      timer = setInterval(() => { T = T + 15 > max ? 0 : T + 15; $("slider").value = T; actualizar(); }, 200);
    };
    dibujarMapa(); cargarDia();
  }
  function dibujarMapa() {
    const feats = SCOPE === "Venezuela" ? MUNGEO.features : MUNGEO.features.filter(f => f.properties.e === SCOPE);
    const proj = d3.geoMercator().fitExtent([[10, 10], [790, 550]], { type: "FeatureCollection", features: feats });
    path = d3.geoPath(proj);
    gMun.selectAll("path").data(feats, d => d.properties.e + "|" + d.properties.n).join("path").attr("class", "mun").attr("d", path)
      .on("mousemove", mostrarTip).on("mouseleave", () => $("tip").hidden = true)
      .on("click", (ev, d) => { if (SCOPE === "Venezuela") { SCOPE = d.properties.e; $("mScope").value = SCOPE; dibujarMapa(); actualizar(); } else mostrarTip(ev, d); });
    gEst.selectAll("path").data(SCOPE === "Venezuela" ? ESTGEO.features : []).join("path").attr("class", "est").attr("d", path);
  }
  async function cargarDia() {
    const hoy = DIA === hoyCcs(); const ahoraMin = minutoDelDia(Date.now());
    $("slider").max = hoy ? ahoraMin - ahoraMin % 5 : 1435;
    $("mAviso").textContent = "Cargando…";
    try {
      const v = await eventosDesde(DIA); EV = v.data;
      $("mAviso").textContent = notaOffline(v) || "Según los reportes recibidos. Los que llegan tarde se suman cuando se envían.";
      if (!EV.some(e => e.fecha === DIA)) {
        const rd = await resumenDiario(DIA.slice(0, 4)).catch(() => ({ data: [] }));
        const h = rd.data.filter(x => x.fecha === DIA && x.con_detalle === false);
        if (h.length) $("mAviso").textContent = "Para este día solo hay totales de la planilla (" + pl(h.reduce((s, x) => s + +x.cortes, 0), "corte", "cortes") + "), sin la hora ni el sector de cada corte. El mapa tiene detalle desde el 28-9-2026.";
      }
    } catch (e) { EV = []; $("mAviso").textContent = "Sin conexión y sin datos guardados de este día."; }
    calcularSpark();
    if (hoy) T = +$("slider").max; else { let mi = 0; SPARK.forEach((n, i) => { if (n > SPARK[mi]) mi = i; }); T = mi * 5; }
    $("slider").value = T; actualizar();
  }
  const dentro = e => SCOPE === "Venezuela" || e.estado === SCOPE;
  function fueraEn(absMs) {
    const out = {};
    for (const e of EV) {
      if (e.tipo !== "corte" || !dentro(e)) continue;
      const s = new Date(e.inicio).getTime(); const fin = e.fin ? new Date(e.fin).getTime() : Math.min(s + 12 * 3600e3, Date.now());
      if (s <= absMs && absMs < fin) { const k = e.estado + "|" + e.municipio; (out[k] || (out[k] = new Set())).add(claveSector(e.sector)); }
    }
    return out;
  }
  const absDe = (dia, min) => new Date(isoDesde(dia, pad(Math.floor(min / 60)) + ":" + pad(min % 60))).getTime();
  function calcularSpark() { SPARK = []; for (let t = 0; t < 1440; t += 5) { const o = fueraEn(absDe(DIA, t)); let n = 0; for (const k in o) n += o[k].size; SPARK.push(n); } }
  let ESTADO_AHORA = {};
  function denominador(k) { const [e, m] = k.split("|"); return Math.max(3, sectoresDe(e, m).length); }
  function actualizar() {
    const d = new Date(DIA + "T12:00:00Z");
    $("cDate").textContent = DIAS[d.getUTCDay()] + " " + d.getUTCDate() + " de " + MESES[d.getUTCMonth()] + " de " + d.getUTCFullYear();
    $("cTime").textContent = hora12(pad(Math.floor(T / 60)) + ":" + pad(T % 60));
    const abs = absDe(DIA, T); const out = fueraEn(abs);
    const delDia = {}; let totDia = 0; const fl = new Set();
    for (const e of EV) {
      if (!dentro(e) || e.fecha !== DIA) continue; const k = e.estado + "|" + e.municipio;
      if (e.tipo === "corte") { delDia[k] = (delDia[k] || 0) + 1; totDia++; }
      else { const s = new Date(e.inicio).getTime(); if (s <= abs && s > abs - 3600e3) fl.add(k); }
    }
    ESTADO_AHORA = {}; let tot = 0; const filas = [];
    for (const k in out) { const n = out[k].size; tot += n; filas.push([k, n]); }
    gMun.selectAll("path").attr("fill", f => {
      const k = f.properties.e + "|" + f.properties.n; const n = out[k] ? out[k].size : 0; ESTADO_AHORA[k] = { n, dia: delDia[k] || 0 };
      return n ? lit(Math.min(1, .28 + .72 * Math.sqrt(n / Math.max(n, denominador(k))))) : "#F4B23E";
    });
    const flF = MUNGEO.features.filter(f => fl.has(f.properties.e + "|" + f.properties.n) && (SCOPE === "Venezuela" || f.properties.e === SCOPE));
    gFl.selectAll("circle").data(flF, f => f.properties.e + "|" + f.properties.n).join("circle").attr("class", "flick").attr("r", SCOPE === "Venezuela" ? 3.5 : 7)
      .attr("cx", f => path.centroid(f)[0]).attr("cy", f => path.centroid(f)[1]).attr("pointer-events", "none");
    $("sOut").textContent = tot; $("sMun").textContent = filas.length; $("sDay").textContent = totDia; $("sFl").textContent = flF.length;
    filas.sort((a, b) => b[1] - a[1]);
    $("top").innerHTML = filas.length ? filas.slice(0, 6).map(([k, n]) => { const [e, m] = k.split("|"); const den = Math.max(n, denominador(k)); return `<li><span>${esc(m)} <span class="muted">· ${esc(e)}</span></span><span class="num">${n} ${n === 1 ? "sector" : "sectores"}</span><span class="b"><i style="width:${Math.round(100 * n / den)}%"></i></span></li>`; }).join("") : '<li class="muted small">Ningún sector reporta corte a esta hora.</li>';
    pintarSpark();
  }
  function pintarSpark() {
    const s = d3.select("#spark"); s.selectAll("*").remove();
    const max = Math.max(1, d3.max(SPARK)); const x = d3.scaleLinear([0, 287], [2, 318]), y = d3.scaleLinear([0, max], [66, 8]);
    const lim = DIA === hoyCcs() ? Math.floor(+$("slider").max / 5) : 287; const datos = SPARK.slice(0, lim + 1);
    s.append("path").attr("d", d3.area().x((d, i) => x(i)).y0(66).y1(d => y(d)).curve(d3.curveMonotoneX)(datos)).attr("fill", "#8C9AE0").attr("fill-opacity", .25);
    s.append("path").attr("d", d3.line().x((d, i) => x(i)).y(d => y(d)).curve(d3.curveMonotoneX)(datos)).attr("fill", "none").attr("stroke", "#8C9AE0").attr("stroke-width", 1.5);
    s.append("line").attr("x1", 2).attr("x2", 318).attr("y1", 66).attr("y2", 66).attr("stroke", "#28334F");
    [0, 6, 12, 18].forEach(h => s.append("text").attr("x", x(h * 12)).attr("y", 80).attr("fill", "#99A0B6").attr("font-size", 10).attr("text-anchor", h ? "middle" : "start").text(h === 0 ? "12 a. m." : h === 12 ? "12 p. m." : (h % 12) + (h < 12 ? " a. m." : " p. m.")));
    s.append("text").attr("x", 318).attr("y", 10).attr("fill", "#99A0B6").attr("font-size", 10).attr("text-anchor", "end").text("máx. " + max + (max === 1 ? " sector" : " sectores"));
    const ci = Math.floor(T / 5); s.append("line").attr("x1", x(ci)).attr("x2", x(ci)).attr("y1", 6).attr("y2", 66).attr("stroke", "#F4B23E").attr("stroke-width", 1.5);
    s.append("circle").attr("cx", x(ci)).attr("cy", y(SPARK[ci] || 0)).attr("r", 3.5).attr("fill", "#F4B23E");
  }
  function mostrarTip(ev, f) {
    const box = document.querySelector(".mapbox").getBoundingClientRect(); const k = f.properties.e + "|" + f.properties.n; const s = ESTADO_AHORA[k] || { n: 0, dia: 0 };
    $("tip").innerHTML = `<b>${esc(f.properties.n)}</b>${esc(f.properties.e)}<br>${s.n ? pl(s.n, "sector sin luz", "sectores sin luz") : "Sin cortes reportados"} a esta hora<br>${pl(s.dia, "corte reportado", "cortes reportados")} en el día`;
    $("tip").hidden = false; let x = ev.clientX - box.left + 14, y = ev.clientY - box.top + 14; if (x > box.width - 250) x -= 260; $("tip").style.left = x + "px"; $("tip").style.top = y + "px";
  }

  /* ================= INFORMES ================= */
  let TIPO = "d";
  const iScope = $("iScope"); ["Venezuela", ...ESTADOS].forEach(s => iScope.add(new Option(s === "Venezuela" ? "Venezuela (por estado)" : s, s)));
  iScope.value = store.get("inf_alcance", "Lara");
  $("iDia").max = hoyCcs(); $("iDia").value = API.demo ? "2026-09-30" : hoyCcs();
  (function () { const h = hoyCcs(); let y = +h.slice(0, 4), m = +h.slice(5, 7); for (let i = 0; i < 24; i++) { $("iMes").add(new Option(cap(MESES[m - 1]) + " " + y, y + "-" + m)); m--; if (!m) { m = 12; y--; } } $("iMes").selectedIndex = 1; })();
  iScope.onchange = () => { store.set("inf_alcance", iScope.value); pintarInforme(); };
  $("iDia").onchange = pintarInforme; $("iMes").onchange = pintarInforme;
  document.querySelectorAll("#iTipo button").forEach(b => b.onclick = () => { TIPO = b.dataset.k; document.querySelectorAll("#iTipo button").forEach(x => x.setAttribute("aria-pressed", x === b)); $("iDiaW").hidden = TIPO !== "d"; $("iMesW").hidden = TIPO !== "m"; pintarInforme(); });
  function botonCopiar(cont) {
    cont.querySelectorAll("[data-copiar]").forEach(b => b.onclick = () => {
      const el = cont.querySelector("#" + b.dataset.copiar); const sel = () => { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); toast("Texto seleccionado: cópialo desde el menú"); };
      try { navigator.clipboard.writeText(el.textContent).then(() => toast("Copiado. Pégalo en WhatsApp."), sel); } catch (e) { sel(); }
    });
  }
  let turno = 0;
  async function pintarInforme() {
    const cont = $("iCont"), mio = ++turno; cont.innerHTML = '<p class="cargando">Calculando…</p>';
    const alcance = iScope.value;
    try {
      if (TIPO === "d") {
        const dia = $("iDia").value || hoyCcs(); const anio = dia.slice(0, 4);
        const [v, rd] = await Promise.all([eventosDesde(dia), resumenDiario(anio).catch(() => ({ data: [] }))]);
        if (mio !== turno) return;
        const porDia = {}; rd.data.forEach(x => { if (x.fecha < dia && (alcance === "Venezuela" || x.estado === alcance)) porDia[x.fecha] = (porDia[x.fecha] || 0) + +x.minutos; });
        const maxPrevio = Math.max(0, ...Object.values(porDia));
        const ev = v.data.filter(e => e.fecha === dia);
        const filasHist = rd.data.filter(x => x.fecha === dia && x.con_detalle === false && (alcance === "Venezuela" || x.estado === alcance));
        if (!ev.some(e => alcance === "Venezuela" || e.estado === alcance) && filasHist.length) {
          const r = textoDiarioTotales({ filas: filasHist, alcance, fecha: dia, maxPrevioAnio: maxPrevio }), t = r.t;
          cont.innerHTML = `${v.offline ? '<p class="aviso">' + notaOffline(v) + "</p>" : ""}<div class="repout"><div class="wa"><button class="btn ghost" data-copiar="dTxt">Copiar</button><pre id="dTxt">${esc(r.texto)}</pre></div>
            <div class="panel"><h3 class="sec">Día del histórico</h3><p class="small muted" style="margin:0 0 10px">Este día viene de la planilla de la asociación: hay totales, pero no el detalle por municipio ni por sector. El detalle existe desde el 28-9-2026.</p>
            <div class="tbl"><table><thead><tr><th>Estado</th><th>Sectores</th><th>Cortes</th><th>Tiempo</th><th>Fluct.</th></tr></thead><tbody>${filasHist.map(x => `<tr><td>${esc(x.estado)}</td><td>${x.sectores ?? "s/d"}</td><td>${x.cortes}</td><td>${Math.floor(x.minutos / 60)} h ${pad(x.minutos % 60)}</td><td>${x.fluctuaciones}</td></tr>`).join("")}</tbody></table></div></div></div>`;
          botonCopiar(cont); return;
        }
        const r = textoDiario({ eventosDia: ev, alcance, fecha: dia, maxPrevioAnio: maxPrevio });
        const nac = alcance === "Venezuela", t = r.tot;
        const filas = r.claves.map(k => { const g = r.grupos[k]; return `<tr><td>${esc(k)}</td><td>${g.sec.size}</td><td>${g.c}</td><td>${g.cd}</td><td>${Math.floor(g.min / 60)} h ${pad(g.min % 60)}</td><td>${g.ge6.size}</td><td>${g.f}</td></tr>`; }).join("");
        cont.innerHTML = `${v.offline ? '<p class="aviso">' + notaOffline(v) + "</p>" : ""}<div class="repout"><div class="wa"><button class="btn ghost" data-copiar="dTxt">Copiar</button><pre id="dTxt">${esc(r.texto)}</pre></div>
          <div class="panel"><h3 class="sec">Detalle por ${nac ? "estado" : "municipio"}</h3><div class="tbl"><table><thead><tr><th>${nac ? "Estado" : "Municipio"}</th><th>Sectores</th><th>Cortes</th><th>Con duración</th><th>Tiempo</th><th>≥ 6 h</th><th>Fluct.</th></tr></thead><tbody>${filas || '<tr><td colspan="7" class="muted">Sin reportes</td></tr>'}</tbody>
          <tfoot><tr><td>Total</td><td>${t.sec.size}</td><td>${t.c}</td><td>${t.cd}</td><td>${Math.floor(t.min / 60)} h ${pad(t.min % 60)}</td><td>${t.ge6.size}</td><td>${t.f}</td></tr></tfoot></table></div>
          <p class="aviso">${t.pend ? (t.pend === 1 ? "<b>1 corte todavía no tiene hora de llegada.</b> Cuenta como corte, pero sus horas se sumarán cuando alguien reporte que llegó la luz." : "<b>" + t.pend + " cortes todavía no tienen hora de llegada.</b> Cuentan como cortes, pero sus horas se sumarán cuando alguien reporte que llegó la luz.") : "Todos los cortes tienen hora de llegada."}${dia === hoyCcs() ? " El día todavía no termina." : ""}</p></div></div>`;
      } else {
        const [y, m] = $("iMes").value.split("-").map(Number);
        const v = await resumenMensual(); if (mio !== turno) return;
        const filas = v.data.map(x => Object.assign({}, x, { anio: +x.anio, mes: +x.mes }));
        const r = textoMensual({ filas, alcance, anio: y, mes: m });
        const kp = (k, val, a, b) => `<div class="kpi"><div class="k">${k}</div><div class="v">${val.toLocaleString("es-VE")}</div><div class="d">${a !== undefined ? `<span class="${a > 0 ? "up" : "down"}">${sg(a)} vs ${r.pmN}</span>` : ""}${b !== undefined ? `<span class="${b > 0 ? "up" : "down"}">${sg(b)} vs ${r.lyN}</span>` : ""}</div></div>`;
        const c = r.cur, P = r.prev.hay, L = r.ly.hay;
        cont.innerHTML = `${v.offline ? '<p class="aviso">' + notaOffline(v) + "</p>" : ""}<div class="kpis">${kp("Cortes", c.c, P ? pct(c.c, r.prev.c) : undefined, L ? pct(c.c, r.ly.c) : undefined)}${kp("Fluctuaciones", c.f, P ? pct(c.f, r.prev.f) : undefined, L ? pct(c.f, r.ly.f) : undefined)}${kp("Horas de corte", Math.floor(c.min / 60), P ? pct(c.min, r.prev.min) : undefined, L ? pct(c.min, r.ly.min) : undefined)}${c.secFalta ? '<div class="kpi"><div class="k">Sectores</div><div class="v">s/d</div><div class="d"><span>Sin dato en la planilla</span></div></div>' : kp("Sectores", c.sec)}<div class="kpi"><div class="k">Duración promedio</div><div class="v">${c.cd ? fmtCorto(Math.round(c.min / c.cd)) : "–"}</div><div class="d"><span>${pl(c.c - c.cd, "corte", "cortes")} sin hora de llegada</span></div></div></div>
          <div class="repout"><div class="wa"><button class="btn ghost" data-copiar="mTxt">Copiar</button><pre id="mTxt">${esc(r.texto)}</pre></div>
          <div class="panel"><div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;align-items:center;margin-bottom:8px"><h3 class="sec" style="margin:0">${y - 1} vs ${y}</h3><div class="seg" id="mMet"><button aria-pressed="true" data-k="c">Cortes</button><button aria-pressed="false" data-k="f">Fluct.</button><button aria-pressed="false" data-k="h">Horas</button></div></div>
          <svg id="mchart" viewBox="0 0 560 244" aria-label="Comparación mensual"></svg><div class="legend"><span><i style="background:#4A5578"></i>${y - 1}</span><span><i style="background:var(--sodium)"></i>${y}</span></div></div></div>`;
        const dibujar = met => grafMensual(filas, alcance, y, m, met);
        cont.querySelectorAll("#mMet button").forEach(b => b.onclick = () => { cont.querySelectorAll("#mMet button").forEach(x => x.setAttribute("aria-pressed", x === b)); dibujar(b.dataset.k); });
        dibujar("c");
      }
      botonCopiar(cont);
    } catch (e) {
      if (mio === turno) cont.innerHTML = '<p class="cargando">No hay conexión y no hay datos guardados para este informe. Ábrelo cuando tengas señal y quedará guardado.</p>';
    }
  }
  function grafMensual(filas, alcance, y, selM, met) {
    if (!window.d3) return setTimeout(() => grafMensual(filas, alcance, y, selM, met), 150);
    const s = d3.select("#mchart"); s.selectAll("*").remove();
    const val = r => met === "c" ? r.c : met === "f" ? r.f : Math.floor(r.min / 60);
    const datos = d3.range(1, 13).map(m => { const a = sumarMes(filas, y - 1, m, alcance), b = sumarMes(filas, y, m, alcance); return { m, a: a.hay ? val(a) : null, b: b.hay ? val(b) : null }; });
    const max = d3.max(datos, d => Math.max(d.a || 0, d.b || 0)) || 1;
    const x = d3.scaleBand(d3.range(1, 13), [44, 552]).padding(.22), yS = d3.scaleLinear([0, max], [216, 14]).nice();
    yS.ticks(4).forEach(t => { s.append("line").attr("x1", 44).attr("x2", 552).attr("y1", yS(t)).attr("y2", yS(t)).attr("stroke", "#28334F"); s.append("text").attr("x", 38).attr("y", yS(t) + 4).attr("text-anchor", "end").attr("fill", "#99A0B6").attr("font-size", 11).text(t.toLocaleString("es-VE")); });
    const bw = x.bandwidth() / 2;
    datos.forEach(d => {
      if (d.a !== null) s.append("rect").attr("x", x(d.m)).attr("width", bw - 1).attr("y", yS(d.a)).attr("height", 216 - yS(d.a)).attr("fill", "#4A5578").attr("rx", 2);
      if (d.b !== null) s.append("rect").attr("x", x(d.m) + bw).attr("width", bw - 1).attr("y", yS(d.b)).attr("height", 216 - yS(d.b)).attr("fill", "#F4B23E").attr("fill-opacity", d.m === selM ? 1 : .65).attr("rx", 2);
      s.append("text").attr("x", x(d.m) + x.bandwidth() / 2).attr("y", 234).attr("text-anchor", "middle").attr("fill", "#99A0B6").attr("font-size", 11).text(cap(MESES[d.m - 1]).slice(0, 3));
    });
  }

  /* ================= arranque ================= */
  pintarPrincipal();
  sincronizar();
  refrescarCatalogo();
  if (location.hash === "#mapa" || location.hash === "#informes") irA(location.hash.slice(1));
})();
