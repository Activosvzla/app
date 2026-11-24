/* Circuitos: inferencia a partir de cortes simultáneos e informe por circuito. Solo lo usa el panel de revisión. */
const CIRC = {
  TOL_MIN: 10,     // dos sectores "se fueron juntos" si sus cortes empiezan a 10 minutos o menos
  DIAS: 20,        // se miran los últimos 20 días en que ambos sectores reportaron
  REVISAR: 16      // 16 a 19 de 20: casi siempre juntos → revisar
};

const claveSecC = (e, m, s) => e + "|" + m + "|" + claveSector(s);

/* Índice: sector → fecha → lista de inicios (ms). Solo cortes. */
function indicePorSector(eventos) {
  const idx = new Map();
  for (const e of eventos) {
    if (e.tipo !== "corte") continue;
    const k = claveSecC(e.estado, e.municipio, e.sector);
    let s = idx.get(k);
    if (!s) idx.set(k, s = { estado: e.estado, municipio: e.municipio, nombre: e.sector, dias: new Map() });
    const t = new Date(e.inicio).getTime();
    (s.dias.get(e.fecha) || s.dias.set(e.fecha, []).get(e.fecha)).push(t);
  }
  return idx;
}

/* Compara dos sectores en los últimos N días en que ambos reportaron. */
function compararPar(a, b) {
  const comunes = [...a.dias.keys()].filter(d => b.dias.has(d)).sort().reverse();
  const ult = comunes.slice(0, CIRC.DIAS);
  let juntos = 0;
  for (const d of ult) {
    const ta = a.dias.get(d), tb = b.dias.get(d);
    if (ta.some(x => tb.some(y => Math.abs(x - y) <= CIRC.TOL_MIN * 60e3))) juntos++;
  }
  const estado = ult.length < CIRC.DIAS ? "faltan" : juntos === CIRC.DIAS ? "mismo" : juntos >= CIRC.REVISAR ? "revisar" : "distinto";
  return { comunes: comunes.length, mirados: ult.length, juntos, estado };
}

/* circuitos: filas de la tabla circuitos {id, estado, municipio, nombre, sectores[]}.
   Devuelve propuestas nuevas y alertas sobre los circuitos ya aprobados. */
function inferirCircuitos(eventos, circuitos) {
  const idx = indicePorSector(eventos);
  const circDe = new Map(); // clave sector → [circuito]
  for (const c of circuitos) for (const s of c.sectores || []) {
    const k = claveSecC(c.estado, c.municipio, s); (circDe.get(k) || circDe.set(k, []).get(k)).push(c);
  }
  const porMun = new Map();
  for (const [k, s] of idx) { const m = s.estado + "|" + s.municipio; (porMun.get(m) || porMun.set(m, []).get(m)).push(k); }
  const pares = new Map(); const parK = (a, b) => a < b ? a + "§" + b : b + "§" + a;
  let paresConDatos = 0, paresTotal = 0;
  for (const lista of porMun.values()) {
    for (let i = 0; i < lista.length; i++) for (let j = i + 1; j < lista.length; j++) {
      const r = compararPar(idx.get(lista[i]), idx.get(lista[j])); paresTotal++;
      if (r.comunes) pares.set(parK(lista[i], lista[j]), r);
      if (r.mirados >= CIRC.DIAS) paresConDatos++;
    }
  }
  const par = (a, b) => pares.get(parK(a, b)) || { comunes: 0, mirados: 0, juntos: 0, estado: "faltan" };

  // Grupos: sectores unidos por pares "mismo" (20 de 20)
  const padre = new Map(); const raiz = x => { while (padre.get(x) !== x) { padre.set(x, padre.get(padre.get(x))); x = padre.get(x); } return x; };
  for (const k of idx.keys()) padre.set(k, k);
  for (const [pk, r] of pares) if (r.estado === "mismo") { const [a, b] = pk.split("§"); padre.set(raiz(a), raiz(b)); }
  const grupos = new Map();
  for (const k of idx.keys()) { const r = raiz(k); (grupos.get(r) || grupos.set(r, []).get(r)).push(k); }

  const propuestas = [];
  for (const g of grupos.values()) {
    if (g.length < 2) continue;
    const circs = new Set(); let sinCirc = [];
    g.forEach(k => { const c = circDe.get(k); if (c) c.forEach(x => circs.add(x)); else sinCirc.push(k); });
    // Pares dentro del grupo que no cuadran
    const dudas = [];
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) { const r = par(g[i], g[j]); if (r.estado === "revisar" || r.estado === "distinto") dudas.push([g[i], g[j], r]); }
    const s0 = idx.get(g[0]);
    const nombres = g.map(k => idx.get(k).nombre);
    const evidencia = Math.min(...g.slice(1).map(k => Math.max(...g.filter(x => x !== k).map(x => par(k, x).juntos))));
    if (circs.size === 0) propuestas.push({ tipo: "nuevo", estado: s0.estado, municipio: s0.municipio, sectores: nombres, dudas, evidencia });
    else if (circs.size === 1 && sinCirc.length) { const c = [...circs][0]; propuestas.push({ tipo: "agregar", circuito: c, estado: s0.estado, municipio: s0.municipio, sectores: sinCirc.map(k => idx.get(k).nombre), dudas, evidencia }); }
    else if (circs.size > 1) {
      // Sectores de circuitos distintos que siempre se van juntos
      const cs = [...circs]; const todosEnCirc = g.every(k => circDe.has(k));
      if (todosEnCirc || sinCirc.length) propuestas.push({ tipo: "unir", circuitos: cs, estado: s0.estado, municipio: s0.municipio, sectores: nombres, dudas, evidencia });
    }
  }
  // Alertas: dentro de un circuito aprobado, sectores que ya no se van juntos
  const alertas = [];
  for (const c of circuitos) {
    const ks = (c.sectores || []).map(s => claveSecC(c.estado, c.municipio, s)).filter(k => idx.has(k));
    for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) {
      const r = par(ks[i], ks[j]);
      if (r.estado === "distinto" || r.estado === "revisar") alertas.push({ circuito: c, a: idx.get(ks[i]).nombre, b: idx.get(ks[j]).nombre, r });
    }
  }
  return { propuestas, alertas, sectores: idx.size, paresConDatos, paresTotal };
}

/* Informe por circuito. Un corte de circuito = cortes de sus sectores que empiezan a 10 minutos o menos
   uno del otro; sus horas se cuentan una sola vez (inicio más temprano, llegada = mediana). */
function informeCircuitos(eventos, circuitos) {
  const circDe = new Map();
  for (const c of circuitos) for (const s of c.sectores || []) {
    const k = claveSecC(c.estado, c.municipio, s); (circDe.get(k) || circDe.set(k, []).get(k)).push(c.id);
  }
  const cortes = eventos.filter(e => e.tipo === "corte").sort((a, b) => a.inicio.localeCompare(b.inicio));
  const tol = CIRC.TOL_MIN * 60e3;
  // Asignar cada corte de sector a un circuito
  const porCirc = new Map(); const sinCirc = { cortes: 0, sectores: new Set() };
  const inicioMs = e => new Date(e.inicio).getTime();
  for (const e of cortes) {
    const k = claveSecC(e.estado, e.municipio, e.sector); const cs = circDe.get(k);
    if (!cs) { sinCirc.cortes++; sinCirc.sectores.add(k); continue; }
    let elegido = cs[0];
    if (cs.length > 1) {
      // el circuito donde otro sector cortó a la vez
      const t = inicioMs(e);
      const otro = cs.find(cid => cortes.some(x => x !== e && Math.abs(inicioMs(x) - t) <= tol && (circDe.get(claveSecC(x.estado, x.municipio, x.sector)) || []).includes(cid) && claveSecC(x.estado, x.municipio, x.sector) !== k));
      if (otro) elegido = otro;
    }
    (porCirc.get(elegido) || porCirc.set(elegido, []).get(elegido)).push(e);
  }
  const filas = [];
  for (const c of circuitos) {
    const evs = porCirc.get(c.id) || [];
    const grupos = []; let g = null, previo = 0;
    for (const e of evs) { const t = inicioMs(e); if (!g || t - previo > tol) grupos.push(g = []); g.push(e); previo = t; }
    let min = 0, conDur = 0; const secs = new Set();
    for (const gr of grupos) {
      gr.forEach(e => secs.add(claveSector(e.sector)));
      const fins = gr.map(e => e.fin).filter(Boolean).sort();
      if (fins.length) { const fin = fins[Math.ceil(fins.length / 2) - 1]; const d = Math.round((new Date(fin) - new Date(gr[0].inicio)) / 60e3); if (d > 0) { min += d; conDur++; } }
    }
    filas.push({ circuito: c, cortes: grupos.length, conDur, min, sectores: secs.size, cortesSector: evs.length });
  }
  return { filas, sinCirc };
}

if (typeof module !== "undefined") module.exports = { CIRC, inferirCircuitos, informeCircuitos, compararPar, indicePorSector };
