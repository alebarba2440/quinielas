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

// Cada pedido va por una conexión nueva y sin cookies. La fuente está detrás de un
// balanceador con varios servidores y alguno se queda con datos viejos: si el robot
// reusa la conexión (o la cookie de "afinidad"), queda pegado a ese servidor y recibe
// vacío durante todo el sorteo. Pasó el 28/11/2026: las corridas nuevas traían los
// números al instante y la que ya estaba corriendo no los veía.
const http = require('node:http');
const https = require('node:https');

function pedir(ruta, { sinCache = true } = {}) {
  // Parámetro extra para evitar respuestas viejas guardadas en caché.
  const url = new URL(BASE + ruta + (sinCache ? (ruta.includes('?') ? '&' : '?') + '_=' + Date.now() : ''));
  const lib = url.protocol === 'http:' ? http : https;
  return new Promise((ok, mal) => {
    const req = lib.get(url, {
      agent: false, // conexión nueva en cada pedido
      headers: {
        'User-Agent': UA, Accept: '*/*', 'Accept-Language': 'es-AR,es;q=0.9',
        'Cache-Control': 'no-cache', Pragma: 'no-cache', Connection: 'close',
        // La página oficial pide los resultados desde su portada: mandamos lo mismo que el navegador.
        Referer: BASE + '/',
      },
      timeout: 20000,
    }, (res) => {
      let cuerpo = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { cuerpo += c; });
      res.on('end', () => (res.statusCode >= 200 && res.statusCode < 300 ? ok(cuerpo) : mal(new Error(`${ruta} respondió ${res.statusCode}`))));
    });
    req.on('timeout', () => req.destroy(new Error(`${ruta}: tardó demasiado`)));
    req.on('error', mal);
  });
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
// Sorteo conocido para estimar cuando la portada no trae la lista.
const ANCLA = { numero: 53227, fecha: '2026-11-28', turno: 'previa' };

// turnosDia(f): turnos que se sortean ese día (por feriados o días especiales); por defecto todos.
function sorteosDeFecha(lista, fecha, turnosDia = () => TURNOS) {
  if (fecha >= ANCLA.fecha && (!lista.length || lista[lista.length - 1].numero < ANCLA.numero)) lista = lista.concat([ANCLA]);
  const delDia = lista.filter((s) => s.fecha === fecha);
  const res = new Map(delDia.map((s) => [s.turno, s.numero]));
  if (res.size === TURNOS.length || !lista.length) return res;

  const ultimo = lista[lista.length - 1];
  if (ultimo.fecha > fecha) return res;
  let n = ultimo.numero;
  let dia = new Date(ultimo.fecha + 'T12:00:00Z');
  let idx = TURNOS.indexOf(ultimo.turno);
  for (let guard = 0; guard < 60; guard++) {
    for (let k = 0; k < 60; k++) {
      idx++;
      if (idx >= TURNOS.length) {
        idx = 0;
        do { dia = new Date(dia.getTime() + 86400000); } while (dia.getUTCDay() === 0);
      }
      if (turnosDia(dia.toISOString().slice(0, 10)).includes(TURNOS[idx])) break;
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
  const ruta = `/includes/resultados-data.php?sorteo=${numero}`;
  let r = parsearResultados(await pedir(ruta));
  // Si viene vacío, probar exactamente como lo pide el navegador (sin el parámetro extra).
  if (!r) r = parsearResultados(await pedir(ruta, { sinCache: false }));
  return r;
}

module.exports = {
  JURISDICCIONES, TURNOS, parsearListaSorteos, sorteosDeFecha, parsearResultados,
  listaSorteos, resultadosSorteo,
};
