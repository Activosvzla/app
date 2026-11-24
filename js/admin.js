/* Panel de revisión para la asociación. */
(function () {
  const $ = id => document.getElementById(id);
  const URL = (CONFIG.SUPABASE_URL || "").replace(/\/+$/, ""), KEY = CONFIG.SUPABASE_ANON_KEY;
  const toast = t => { const el = $("toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 2800); };
  if (!URL || !KEY) {
    $("loginNota").textContent = "La app está en modo demo: todavía no está conectada a la base de datos. Primero hay que completar el archivo js/config.js.";
    $("lOk").disabled = true; return;
  }
  let ses = null; try { ses = JSON.parse(sessionStorage.getItem("apl_ses") || "null"); } catch (e) {}

  async function pedir(path, { method = "GET", body, headers = {} } = {}) {
    const res = await fetch(URL + path, { method, cache: "no-store", headers: Object.assign({ apikey: KEY, "Content-Type": "application/json" }, ses ? { Authorization: "Bearer " + ses.access_token } : (/^eyJ/.test(KEY) ? { Authorization: "Bearer " + KEY } : {}), headers), body: body ? JSON.stringify(body) : undefined });
    const txt = await res.text(); let data = null; try { data = txt ? JSON.parse(txt) : null; } catch (e) {}
    if (res.status === 401) { salir(); throw new Error("La sesión venció. Entra de nuevo."); }
    if (!res.ok) throw new Error((data && (data.message || data.error_description || data.msg)) || "Error " + res.status);
    return data;
  }
  async function todo(path) { const out = []; for (let d = 0; ; d += 1000) { const x = await pedir(path, { headers: { "Range-Unit": "items", Range: d + "-" + (d + 999) } }); out.push(...x); if (x.length < 1000) break; } return out; }

  /* ---------- sesión ---------- */
  $("lOk").onclick = async () => {
    const err = t => { $("lErr").textContent = t; $("lErr").hidden = false; };
    $("lErr").hidden = true; $("lOk").disabled = true;
    try {
      const r = await fetch(URL + "/auth/v1/token?grant_type=password", { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email: $("lEmail").value.trim(), password: $("lPass").value }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error_description || d.msg || "Correo o clave incorrectos");
      ses = { access_token: d.access_token, email: d.user && d.user.email };
      const es = await pedir("/rest/v1/rpc/es_admin", { method: "POST", body: {} });
      if (!es) { ses = null; throw new Error("Esta cuenta no tiene permiso de revisión. Agrega su correo en la tabla admins."); }
      sessionStorage.setItem("apl_ses", JSON.stringify(ses)); entrar();
    } catch (e) { err(e.message === "Failed to fetch" ? "Sin conexión." : e.message); } finally { $("lOk").disabled = false; }
  };
  $("lPass").addEventListener("keydown", e => { if (e.key === "Enter") $("lOk").click(); });
  function salir() { ses = null; try { sessionStorage.removeItem("apl_ses"); } catch (e) {} $("panel").hidden = true; $("login").hidden = false; $("salir").hidden = true; }
  $("salir").onclick = salir;
  function entrar() { $("login").hidden = true; $("panel").hidden = false; $("salir").hidden = false; cargar(); cargarCircuitos(); }

  /* ---------- datos ---------- */
  Object.keys(CATALOGO).forEach(e => $("fEst").add(new Option(e, e)));
  $("xHasta").value = hoyCcs(); $("xDesde").value = hoyCcs().slice(0, 8) + "01";
  ["fDias", "fEst", "fAlertas"].forEach(id => $(id).onchange = pintar);
  $("fRecargar").onclick = cargar;
  let REP = [], CAT = [];
  const HIST = "00000000-0000-0000-0000-00000000a9a9"; // reportes cargados del histórico de la asociación
  async function cargar() {
    $("tRep").innerHTML = '<tr><td class="muted">Cargando…</td></tr>';
    try {
      const desde = new Date(Date.now() - 30 * 864e5).toISOString();
      [REP, CAT] = await Promise.all([todo(`/rest/v1/reportes?select=*&creado=gte.${desde}&order=creado.desc`), todo("/rest/v1/catalogo_sectores?select=estado,municipio,nombre")]);
      // la lista que trae la app también cuenta como conocida
      (typeof SECTORES_BASE !== "undefined" ? SECTORES_BASE : []).forEach(x => CAT.push({ estado: x.estado, municipio: x.municipio, nombre: x.nombre }));
      pintar();
    } catch (e) { $("tRep").innerHTML = `<tr><td class="err">${esc(e.message)}</td></tr>`; }
  }
  const claveSec = (e, m, s) => e + "|" + m + "|" + claveSector(s);
  function alertas(r, ctx) {
    const a = [];
    if (r.alcance === "casa") a.push(["Solo su casa", "casa"]);
    if (r.dispositivo !== HIST && !ctx.cat.has(claveSec(r.estado, r.municipio, r.sector))) a.push(["Sector nuevo"]);
    const d = r.fin ? (new Date(r.fin) - new Date(r.inicio)) / 60e3 : null;
    if (d !== null && d > 1440) a.push(["Más de 24 h"]);
    if (r.tipo === "corte" && !r.fin && Date.now() - new Date(r.inicio) > 864e5) a.push(["Sin llegada hace más de 24 h"]);
    if ((ctx.porDisp[r.dispositivo] || 0) >= 8) a.push(["Mismo teléfono: " + ctx.porDisp[r.dispositivo] + " reportes en 24 h"]);
    if (new Date(r.creado) - new Date(r.inicio) > 3 * 864e5) a.push(["Enviado " + Math.floor((new Date(r.creado) - new Date(r.inicio)) / 864e5) + " días después"]);
    return a;
  }
  function pintar() {
    const dias = +$("fDias").value, est = $("fEst").value, soloA = $("fAlertas").checked;
    const lim = Date.now() - dias * 864e5;
    const cat = new Set(CAT.map(c => claveSec(c.estado, c.municipio, c.nombre)));
    const porDisp = {}; REP.forEach(r => { if (Date.now() - new Date(r.creado) < 864e5) porDisp[r.dispositivo] = (porDisp[r.dispositivo] || 0) + 1; });
    const ctx = { cat, porDisp };
    const vis = REP.filter(r => new Date(r.creado) >= lim && (!est || r.estado === est));
    const conA = vis.map(r => ({ r, a: alertas(r, ctx) }));
    const mostrar = soloA ? conA.filter(x => x.a.length) : conA;
    $("resumen").innerHTML = `<span><b>${vis.length}</b> reportes</span><span><b>${conA.filter(x => x.a.length).length}</b> con alertas</span><span><b>${vis.filter(r => r.descartado).length}</b> descartados</span><span><b>${new Set(vis.map(r => r.dispositivo)).size}</b> teléfonos</span>`;
    const filas = mostrar.slice(0, 400).map(({ r, a }) => {
      const d = r.fin ? fmtCorto(Math.round((new Date(r.fin) - new Date(r.inicio)) / 60e3)) : (r.tipo === "corte" ? "abierto" : "–");
      return `<tr class="${r.descartado ? "desc" : ""}"><td>${fechaCcs(r.inicio).slice(5).split("-").reverse().join("/")} ${horaCcs(r.inicio)}</td><td>${r.tipo === "corte" ? "Corte" : "Fluct."}</td><td class="izq"><b>${esc(r.sector)}</b><br><span class="muted small">${esc(r.municipio)}, ${esc(r.estado)}</span></td><td>${d}</td><td class="izq">${a.map(x => `<span class="alerta ${x[1] || ""}">${esc(x[0])}</span>`).join("") || '<span class="muted small">–</span>'}</td><td><button class="btn ghost mini" data-id="${r.id}" data-d="${r.descartado ? 0 : 1}">${r.descartado ? "Restaurar" : "Descartar"}</button></td></tr>`;
    }).join("");
    $("tRep").innerHTML = `<thead><tr><th>Inicio</th><th>Tipo</th><th>Lugar</th><th>Duración</th><th>Alertas</th><th></th></tr></thead><tbody>${filas || '<tr><td colspan="6" class="muted">Nada que revisar con estos filtros.</td></tr>'}</tbody>`;
    if (mostrar.length > 400) $("tRep").insertAdjacentHTML("beforeend", `<tfoot><tr><td colspan="6" class="muted">Se muestran 400 de ${mostrar.length}. Usa los filtros.</td></tr></tfoot>`);
    $("tRep").querySelectorAll("button[data-id]").forEach(b => b.onclick = async () => {
      b.disabled = true;
      try { await pedir("/rest/v1/reportes?id=eq." + b.dataset.id, { method: "PATCH", body: { descartado: b.dataset.d === "1" }, headers: { Prefer: "return=minimal" } }); const r = REP.find(x => x.id === b.dataset.id); r.descartado = b.dataset.d === "1"; pintar(); toast(r.descartado ? "Reporte descartado" : "Reporte restaurado"); }
      catch (e) { toast(e.message); b.disabled = false; }
    });
    pintarSectores(cat, est);
  }
  function pintarSectores(cat, est) {
    const g = new Map();
    REP.filter(r => !r.descartado && r.dispositivo !== HIST && (!est || r.estado === est) && !cat.has(claveSec(r.estado, r.municipio, r.sector))).forEach(r => {
      const k = claveSec(r.estado, r.municipio, r.sector); const x = g.get(k) || g.set(k, { estado: r.estado, municipio: r.municipio, nombre: r.sector, n: 0, tel: new Set() }).get(k); x.n++; x.tel.add(r.dispositivo);
    });
    const lista = [...g.values()].sort((a, b) => b.n - a.n);
    $("tSec").innerHTML = `<thead><tr><th>Nombre escrito</th><th>Reportes</th><th>Teléfonos</th><th>Acción</th></tr></thead><tbody>${lista.map((x, i) => {
      const opc = CAT.filter(c => c.estado === x.estado && c.municipio === x.municipio).map(c => `<option>${esc(c.nombre)}</option>`).join("");
      return `<tr><td class="izq"><b>${esc(x.nombre)}</b><br><span class="muted small">${esc(x.municipio)}, ${esc(x.estado)}</span></td><td>${x.n}</td><td>${x.tel.size}</td><td class="izq"><div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center"><button class="btn mini" data-ap="${i}">Aprobar</button>${opc ? `<select data-sel="${i}" style="width:auto;min-height:0;padding:6px"><option value="">Unir con…</option>${opc}</select><button class="btn ghost mini" data-un="${i}">Unir</button>` : ""}</div></td></tr>`;
    }).join("") || '<tr><td colspan="4" class="muted">No hay sectores nuevos.</td></tr>'}</tbody>`;
    $("tSec").querySelectorAll("[data-ap]").forEach(b => b.onclick = async () => {
      const x = lista[+b.dataset.ap]; b.disabled = true;
      try { await pedir("/rest/v1/sectores", { method: "POST", body: { estado: x.estado, municipio: x.municipio, nombre: x.nombre }, headers: { Prefer: "return=minimal,resolution=ignore-duplicates" } }); CAT.push({ estado: x.estado, municipio: x.municipio, nombre: x.nombre }); pintar(); toast("Sector aprobado"); }
      catch (e) { toast(e.message); b.disabled = false; }
    });
    $("tSec").querySelectorAll("[data-un]").forEach(b => b.onclick = async () => {
      const i = b.dataset.un, x = lista[+i], destino = $("tSec").querySelector(`[data-sel="${i}"]`).value;
      if (!destino) return toast("Elige el nombre correcto en la lista");
      b.disabled = true;
      try {
        const q = `/rest/v1/reportes?estado=eq.${encodeURIComponent(x.estado)}&municipio=eq.${encodeURIComponent(x.municipio)}&sector=ilike.${encodeURIComponent(x.nombre.replace(/[%_*]/g, "\\$&"))}`;
        await pedir(q, { method: "PATCH", body: { sector: destino }, headers: { Prefer: "return=minimal" } });
        REP.forEach(r => { if (r.estado === x.estado && r.municipio === x.municipio && claveSector(r.sector) === claveSector(x.nombre)) r.sector = destino; });
        pintar(); toast("Unido con " + destino);
      } catch (e) { toast(e.message); b.disabled = false; }
    });
  }

  /* ---------- Circuitos ---------- */
  let CIRCS = [], EVC = [], INF = null;
  const diasAtras = n => sumarDias(hoyCcs(), -n);
  ["cLEst", "cIEst"].forEach(id => { $(id).add(new Option("Todos", "")); Object.keys(CATALOGO).forEach(e => $(id).add(new Option(e, e))); $(id).value = "Lara"; });
  $("cIDesde").value = hoyCcs().slice(0, 8) + "01"; $("cIHasta").value = hoyCcs();
  document.querySelectorAll("#cTabs button").forEach(b => b.onclick = () => {
    document.querySelectorAll("#cTabs button").forEach(x => x.setAttribute("aria-pressed", x === b));
    $("cP").hidden = b.dataset.k !== "p"; $("cL").hidden = b.dataset.k !== "l"; $("cI").hidden = b.dataset.k !== "i";
  });
  $("cLEst").onchange = pintarLista; $("cLBus").oninput = pintarLista;
  const cortesDe = (desde, hasta) => todo(`/rest/v1/eventos?select=id,tipo,estado,municipio,sector,inicio,fin,fecha&tipo=eq.corte&fecha=gte.${desde}&fecha=lte.${hasta}&order=inicio`);

  async function cargarCircuitos() {
    $("cP").innerHTML = '<p class="muted small">Cargando…</p>';
    try {
      [CIRCS, EVC] = await Promise.all([todo("/rest/v1/circuitos?select=*&order=estado,municipio,nombre"), cortesDe(diasAtras(365), hoyCcs())]);
      EVC = EVC.filter(e => e.fecha >= "2026-10-03"); // el histórico no sirve: un sector "agrupado" no es un sector
      INF = inferirCircuitos(EVC, CIRCS);
      pintarPropuestas(); pintarLista();
    } catch (e) {
      $("cP").innerHTML = `<p class="err">${esc(/circuitos/.test(e.message) ? "Falta correr la actualización de la base de datos (actualizacion_v4.sql)." : e.message)}</p>`;
    }
  }
  const lugar = x => esc(x.municipio) + ", " + esc(x.estado);
  function pintarPropuestas() {
    const P = INF.propuestas, A = INF.alertas;
    let h = `<p class="small muted">Se comparan los cortes de cada par de sectores del mismo municipio en los últimos ${CIRC.DIAS} días en que ambos reportaron. Si se fueron juntos (con ${CIRC.TOL_MIN} minutos o menos de diferencia) los ${CIRC.DIAS} días, se propone que son del mismo circuito.</p>`;
    h += `<div class="resumen"><span><b>${INF.sectores}</b> sectores con reportes</span><span><b>${INF.paresConDatos}</b> de ${INF.paresTotal} pares con datos suficientes</span></div>`;
    if (!P.length && !A.length) h += `<p class="muted">Todavía no hay propuestas. Aparecen solas cuando dos o más sectores tengan ${CIRC.DIAS} días de reportes en común.</p>`;
    P.forEach((p, i) => {
      const titulo = p.tipo === "nuevo" ? "Posible circuito nuevo" : p.tipo === "agregar" ? "Agregar al circuito " + esc(p.circuito.nombre) : "Estos circuitos parecen ser uno solo: " + p.circuitos.map(c => esc(c.nombre)).join(", ");
      h += `<div class="circ"><h3>${titulo}${p.dudas.length ? '<span class="alerta">Revisar</span>' : ""}</h3><div class="small muted">${lugar(p)} · se fueron juntos ${CIRC.DIAS} de ${CIRC.DIAS} días</div>
        <div class="chips">${p.sectores.map(n => `<span>${esc(n)}</span>`).join("")}</div>
        ${p.dudas.length ? `<div class="small" style="color:var(--warn)">${p.dudas.slice(0, 5).map(d => esc(nombreDe(d[0])) + " y " + esc(nombreDe(d[1])) + ": juntos " + d[2].juntos + " de " + d[2].mirados + " días").join("<br>")}</div>` : ""}
        <div class="acciones">${p.tipo === "nuevo" ? `<input id="pn${i}" value="${esc(p.municipio)} · propuesta ${i + 1}" aria-label="Nombre del circuito"><button class="btn mini" data-ap="${i}">Aprobar como circuito</button>` : p.tipo === "agregar" ? `<button class="btn mini" data-ag="${i}">Agregar</button>` : `<select id="pu${i}" style="width:auto;min-height:0;padding:6px">${p.circuitos.map(c => `<option value="${c.id}">${esc(c.nombre)}</option>`).join("")}</select><button class="btn mini" data-un="${i}">Unir todo en este circuito</button>`}</div></div>`;
    });
    if (A.length) {
      h += `<h3 class="sec" style="margin-top:16px">Alertas en circuitos aprobados</h3><p class="small muted">Sectores del mismo circuito que en los últimos ${CIRC.DIAS} días en común no siempre se fueron juntos. Puede ser un cambio en la red o un sector mal asignado.</p>`;
      h += A.slice(0, 60).map(a => `<div class="small" style="padding:4px 0;border-bottom:1px solid var(--line)"><b>${esc(a.circuito.nombre)}</b>: ${esc(a.a)} y ${esc(a.b)}, juntos ${a.r.juntos} de ${a.r.mirados} días</div>`).join("");
    }
    $("cP").innerHTML = h;
    $("cP").querySelectorAll("[data-ap]").forEach(b => b.onclick = async () => {
      const p = P[+b.dataset.ap], nombre = $("pn" + b.dataset.ap).value.trim(); if (!nombre) return toast("Ponle un nombre");
      b.disabled = true;
      try { await pedir("/rest/v1/circuitos", { method: "POST", body: { estado: p.estado, municipio: p.municipio, nombre, sectores: p.sectores, origen: "propuesta" }, headers: { Prefer: "return=minimal" } }); toast("Circuito aprobado"); cargarCircuitos(); }
      catch (e) { toast(/duplicate|unique/i.test(e.message) ? "Ya hay un circuito con ese nombre" : e.message); b.disabled = false; }
    });
    $("cP").querySelectorAll("[data-un]").forEach(b => b.onclick = async () => {
      const p = P[+b.dataset.un], dest = CIRCS.find(c => c.id === $("pu" + b.dataset.un).value); b.disabled = true;
      const mover = new Set(p.sectores.map(claveSector));
      try {
        await guardarSectores(dest, dest.sectores.concat(p.sectores));
        for (const c of p.circuitos) if (c.id !== dest.id) await guardarSectores(c, c.sectores.filter(x => !mover.has(claveSector(x))));
        toast("Unido en " + dest.nombre); cargarCircuitos();
      } catch (e) { toast(e.message); b.disabled = false; }
    });
    $("cP").querySelectorAll("[data-ag]").forEach(b => b.onclick = async () => {
      const p = P[+b.dataset.ag]; b.disabled = true;
      try { await guardarSectores(p.circuito, p.circuito.sectores.concat(p.sectores)); toast("Agregado"); cargarCircuitos(); }
      catch (e) { toast(e.message); b.disabled = false; }
    });
  }
  const nombreDe = k => { const x = [...EVC].find(e => claveSec(e.estado, e.municipio, e.sector) === k); return x ? x.sector : k.split("|")[2]; };
  const guardarSectores = (c, sectores) => pedir("/rest/v1/circuitos?id=eq." + c.id, { method: "PATCH", body: { sectores: [...new Set(sectores)], actualizado: new Date().toISOString() }, headers: { Prefer: "return=minimal" } });

  function pintarLista() {
    if (!INF) return;
    const est = $("cLEst").value, q = claveSector($("cLBus").value || "");
    const alertasDe = new Map(); INF.alertas.forEach(a => alertasDe.set(a.circuito.id, (alertasDe.get(a.circuito.id) || 0) + 1));
    const lista = CIRCS.filter(c => (!est || c.estado === est) && (!q || claveSector(c.nombre).includes(q) || c.sectores.some(s => claveSector(s).includes(q))));
    const porMun = new Map(); lista.forEach(c => { const k = c.estado + " · " + c.municipio; (porMun.get(k) || porMun.set(k, []).get(k)).push(c); });
    if (!lista.length) { $("cLista").innerHTML = '<p class="muted small">No hay circuitos con estos filtros.</p>'; return; }
    $("cLista").innerHTML = `<p class="small muted">${pl(lista.length, "circuito", "circuitos")}. "Mover a…" pasa un sector a otro circuito del municipio; "Circuito nuevo" lo separa en uno nuevo.</p>` + [...porMun].map(([mun, cs]) => `<details class="mun" ${q || porMun.size === 1 ? "open" : ""}><summary>${esc(mun)} · ${pl(cs.length, "circuito", "circuitos")}</summary>${cs.map(c => {
      const otros = CIRCS.filter(x => x.estado === c.estado && x.municipio === c.municipio && x.id !== c.id);
      return `<div class="circ" data-c="${c.id}"><h3><span data-nom>${esc(c.nombre)}</span>${c.origen === "oficial" ? '<span class="chip">oficial</span>' : ""}${alertasDe.get(c.id) ? `<span class="alerta">${alertasDe.get(c.id)} alerta${alertasDe.get(c.id) > 1 ? "s" : ""}</span>` : ""}</h3>
        <div class="chips">${c.sectores.map((s, i) => `<span>${q && claveSector(s).includes(q) ? "<mark>" + esc(s) + "</mark>" : esc(s)}<select data-mv="${i}" aria-label="Mover ${esc(s)}"><option value="">Mover a…</option>${otros.map(o => `<option value="${o.id}">${esc(o.nombre)}</option>`).join("")}<option value="nuevo">Circuito nuevo</option></select></span>`).join("") || '<span class="muted">Sin sectores</span>'}</div>
        ${c.descripcion ? `<details><summary class="small muted">Descripción original</summary><p class="small muted">${esc(c.descripcion)}</p></details>` : ""}
        <div class="acciones"><input data-rn value="${esc(c.nombre)}" aria-label="Nombre"><button class="btn ghost mini" data-ren>Renombrar</button><button class="btn ghost mini" data-del>Eliminar circuito</button></div></div>`;
    }).join("")}</details>`).join("");
    $("cLista").querySelectorAll(".circ").forEach(div => {
      const c = CIRCS.find(x => x.id === div.dataset.c);
      div.querySelector("[data-ren]").onclick = async () => {
        const n = div.querySelector("[data-rn]").value.trim(); if (!n || n === c.nombre) return;
        try { await pedir("/rest/v1/circuitos?id=eq." + c.id, { method: "PATCH", body: { nombre: n, actualizado: new Date().toISOString() }, headers: { Prefer: "return=minimal" } }); c.nombre = n; pintarLista(); toast("Renombrado"); }
        catch (e) { toast(/duplicate|unique/i.test(e.message) ? "Ya hay un circuito con ese nombre" : e.message); }
      };
      const del = div.querySelector("[data-del]");
      del.onclick = async () => {
        if (del.dataset.ok !== "1") { del.dataset.ok = "1"; del.textContent = "Toca otra vez para eliminar"; return; }
        try { await pedir("/rest/v1/circuitos?id=eq." + c.id, { method: "DELETE", headers: { Prefer: "return=minimal" } }); CIRCS = CIRCS.filter(x => x.id !== c.id); INF = inferirCircuitos(EVC, CIRCS); pintarPropuestas(); pintarLista(); toast("Circuito eliminado"); }
        catch (e) { toast(e.message); }
      };
      div.querySelectorAll("[data-mv]").forEach(sel => sel.onchange = async () => {
        const s = c.sectores[+sel.dataset.mv], dest = sel.value; if (!dest) return;
        sel.disabled = true;
        try {
          if (dest === "nuevo") {
            let n = c.nombre + " (b)"; let k = 2; while (CIRCS.some(x => x.estado === c.estado && x.nombre === n)) n = c.nombre + " (b" + (k++) + ")";
            await pedir("/rest/v1/circuitos", { method: "POST", body: { estado: c.estado, municipio: c.municipio, nombre: n, sectores: [s], origen: "manual" }, headers: { Prefer: "return=minimal" } });
          } else {
            const d = CIRCS.find(x => x.id === dest); await guardarSectores(d, d.sectores.concat([s]));
          }
          await guardarSectores(c, c.sectores.filter(x => x !== s));
          toast(dest === "nuevo" ? "Separado en un circuito nuevo" : "Sector movido"); cargarCircuitos();
        } catch (e) { toast(e.message); sel.disabled = false; }
      });
    });
  }

  $("cIOk").onclick = async () => {
    const d = $("cIDesde").value, hs = $("cIHasta").value, est = $("cIEst").value; if (!d || !hs || d > hs) return toast("Revisa las fechas");
    $("cIOk").disabled = true; $("cInf").innerHTML = '<p class="muted small">Calculando…</p>';
    try {
      const ev = (await cortesDe(d, hs)).filter(e => !est || e.estado === est);
      const cs = CIRCS.filter(c => !est || c.estado === est);
      const r = informeCircuitos(ev, cs);
      const filas = r.filas.filter(f => f.cortes).sort((a, b) => b.min - a.min || b.cortes - a.cortes);
      const tot = filas.reduce((t, f) => ({ c: t.c + f.cortes, m: t.m + f.min }), { c: 0, m: 0 });
      $("cInf").innerHTML = `<p class="small muted">Un corte de circuito junta los cortes de sus sectores que empezaron con ${CIRC.TOL_MIN} minutos o menos de diferencia. Sus horas se cuentan una sola vez, no una por sector.</p>
        <div class="tbl"><table><thead><tr><th class="izq">Circuito</th><th>Municipio</th><th>Cortes</th><th>Horas</th><th>Sin hora de llegada</th><th>Sectores que reportaron</th></tr></thead><tbody>${filas.map(f => `<tr><td class="izq">${esc(f.circuito.nombre)}</td><td>${esc(f.circuito.municipio)}</td><td>${f.cortes}</td><td>${Math.floor(f.min / 60)} h ${pad(f.min % 60)}</td><td>${f.cortes - f.conDur}</td><td>${f.sectores}</td></tr>`).join("") || '<tr><td colspan="6" class="muted">No hubo cortes en sectores con circuito en esas fechas.</td></tr>'}</tbody>
        <tfoot><tr><td class="izq">Total</td><td></td><td>${tot.c}</td><td>${Math.floor(tot.m / 60)} h ${pad(tot.m % 60)}</td><td></td><td></td></tr></tfoot></table></div>
        ${r.sinCirc.cortes ? `<p class="aviso">${pl(r.sinCirc.cortes, "corte", "cortes")} de ${pl(r.sinCirc.sectores.size, "sector", "sectores")} sin circuito asignado no entran en este informe.</p>` : ""}`;
    } catch (e) { $("cInf").innerHTML = `<p class="err">${esc(e.message)}</p>`; }
    finally { $("cIOk").disabled = false; }
  };


  /* ---------- CSV ---------- */
  $("xOk").onclick = async () => {
    const d = $("xDesde").value, h = $("xHasta").value; if (!d || !h || d > h) return toast("Revisa las fechas");
    $("xOk").disabled = true;
    try {
      const ev = await todo(`/rest/v1/eventos?select=*&fecha=gte.${d}&fecha=lte.${h}&order=inicio`);
      const q = v => { const s = v === null || v === undefined ? "" : String(v); return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
      const filas = [["fecha", "tipo", "estado", "municipio", "sector", "hora_inicio", "hora_fin", "duracion_min", "reportes"].join(";")]
        .concat(ev.map(e => [e.fecha, e.tipo, e.estado, e.municipio, e.sector, horaCcs(e.inicio), e.fin ? fechaCcs(e.fin) + " " + horaCcs(e.fin) : "", e.fin ? Math.round((new Date(e.fin) - new Date(e.inicio)) / 60e3) : "", e.reportes].map(q).join(";")));
      const blob = new Blob(["﻿" + filas.join("\r\n")], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a"); a.href = URL_.createObjectURL(blob); a.download = `eventos_${d}_${h}.csv`; document.body.appendChild(a); a.click(); a.remove();
      toast(pl(ev.length, "evento descargado", "eventos descargados"));
    } catch (e) { toast(e.message); } finally { $("xOk").disabled = false; }
  };
  const URL_ = window.URL;

  if (ses) entrar();
})();
