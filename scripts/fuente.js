// Lector de la fuente oficial: quiniela.loteriadelaciudad.gob.ar
//
// La página principal lista los sorteos como
//   "27/11/2026 - 18:00 - Sorteo Nº 53225 - VESPERTINA"
// y cada sorteo se consulta en
//   /includes/resultados-data.php?sorteo=53225
// que devuelve JavaScript:  window.RESULTADOS_DATA = [ { ... } ];
// con los 20 números de cada jurisdicción.

const BASE = process.env.FUENTE_URL || 'https://quiniela.loteriadelaciudad.gob.ar';
const UA = 'Mozilla/5.0 (compatible; quinielas-en-vivo/1.0)';

// Código de jurisdicción en la fuente -> id en nuestro sitio
const JURISDICCIONES = {
  51: 'ciudad',
  53: 'provincia',
  72: 'santafe',
  55: 'cordoba',
  59: 'entrerios',
};

const TURNOS = ['previa', 'primera', 'matutina', 'vespertina', 'nocturna'];

function turnoDesdeTexto(t) {
  const s = String(t || '').toUpperCase();
  if (s.startsWith('PREV')) return 'previa';
  if (s.startsWith('PRI')) return 'primera';
  if (s.startsWith('MAT')) return 'matutina';
  if (s.startsWith('VES')) return 'vespertina';
  if (s.startsWith('NOC')) return 'nocturna';
  return null;
}

// "27/11/2026" -> "2026-11-27"
function fechaISO(dmy) {
  const [d, m, y] = dmy.replace(/\\\//g, '/').split('/');
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
}

async function pedir(ruta) {
  // Parámetro extra para evitar respuestas viejas guardadas en caché: durante el sorteo
  // la fuente va sumando loterías y sin esto se puede quedar con la primera versión.
  const url = BASE + ruta + (ruta.includes('?') ? '&' : '?') + '_=' + Date.now();
  const r = await fetch(url, {
    cache: 'no-store',
    headers: { 'User-Agent': UA, Accept: '*/*', 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error(`${ruta} respondió ${r.status}`);
  return r.text();
}

// Devuelve [{ numero, fecha, turno }] de la lista de sorteos de la página principal.
function parsearListaSorteos(html) {
  const texto = html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
  const re = /(\d{2}\/\d{2}\/\d{4})\s*-\s*\d{1,2}:\d{2}\s*-\s*Sorteo\s*N\S*\s*(\d+)\s*-\s*([A-ZÁÉÍÓÚ]+)/gi;
  const vistos = new Map();
  for (const m of texto.matchAll(re)) {
    const turno = turnoDesdeTexto(m[3]);
    if (!turno) continue;
    vistos.set(Number(m[2]), { numero: Number(m[2]), fecha: fechaISO(m[1]), turno });
  }
  return [...vistos.values()].sort((a, b) => a.numero - b.numero);
}

// Sorteos de una fecha. Si la página todavía no los lista (por ejemplo, un sorteo
// que está por empezar), estima el número contando turnos hacia adelante desde el
// último conocido (5 por día, de lunes a sábado). La respuesta se verifica después
// con su fecha y modalidad, así que una estimación errada no se publica.
function sorteosDeFecha(lista, fecha) {
  const delDia = lista.filter((s) => s.fecha === fecha);
  const res = new Map(delDia.map((s) => [s.turno, s.numero]));
  if (res.size === TURNOS.length || !lista.length) return res;

  const ultimo = lista[lista.length - 1];
  if (ultimo.fecha > fecha) return res;
  let n = ultimo.numero;
  let dia = new Date(ultimo.fecha + 'T12:00:00Z');
  let idx = TURNOS.indexOf(ultimo.turno);
  for (let guard = 0; guard < 60; guard++) {
    idx++;
    if (idx >= TURNOS.length) {
      idx = 0;
      do { dia = new Date(dia.getTime() + 86400000); } while (dia.getUTCDay() === 0);
    }
    n++;
    const f = dia.toISOString().slice(0, 10);
    if (f > fecha) break;
    if (f === fecha && !res.has(TURNOS[idx])) res.set(TURNOS[idx], n);
  }
  return res;
}

// Convierte la respuesta de resultados-data.php en
// { sorteo, fecha, turno, jurisdicciones: { ciudad: [20 números o null], ... } }
function parsearResultados(js) {
  const m = js.match(/RESULTADOS_DATA\s*=\s*(\[[\s\S]*?\])\s*;\s*(?:window\.|$)/);
  if (!m) throw new Error('No encontré RESULTADOS_DATA en la respuesta');
  const datos = JSON.parse(m[1]);
  const d = Array.isArray(datos) ? datos[0] : datos;
  if (!d) return null;
  const out = {
    sorteo: Number(d.sorteo),
    fecha: d.fecha ? fechaISO(String(d.fecha)) : null,
    turno: turnoDesdeTexto(d.modalidad),
    jurisdicciones: {},
  };
  for (const [codigo, j] of Object.entries(d.jurisdicciones || {})) {
    const id = JURISDICCIONES[Number(codigo)];
    if (!id) continue;
    const numeros = Array(20).fill(null);
    for (const { pos, val } of j.numeros || []) {
      const p = Number(pos);
      const v = String(val ?? '').trim();
      if (p >= 1 && p <= 20 && /^\d{4}$/.test(v)) numeros[p - 1] = v;
    }
    out.jurisdicciones[id] = numeros;
  }
  return out;
}

async function listaSorteos() {
  return parsearListaSorteos(await pedir('/'));
}

async function resultadosSorteo(numero) {
  return parsearResultados(await pedir(`/includes/resultados-data.php?sorteo=${numero}`));
}

module.exports = {
  JURISDICCIONES, TURNOS, parsearListaSorteos, sorteosDeFecha, parsearResultados,
  listaSorteos, resultadosSorteo,
};
