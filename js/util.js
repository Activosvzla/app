/* Utilidades compartidas: horas de Venezuela, almacenamiento, agrupación e informes. */

/* ---------- Hora de Venezuela (UTC-4 fijo, sin horario de verano) ---------- */
const OFFSET_MS = 4 * 3600e3;
const pad = n => String(n).padStart(2, "0");
function ccs(isoOrMs) { return new Date(new Date(isoOrMs).getTime() - OFFSET_MS); }
function fechaCcs(isoOrMs) { const d = ccs(isoOrMs); return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()); }
function horaCcs(isoOrMs) { const d = ccs(isoOrMs); return pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()); }
function minutoDelDia(isoOrMs) { const d = ccs(isoOrMs); return d.getUTCHours() * 60 + d.getUTCMinutes(); }
function isoDesde(fecha, hora) { return new Date(fecha + "T" + hora + ":00-04:00").toISOString(); }
function hoyCcs() { return fechaCcs(Date.now()); }
function sumarDias(fecha, n) { const d = new Date(fecha + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function hora12(hhmm) {
  let [h, m] = hhmm.split(":").map(Number); const pm = h >= 12; h = h % 12 || 12;
  return h + ":" + pad(m) + (pm ? " p. m." : " a. m.");
}
const MESES = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
const DIAS = ["Domingo","Lunes","Martes","Miércoles","Jueves","Viernes","Sábado"];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const pl = (n, s, p) => n + " " + (n === 1 ? s : p);
function fmtHM(min) {
  const h = Math.floor(min / 60), m = min % 60, a = [];
  if (h) a.push(pl(h, "hora", "horas")); if (m) a.push(pl(m, "minuto", "minutos"));
  return a.join(", ") || "0 minutos";
}
function fmtCorto(min) { const h = Math.floor(min / 60), m = min % 60; return h ? h + " h" + (m ? " " + m + " min" : "") : m + " min"; }
const claveSector = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLowerCase();
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

/* ---------- Almacenamiento en el teléfono (nunca rompe si falla) ---------- */
const store = {
  get(k, def) { try { const v = localStorage.getItem(k); return v === null ? def : JSON.parse(v); } catch (e) { return def; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
function uuid() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 3 | 8)).toString(16); });
}

/* ---------- Agrupar reportes en eventos (misma regla que la base de datos) ----------
   Cortes: en el mismo sector, reportes que se solapan en el tiempo son un solo corte (de cualquier teléfono).
   Un corte nuevo empieza solo después de que llegó la luz del anterior. Un reporte sin hora de llegada
   cuenta como luz ausente hasta 12 horas después de su inicio.
   Fluctuaciones: reportes a VENTANA_FLUCT minutos o menos uno del otro (en el mismo sector o en cualquier
   parte del país) son la misma fluctuación. */
const VENTANA_FLUCT = 3;               // minutos
const FLUCT_NACIONAL_DESDE = "2026-10-03"; // antes de esta fecha (histórico del reporte semanal 40) cada sector cuenta aparte
const FIN_ABIERTO_MS = 12 * 3600e3;
function agrupar(reportes, ahora) {
  ahora = ahora || Date.now();
  const grupos = new Map();
  for (const r of reportes) {
    if (r.descartado || r.alcance !== "sector") continue;
    const k = [r.tipo, r.estado, r.municipio, claveSector(r.sector)].join("|");
    (grupos.get(k) || grupos.set(k, []).get(k)).push(r);
  }
  const out = [];
  for (const lista of grupos.values()) {
    lista.sort((a, b) => a.inicio.localeCompare(b.inicio) || a.id.localeCompare(b.id));
    const corte = lista[0].tipo === "corte";
    let actual = null, finMax = 0, previo = null;
    const cerrar = g => {
      const fins = g.map(x => x.fin).filter(Boolean).sort();
      out.push({ id: g[0].id, tipo: g[0].tipo, estado: g[0].estado, municipio: g[0].municipio, sector: g[0].sector,
        inicio: g[0].inicio, fin: fins.length ? fins[Math.ceil(fins.length / 2) - 1] : null, reportes: g.length, fecha: fechaCcs(g[0].inicio) });
    };
    for (const r of lista) {
      const ini = new Date(r.inicio).getTime();
      const nuevo = !actual || (corte ? ini >= finMax : ini - previo > VENTANA_FLUCT * 60e3);
      if (nuevo) { if (actual) cerrar(actual); actual = []; finMax = 0; }
      actual.push(r); previo = ini;
      if (corte) finMax = Math.max(finMax, r.fin ? new Date(r.fin).getTime() : Math.min(ini + FIN_ABIERTO_MS, ahora));
    }
    cerrar(actual);
  }
  marcarFluctNacional(out);
  return out;
}
/* Pone fluct_id a cada fluctuación: el mismo id = la misma fluctuación en todo el país. */
function marcarFluctNacional(eventos) {
  const fl = eventos.filter(e => e.tipo === "fluctuacion").sort((a, b) => a.inicio.localeCompare(b.inicio) || String(a.id).localeCompare(String(b.id)));
  let id = null, previo = null;
  for (const e of fl) {
    const t = new Date(e.inicio).getTime();
    if (e.fecha < FLUCT_NACIONAL_DESDE) { e.fluct_id = "s:" + e.id; continue; }
    if (id === null || t - previo > VENTANA_FLUCT * 60e3) id = "n:" + e.id;
    e.fluct_id = id; previo = t;
  }
  return eventos;
}
const durMin = e => e.fin ? Math.round((new Date(e.fin) - new Date(e.inicio)) / 60e3) : null;

/* ---------- Informes en el formato de la asociación ---------- */
const ALIAS = { "Simón Planas": "Planas" };
const nombreCorto = n => ALIAS[n] || n;
const juntarY = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " y " + a[a.length - 1];

function agregarEventos(eventos, claveFn) {
  const g = {};
  for (const e of eventos) {
    const k = claveFn ? claveFn(e) : "_";
    const r = g[k] || (g[k] = { sec: new Set(), c: 0, cd: 0, min: 0, f: 0, ge6: new Set(), pend: 0, fl: new Set(), secF: new Set() });
    const sk = e.estado + "|" + e.municipio + "|" + claveSector(e.sector);
    r.sec.add(sk);
    if (e.tipo === "fluctuacion") { r.fl.add(e.fluct_id || e.id); r.f = r.fl.size; r.secF.add(sk); continue; }
    r.c++;
    const d = durMin(e);
    if (d === null) { r.pend++; continue; }
    r.cd++; r.min += d; if (d >= 360) r.ge6.add(sk);
  }
  return g;
}

function lineaGrupo(nombre, r) {
  const n = r.sec.size;
  let s = (n > 1 ? n + " en " + nombre : nombre) + "; ";
  if (r.c) s += pl(r.c, "corte", "cortes");
  const hm = r.min ? fmtHM(r.min) : "";
  if (hm) s += (n > 1 ? "; " : ", ") + hm + (r.f ? " y " + pl(r.f, "fluctuación", "fluctuaciones") : "");
  else if (r.f) s += (r.c ? " y " : "") + pl(r.f, "fluctuación", "fluctuaciones");
  return s + ".";
}

/* eventosDia: eventos con fecha = dia. alcance: "Venezuela" o un estado.
   maxPrevioAnio: mayor total de minutos en un día anterior del mismo año (para el récord). */
function textoDiario({ eventosDia, alcance, fecha, maxPrevioAnio }) {
  const nac = alcance === "Venezuela";
  const ev = eventosDia.filter(e => nac || e.estado === alcance);
  const tot = agregarEventos(ev)._ || { sec: new Set(), c: 0, cd: 0, min: 0, f: 0, ge6: new Set(), pend: 0, fl: new Set(), secF: new Set() };
  const grupos = agregarEventos(ev, e => nac ? e.estado : e.municipio);
  const claves = Object.keys(grupos).sort((a, b) => grupos[b].c - grupos[a].c || grupos[b].sec.size - grupos[a].sec.size || a.localeCompare(b, "es"));
  const nom = k => nac ? k : nombreCorto(k);
  const d = new Date(fecha + "T12:00:00Z");
  const L = ["Activos por la luz- " + alcance, "", DIAS[d.getUTCDay()] + " " + d.getUTCDate() + "-" + (d.getUTCMonth() + 1) + "-" + d.getUTCFullYear(), ""];
  if (!tot.sec.size) { L.push("No hubo reportes este día."); return { texto: L.join("\n"), tot, grupos, claves }; }
  L.push(tot.sec.size + (tot.sec.size === 1 ? " sector " : " sectores ") + (nac ? "del país" : "del estado") + " " + (tot.sec.size === 1 ? "reportó." : "reportaron."), "");
  claves.forEach(k => L.push(lineaGrupo(nom(k), grupos[k]), ""));
  let t = "Total " + pl(tot.c, "corte", "cortes"); if (tot.min) t += "; " + fmtHM(tot.min); if (tot.f) t += " y " + pl(tot.f, "fluctuación", "fluctuaciones");
  L.push(t + ".", "");
  if (tot.f && tot.secF.size > tot.f) L.push((tot.f === 1 ? "La fluctuación se sintió en " : "Las fluctuaciones se sintieron en ") + pl(tot.secF.size, "sector", "sectores") + ".", "");
  if (tot.cd) L.push("Promedio de duración de los cortes " + fmtHM(Math.round(tot.min / tot.cd)) + ".", "");
  if (tot.ge6.size) {
    const partes = claves.filter(k => grupos[k].ge6.size).map(k => { const n = grupos[k].ge6.size; return tot.ge6.size === 1 ? "en " + nom(k) : (n > 1 || grupos[k].sec.size > 1) ? n + " en " + nom(k) : nom(k); });
    if (tot.ge6.size === 1) L.push("1 sector, " + partes[0] + ", tuvo un corte de 6 horas o más.", "");
    else L.push(pl(tot.ge6.size, "sector", "sectores") + ", " + juntarY(partes) + " cortes de 6 horas o más.", "");
  }
  if (maxPrevioAnio !== undefined && tot.min > 0 && tot.min > maxPrevioAnio)
    L.push("La duración de " + pl(Math.floor(tot.min / 60), "hora", "horas") + " es lo máximo registrado este año.");
  return { texto: L.join("\n").trim(), tot, grupos, claves };
}

/* mensual: filas de resumen_mensual {anio, mes, estado, cortes, cortes_con_duracion, minutos, fluctuaciones, sectores} */
function sumarMes(filas, anio, mes, alcance) {
  const r = { c: 0, cd: 0, min: 0, f: 0, sec: 0, hay: false, secFalta: false };
  for (const x of filas) if (x.anio === anio && x.mes === mes && (alcance === "Venezuela" || x.estado === alcance)) {
    r.c += +x.cortes; r.cd += +(x.cortes_con_duracion ?? x.cortes); r.min += +x.minutos; r.f += +x.fluctuaciones;
    if (x.sectores === null || x.sectores === undefined) r.secFalta = true; else r.sec += +x.sectores;
    r.hay = true;
  }
  return r;
}
const pct = (a, b) => b ? Math.round((a / b - 1) * 100) : null;
const sg = p => p === null ? "s/d" : (p > 0 ? "+" : p < 0 ? "- " : "") + Math.abs(p) + "%";
const verbo = p => p === null ? "s/d" : (p >= 0 ? "Aumentaron " : "Disminuyeron ") + Math.abs(p) + "%";

function textoMensual({ filas, alcance, anio, mes }) {
  const cur = sumarMes(filas, anio, mes, alcance);
  const pa = mes === 1 ? anio - 1 : anio, pm = mes === 1 ? 12 : mes - 1;
  const prev = sumarMes(filas, pa, pm, alcance), ly = sumarMes(filas, anio - 1, mes, alcance);
  let maxC = 0, maxH = 0; for (let k = 1; k < mes; k++) { const a = sumarMes(filas, anio, k, alcance); maxC = Math.max(maxC, a.c); maxH = Math.max(maxH, a.min); }
  const recC = mes > 1 && cur.c > maxC, recH = mes > 1 && cur.min > maxH;
  const L = ["Activos por la Luz - " + alcance, "", "Informe de " + cap(MESES[mes - 1]) + " " + anio, "", "DATOS DEL MES",
    "Cortes " + cur.c, "Fluctuaciones " + cur.f, "Tiempo de cortes " + Math.floor(cur.min / 60) + " horas"];
  if (recC && recH) L.push("Las cifras de cortes y tiempo máximas del año"); else if (recC) L.push("La cifra de cortes más alta del año"); else if (recH) L.push("El tiempo de cortes más alto del año");
  L.push(""); if (!cur.secFalta) L.push("Sectores " + cur.sec, "");
  const pmN = MESES[pm - 1], lyN = MESES[mes - 1] + " " + (anio - 1);
  L.push("CORTES"); if (prev.hay) L.push("Comparados con " + pmN, verbo(pct(cur.c, prev.c))); if (ly.hay) L.push("Comparados con " + lyN, verbo(pct(cur.c, ly.c)));
  L.push("", "FLUCTUACIONES"); if (prev.hay) L.push("Comparadas con " + pmN + ": " + sg(pct(cur.f, prev.f))); if (ly.hay) L.push("Con " + lyN + " " + sg(pct(cur.f, ly.f)));
  L.push("", "TIEMPO"); if (prev.hay) L.push("Comparado con " + pmN + " " + sg(pct(cur.min, prev.min))); if (ly.hay) L.push("Con " + lyN + " " + sg(pct(cur.min, ly.min)));
  const ytd = { c: 0, f: 0, min: 0 }, ytdL = { c: 0, f: 0, min: 0 }; let hayL = false;
  for (let k = 1; k <= mes; k++) { const a = sumarMes(filas, anio, k, alcance), b = sumarMes(filas, anio - 1, k, alcance); ytd.c += a.c; ytd.f += a.f; ytd.min += a.min; ytdL.c += b.c; ytdL.f += b.f; ytdL.min += b.min; hayL = hayL || b.hay; }
  if (hayL) L.push("", "Acumulado año " + anio + " comparado con " + (anio - 1), "", "Cortes " + sg(pct(ytd.c, ytdL.c)), "Fluctuaciones " + sg(pct(ytd.f, ytdL.f)), "Tiempo " + sg(pct(ytd.min, ytdL.min)));
  return { texto: L.join("\n"), cur, prev, ly, pmN, lyN };
}

/* Día del histórico: solo hay totales (sin detalle por sector). filas: resumen_diario de ese día. */
function textoDiarioTotales({ filas, alcance, fecha, maxPrevioAnio }) {
  const t = { c: 0, cd: 0, min: 0, f: 0, sec: 0, secFalta: false };
  for (const x of filas) { t.c += +x.cortes; t.cd += +(x.cortes_con_duracion ?? x.cortes); t.min += +x.minutos; t.f += +x.fluctuaciones; if (x.sectores == null) t.secFalta = true; else t.sec += +x.sectores; }
  const d = new Date(fecha + "T12:00:00Z");
  const L = ["Activos por la luz- " + alcance, "", DIAS[d.getUTCDay()] + " " + d.getUTCDate() + "-" + (d.getUTCMonth() + 1) + "-" + d.getUTCFullYear(), ""];
  if (!filas.length) { L.push("No hubo reportes este día."); return { texto: L.join("\n"), t }; }
  if (!t.secFalta && t.sec) L.push(t.sec + (t.sec === 1 ? " sector " : " sectores ") + (alcance === "Venezuela" ? "del país" : "del estado") + " " + (t.sec === 1 ? "reportó." : "reportaron."), "");
  let s = "Total " + pl(t.c, "corte", "cortes"); if (t.min) s += "; " + fmtHM(t.min); if (t.f) s += " y " + pl(t.f, "fluctuación", "fluctuaciones");
  L.push(s + ".", "");
  if (t.cd && t.min) L.push("Promedio de duración de los cortes " + fmtHM(Math.round(t.min / t.cd)) + ".", "");
  if (maxPrevioAnio !== undefined && t.min > 0 && t.min > maxPrevioAnio) L.push("La duración de " + pl(Math.floor(t.min / 60), "hora", "horas") + " es lo máximo registrado este año.");
  return { texto: L.join("\n").trim(), t };
}
