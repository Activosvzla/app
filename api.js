/* Conexión con la base de datos (Supabase) o, si no está configurada, modo demo local. */

class ErrorEnvio extends Error { constructor(msg, permanente) { super(msg); this.permanente = permanente; } }

function crearApiSupabase() {
  const URL = CONFIG.SUPABASE_URL.replace(/\/+$/, ""), KEY = CONFIG.SUPABASE_ANON_KEY;
  async function pedir(path, { method = "GET", body, headers = {}, timeout = 15000 } = {}) {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), timeout);
    let res;
    try {
      res = await fetch(URL + path, { method, cache: "no-store", signal: ctrl.signal,
        headers: Object.assign({ apikey: KEY, "Content-Type": "application/json" }, /^eyJ/.test(KEY) ? { Authorization: "Bearer " + KEY } : {}, headers),
        body: body ? JSON.stringify(body) : undefined });
    } catch (e) { throw new ErrorEnvio("Sin conexión", false); } finally { clearTimeout(t); }
    const txt = await res.text(); let data = null; try { data = txt ? JSON.parse(txt) : null; } catch (e) {}
    if (!res.ok) { const msg = (data && (data.message || data.hint)) || ("Error " + res.status); throw new ErrorEnvio(msg, /RECHAZO/.test(msg)); }
    return { data, res };
  }
  async function todo(path) {
    const out = []; const N = 1000;
    for (let desde = 0; ; desde += N) {
      const { data } = await pedir(path, { headers: { "Range-Unit": "items", Range: desde + "-" + (desde + N - 1) } });
      out.push(...(data || [])); if (!data || data.length < N) break;
    }
    return out;
  }
  return {
    demo: false,
    async enviar(r) {
      const { data } = await pedir("/rest/v1/rpc/registrar_reporte", { method: "POST", body: {
        p_id: r.id, p_dispositivo: r.dispositivo, p_tipo: r.tipo, p_alcance: r.alcance, p_estado: r.estado,
        p_municipio: r.municipio, p_sector: r.sector, p_inicio: r.inicio, p_fin: r.fin || null } });
      return data;
    },
    eventos: (desde, hasta) => todo(`/rest/v1/eventos?select=id,tipo,estado,municipio,sector,inicio,fin,reportes,fecha,fluct_id&fecha=gte.${desde}&fecha=lte.${hasta}&order=inicio`),
    resumenMensual: () => todo("/rest/v1/resumen_mensual?select=*"),
    resumenDiario: desde => todo(`/rest/v1/resumen_diario?select=*&fecha=gte.${desde}`),
    catalogo: () => todo("/rest/v1/catalogo_sectores?select=estado,municipio,nombre")
  };
}

/* ---------- Modo demo: histórico real de la asociación + tus reportes, todo en el teléfono ---------- */
function crearApiDemo() {
  const H = typeof DEMO_HIST !== "undefined" ? DEMO_HIST : { mensual: [], diario: [], reportes: [] };
  const mios = () => store.get("demo_reportes", []);
  const todos = () => agrupar(H.reportes.concat(mios()));
  const diaHist = new Set(H.diario.map(d => d.fecha + "|" + d.estado));
  const mesHist = new Set(H.mensual.map(m => m.anio + "-" + m.mes + "|" + m.estado));
  function resumir(evs, clave) {
    const m = new Map();
    for (const e of evs) {
      const k = clave(e); let r = m.get(k);
      if (!r) m.set(k, r = { cortes: 0, cortes_con_duracion: 0, minutos: 0, fluctuaciones: 0, _s: new Set(), _f: new Set() });
      r._s.add(e.municipio + "|" + claveSector(e.sector));
      if (e.tipo === "fluctuacion") { r._f.add(e.fluct_id); r.fluctuaciones = r._f.size; continue; }
      r.cortes++; const d = durMin(e); if (d !== null) { r.cortes_con_duracion++; r.minutos += d; }
    }
    return m;
  }
  const espera = v => new Promise(r => setTimeout(() => r(v), 120));
  return {
    demo: true,
    async enviar(r) {
      if (store.get("demo_sin_red", false)) throw new ErrorEnvio("Sin conexión (simulada)", false);
      const l = mios(); const i = l.findIndex(x => x.id === r.id);
      if (i >= 0) l[i].fin = r.fin; else l.push(Object.assign({ descartado: false }, r));
      store.set("demo_reportes", l); return espera(i >= 0 ? "actualizado" : "creado");
    },
    eventos: (desde, hasta) => espera(todos().filter(e => e.fecha >= desde && e.fecha <= hasta).sort((a, b) => a.inicio.localeCompare(b.inicio))),
    resumenMensual: () => {
      const out = H.mensual.map(x => Object.assign({ cortes_con_duracion: null }, x));
      const m = resumir(todos(), e => +e.fecha.slice(0, 4) + "-" + +e.fecha.slice(5, 7) + "|" + e.estado);
      for (const [k, r] of m) { if (mesHist.has(k)) continue; const [ym, estado] = k.split("|"); const [y, mo] = ym.split("-"); out.push({ anio: +y, mes: +mo, estado, cortes: r.cortes, cortes_con_duracion: r.cortes_con_duracion, minutos: r.minutos, fluctuaciones: r.fluctuaciones, sectores: r._s.size }); }
      return espera(out);
    },
    resumenDiario: desde => {
      const out = H.diario.filter(d => d.fecha >= desde).map(x => Object.assign({ cortes_con_duracion: null, con_detalle: false }, x));
      const m = resumir(todos().filter(e => e.fecha >= desde), e => e.fecha + "|" + e.estado);
      for (const [k, r] of m) { if (diaHist.has(k)) continue; const [fecha, estado] = k.split("|"); out.push({ fecha, estado, cortes: r.cortes, cortes_con_duracion: r.cortes_con_duracion, minutos: r.minutos, fluctuaciones: r.fluctuaciones, sectores: r._s.size, con_detalle: true }); }
      return espera(out);
    },
    catalogo: () => espera([])
  };
}

const API = (CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY) ? crearApiSupabase() : crearApiDemo();
