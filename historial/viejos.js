// Historial viejo (2020 a fines de 2023) de las provincias.
//
// La Lotería de la Ciudad publica por número de sorteo solo desde fines de 2020 y, antes de
// diciembre de 2023, trae únicamente los números de la Ciudad. Lo que falta se saca de sitios
// que guardan los resultados por fecha. Como ninguno es oficial y a veces se equivocan
// (ej.: quinielanacional1 tiene la Matutina de Buenos Aires repetida en Santa Fe el 14/10/2022),
// un extracto se guarda si dos sitios distintos traen los mismos 20 números. Si lo tiene uno solo,
// se acepta únicamente de un sitio que acierte el 98% o más contra los extractos oficiales de la
// Ciudad. Lo que se contradice queda anotado en estado.viejos.dudas y no se publica.

const https = require('node:https');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const dos = (n) => String(n).padStart(2, '0');

const SITIOS = {
  quinielanacional1: {
    lots: { ciudad: 'Nacional', provincia: 'Buenos-Aires', santafe: 'Santa-Fe', cordoba: 'Cordoba', entrerios: 'Entre-Rios' },
    url: (lot, y, m, d) => `https://quinielanacional1.com.ar/Quiniela-${lot}/${dos(d)}-${dos(m)}-${dos(y % 100)}`,
  },
  quinieleando: {
    lots: { ciudad: 'nacional', provincia: 'buenosaires', santafe: 'santafe', cordoba: 'cordoba', entrerios: 'entrerios' },
    url: (lot, y, m, d) => `https://quinieleando.com.ar/quinielas/${lot}/resultados-del-${dos(d)}-${dos(m)}-${y}`,
  },
  // Los que siguen no tienen todos los años: solo para desempatar
  soytimbero: {
    lots: { ciudad: 'ciudad-buenos-aires', provincia: 'provincia-buenos-aires', santafe: 'santa-fe', cordoba: 'cordoba', entrerios: 'entre-rios' },
    url: (lot, y, m, d) => `https://soytimbero.com/quinielas/${lot}/sorteos-${d}-${m}-${y}`,
  },
  nacionalquiniela: {
    lots: { ciudad: 'nacional', provincia: 'provincia', santafe: 'santa-fe', cordoba: 'cordoba', entrerios: 'entre-rios' },
    url: (lot, y, m, d) => `https://www.nacionalquiniela.com/quiniela-${lot}.php?del-dia=${y}-${dos(m)}-${dos(d)}`,
  },
};
const PRINCIPALES = ['quinielanacional1', 'quinieleando'];
const DESEMPATE = ['soytimbero', 'nacionalquiniela'];

function pedir(url, saltos = 0) {
  return new Promise((ok, mal) => {
    const req = https.get(url, { headers: { 'User-Agent': UA, Accept: 'text/html,*/*', 'Accept-Language': 'es-AR,es;q=0.9' }, timeout: 20000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && saltos < 3) {
        res.resume();
        return ok(pedir(new URL(res.headers.location, url).href, saltos + 1));
      }
      const partes = [];
      res.on('data', (c) => partes.push(c));
      res.on('error', mal);
      res.on('end', () => {
        if (res.statusCode === 404 || res.statusCode === 410) return ok(''); // no tiene esa fecha
        if (res.statusCode !== 200) return mal(new Error(`${url} respondió ${res.statusCode}`));
        ok(Buffer.concat(partes).toString('utf8'));
      });
    });
    req.on('timeout', () => req.destroy(new Error(`${url}: tardó demasiado`)));
    req.on('error', mal);
  });
}

function aTexto(html) {
  return html.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ');
}

// ¿La página es de la fecha pedida? (si no la tienen, algunos sitios muestran la de hoy)
function esDeFecha(texto, fecha) {
  const [y, m, d] = fecha.split('-').map(Number);
  const re = new RegExp(`(?<!\\d)0?${d}\\s*[/-]\\s*0?${m}\\s*[/-]\\s*(?:${y}|${dos(y % 100)})(?!\\d)|(?<!\\d)0?${d}\\s+(?:de\\s+)?${MESES[m - 1]}\\s+(?:de\\s+)?${y}`, 'i');
  return re.test(texto);
}

// Los 20 números de un tramo de texto: "1 8367 2 3897 ..." en cualquier orden, o 20 números seguidos.
// Algún sitio escribe la Nocturna de Santa Fe con 5 cifras (07401): se usan las últimas 4, como el resto.
function veinte(tramo) {
  const nums = Array(20).fill(null);
  for (const m of tramo.matchAll(/(?<!\d)(\d{1,2})(?!\d)\D{1,6}?(\d{4,5})(?!\d)/g)) {
    const p = Number(m[1]);
    if (p >= 1 && p <= 20 && nums[p - 1] === null) nums[p - 1] = m[2].slice(-4);
  }
  if (nums.every(Boolean)) return nums;
  const sueltos = (tramo.match(/(?<!\d)\d{4,5}(?!\d)/g) || []).map((n) => n.slice(-4));
  return sueltos.length === 20 ? sueltos : null;
}

// Devuelve { turno: [20 números] } con lo que se pudo leer completo
function parsear(html, fecha) {
  let t = aTexto(html);
  if (!esDeFecha(t, fecha)) return {};
  t = t.replace(/\d{1,2}\s*[/-]\s*\d{1,2}\s*[/-]\s*\d{2,4}/g, ' ')
    .replace(/\d{1,2}\s+(?:de\s+)?(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(?:\s+(?:de\s+)?\d{4})?/gi, ' ');
  const marcas = [...t.matchAll(/\b(previa|primera|matutina|vespertina|nocturna|tarde|turista)\b/gi)];
  const out = {};
  marcas.forEach((m, i) => {
    const turno = m[1].toLowerCase();
    if (turno === 'tarde' || turno === 'turista' || out[turno]) return;
    const nums = veinte(t.slice(m.index + m[0].length, i + 1 < marcas.length ? marcas[i + 1].index : m.index + 3000));
    if (nums) out[turno] = nums;
  });
  return out;
}

const fallas = {};
async function leer(sitio, lot, fecha) {
  const s = SITIOS[sitio];
  const [y, m, d] = fecha.split('-').map(Number);
  for (let i = 0; i < 3; i++) {
    try {
      const html = await pedir(s.url(s.lots[lot], y, m, d));
      fallas[sitio] = 0;
      return parsear(html, fecha);
    } catch (e) {
      if (i === 2) { fallas[sitio] = (fallas[sitio] || 0) + 1; console.warn(`  ${e.message}`); return null; }
      await espera(3000 * (i + 1));
    }
  }
}

const igual = (a, b) => a && b && a.join() === b.join();

// Junta lo que dicen los sitios de una lotería en un día:
// { seguros: { turno: [20] }, dudas: [turnos], falla: true si algún sitio principal no respondió }
async function unDia(lot, fecha, faltan) {
  const leidos = await Promise.all(PRINCIPALES.map((s) => leer(s, lot, fecha)));
  const falla = leidos.some((r) => r === null);
  const seguros = {};
  const resolver = () => {
    const pend = [];
    for (const t of faltan) {
      if (seguros[t]) continue;
      const v = leidos.map((r) => r && r[t]).filter(Boolean);
      const par = v.find((a, i) => v.some((b, j) => j > i && igual(a, b)));
      if (par) seguros[t] = par; else if (v.length) pend.push(t);
    }
    return pend;
  };
  let dudas = resolver();
  for (const s of DESEMPATE) {
    if (!dudas.length || falla) break;
    leidos.push(await leer(s, lot, fecha));
    dudas = resolver();
  }
  return { seguros, dudas, falla };
}

// Los dos sitios principales a veces repiten el MISMO error: un extracto copiado en otra lotería u
// otro turno. Dos extractos de 20 números iguales es imposible, así que se revisa el grupo repetido
// con los sitios de desempate: vale el que da números distintos para todos y confirma al menos uno.
// grupo: [{ fecha, turno, lot, oficial }], texto: los 20 números repetidos (lista).
// Devuelve la lista de 20 números que va en cada uno, o null (= borrar) si no se pudo aclarar.
async function resolverRepetido(grupo, nums) {
  for (const s of DESEMPATE) {
    const v = [];
    for (const g of grupo) { const r = g.oficial ? { [g.turno]: nums } : await leer(s, g.lot, g.fecha); v.push((r && r[g.turno]) || null); }
    if (v.some((x) => !x)) continue;
    if (new Set(v.map((x) => x.join())).size === v.length && v.some((x) => igual(x, nums))) return v;
  }
  return grupo.map((g) => (g.oficial ? nums : null));
}

// Un solo sitio tiene ese sorteo (en 2020 pasa mucho con Córdoba): vale si ningún otro dice algo distinto
// y si el sitio demostró ser confiable contra los extractos oficiales de la Ciudad (ver medir).
async function unicoSitio(lot, fecha, turnos, confiables) {
  const out = {}, contradice = [];
  const leidos = {};
  for (const s of PRINCIPALES.concat(DESEMPATE)) leidos[s] = await leer(s, lot, fecha);
  for (const t of turnos) {
    const con = Object.keys(leidos).filter((s) => leidos[s] && leidos[s][t]);
    const distintos = new Set(con.map((s) => leidos[s][t].join()));
    if (distintos.size > 1) contradice.push(t);
    else if (con.length > 1 || (con.length === 1 && confiables.includes(con[0]))) out[t] = leidos[con[0]][t];
  }
  return { out, contradice };
}

// Compara cada sitio principal con extractos oficiales: { sitio: { bien, mal } }
async function medir(oficiales) { // [{ fecha, lot, turnos: { turno: 'texto de 80' } }]
  const cuenta = {};
  for (const s of PRINCIPALES) cuenta[s] = { bien: 0, mal: 0 };
  for (const o of oficiales) await Promise.all(PRINCIPALES.map(async (s) => {
    const r = (await leer(s, o.lot, o.fecha)) || {};
    for (const [t, x] of Object.entries(o.turnos)) if (r[t]) cuenta[s][r[t].join('') === x ? 'bien' : 'mal']++;
  }));
  return cuenta;
}

module.exports = { unicoSitio, medir, resolverRepetido, parsear, veinte, unDia, leer, fallas, SITIOS };
