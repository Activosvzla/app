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
  function entrar() { $("login").hidden = true; $("panel").hidden = false; $("salir").hidden = false; cargar(); }

  /* ---------- datos ---------- */
  Object.keys(CATALOGO).forEach(e => $("fEst").add(new Option(e, e)));
  $("xHasta").value = hoyCcs(); $("xDesde").value = hoyCcs().slice(0, 8) + "01";
  ["fDias", "fEst", "fAlertas"].forEach(id => $(id).onchange = pintar);
  $("fRecargar").onclick = cargar;
  let REP = [], CAT = [];
  async function cargar() {
    $("tRep").innerHTML = '<tr><td class="muted">Cargando…</td></tr>';
    try {
      const desde = new Date(Date.now() - 30 * 864e5).toISOString();
      [REP, CAT] = await Promise.all([todo(`/rest/v1/reportes?select=*&creado=gte.${desde}&order=creado.desc`), todo("/rest/v1/catalogo_sectores?select=estado,municipio,nombre")]);
      pintar();
    } catch (e) { $("tRep").innerHTML = `<tr><td class="err">${esc(e.message)}</td></tr>`; }
  }
  const claveSec = (e, m, s) => e + "|" + m + "|" + claveSector(s);
  function alertas(r, ctx) {
    const a = [];
    if (r.alcance === "casa") a.push(["Solo su casa", "casa"]);
    if (!ctx.cat.has(claveSec(r.estado, r.municipio, r.sector))) a.push(["Sector nuevo"]);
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
    REP.filter(r => !r.descartado && (!est || r.estado === est) && !cat.has(claveSec(r.estado, r.municipio, r.sector))).forEach(r => {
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
