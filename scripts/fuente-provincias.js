// Extractos leídos de la página oficial de cada lotería, que suelen salir antes que en la de la Ciudad:
//   Buenos Aires: https://loteria.gba.gob.ar/resultados (solo su lotería, los 5 turnos del día)
//   Córdoba:      https://www.loteriadecordoba.com.ar/api/sorteos/quiniela?fechaTipoJuego=...&tipoJuego=... (todas menos Oro)
//   Santa Fe:     https://apps.loteriasantafe.gov.ar/Extractos/paginas/mostrarQuinielaVespertina.xhtml (todas)
//
// Cada lector devuelve { jurisdiccion: [20 números] } del turno y la fecha pedidos, solo extractos
// completos, o {} si todavía no están. Si la fecha de la página no coincide, no devuelve nada.

const https = require('node:https');

const AGENTE = 'Mozilla/5.0 (compatible; quinielas-en-vivo/1.0)'; // el mismo de fuente.js

// hasta(texto): si devuelve true se corta la descarga (la página de Buenos Aires pesa 3 MB por los PDF que lleva adentro)
function pedir(url, { espera = 12000, hasta = null } = {}) {
  return new Promise((ok, mal) => {
    let reloj;
    const req = https.get(url, {
      agent: false,
      headers: { 'User-Agent': AGENTE, Accept: '*/*', 'Accept-Language': 'es-AR,es;q=0.9', 'Cache-Control': 'no-cache', Connection: 'close' },
    }, (res) => {
      let t = '';
      const fin = () => { clearTimeout(reloj); ok({ codigo: res.statusCode, texto: t }); };
      res.setEncoding('utf8');
      res.on('data', (c) => { t += c; if (hasta && hasta(t)) { fin(); req.destroy(); } });
      res.on('end', fin);
      res.on('error', mal);
    });
    reloj = setTimeout(() => req.destroy(new Error('tardó demasiado')), espera);
    req.on('error', (e) => { clearTimeout(reloj); mal(e); });
  });
}

// pares: [[posición, número]]. Devuelve los 20 números o null si falta alguno.
function veinte(pares, cifras) {
  const nums = Array(20).fill(null);
  for (const [pos, val] of pares) {
    const p = Number(pos), v = String(val == null ? '' : val).trim();
    if (p >= 1 && p <= 20 && new RegExp(`^\\d{${cifras}}$`).test(v)) nums[p - 1] = v;
  }
  return nums.every(Boolean) ? nums : null;
}

// ---------- Buenos Aires ----------
const TURNO_BA = { 'la previa': 'previa', 'el primero': 'primera', matutina: 'matutina', vespertina: 'vespertina', nocturna: 'nocturna' };
function parsearBuenosAires(html, fecha, turno) {
  const [y, m, d] = fecha.split('-');
  for (const b of html.split(/<h3>\s*Quiniela\s+/).slice(1)) {
    if (TURNO_BA[b.slice(0, b.indexOf('<')).trim().toLowerCase()] !== turno) continue;
    const f = b.match(/fechaSorteo">\s*(\d{2}\/\d{2}\/\d{4})/);
    if (!f || f[1] !== `${d}/${m}/${y}`) return {};
    const nums = veinte([...b.matchAll(/<span>\s*(\d{2})\s*<\/span>\s*<span>\s*(\d{4})\s*<\/span>/g)].map((x) => [x[1], x[2]]), 4);
    return nums ? { provincia: nums } : {};
  }
  return {};
}
async function buenosAires(fecha, turno) {
  // Alcanza con el principio: los números terminan antes del primer PDF
  const r = await pedir(`https://loteria.gba.gob.ar/resultados?_=${Date.now()}`, { hasta: (t) => t.includes('data:application/pdf') });
  if (r.codigo !== 200) throw new Error(`respondió ${r.codigo}`);
  return parsearBuenosAires(r.texto, fecha, turno);
}

// ---------- Córdoba ----------
const TIPO_CBA = { previa: 'la previa', primera: 'primera', matutina: 'matutino', vespertina: 'vespertino', nocturna: 'nocturno' };
const LOT_CBA = { LOTBA: 'ciudad', 'BUENOS AIRES': 'provincia', CORDOBA: 'cordoba', 'SANTA FE': 'santafe', 'ENTRE RIOS': 'entrerios' };
function parsearCordoba(json, fecha, turno) {
  const d = json && json.data;
  if (!d || String(d.fecha_sorteo).slice(0, 10) !== fecha || d.tipo_juego !== TIPO_CBA[turno]) return {};
  const out = {};
  for (const l of d.resultado || []) {
    const jur = LOT_CBA[String(l.nombre).replace(/\s+/g, ' ').trim().toUpperCase()];
    const nums = jur && veinte((l.numeros || []).map((n) => [n.posicion, n.numero]), 4);
    if (nums) out[jur] = nums;
  }
  return out;
}
async function cordoba(fecha, turno) {
  const r = await pedir(`https://www.loteriadecordoba.com.ar/api/sorteos/quiniela?fechaTipoJuego=${fecha}&tipoJuego=${encodeURIComponent(TIPO_CBA[turno])}`);
  if (r.codigo === 404) return {}; // todavía no está
  if (r.codigo !== 200) throw new Error(`respondió ${r.codigo}`);
  return parsearCordoba(JSON.parse(r.texto), fecha, turno);
}

// ---------- Santa Fe ----------
const LOT_SF = { 'LOTERIA NACIONAL': 'ciudad', 'LOTERIA DE BS. AS.': 'provincia', 'LOTERIA DE SANTA FE': 'santafe', 'LOTERIA DE URUGUAY': 'oro', 'LOTERIA DE ENTRE RIOS': 'entrerios', 'LOTERIA DE CORDOBA': 'cordoba' };
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
// La página muestra el último sorteo; la fecha sale de los menús: "Diciembre 2026" y "Martes 29 - 8878"
function parsearSantaFe(html, fecha) {
  const primera = (id) => { const i = html.indexOf(id); const m = i < 0 ? null : html.slice(i).match(/<option value="([^"]*)"/); return m ? m[1] : ''; };
  const [y, m, d] = fecha.split('-').map(Number);
  if (primera('form:mesSeleccionado_input') !== `${MESES[m - 1]} ${y}`) return {};
  if (primera('form:sorteoSeleccionado_input').split(' - ')[0] !== `${DIAS[new Date(fecha + 'T12:00:00Z').getUTCDay()]} ${d}`) return {};
  const out = {};
  for (const b of html.split(/<h3>\s*\d+ - /).slice(1)) {
    const jur = LOT_SF[b.slice(0, b.indexOf('<')).trim().toUpperCase()];
    const nums = jur && veinte([...b.matchAll(/class="numer">\s*(\d{2})\s*<\/div>\s*<div class="numersorteo">\s*(\d+)\s*</g)].map((x) => [x[1], x[2]]), jur === 'oro' ? 3 : 4);
    if (nums) out[jur] = nums;
  }
  return out;
}
const PAGINA_SF = { previa: 'LaPrevia', primera: 'ElPrimero', matutina: 'Matutina', vespertina: 'Vespertina', nocturna: 'Nocturna' };
// Primero se le pide directo a la Lotería de Santa Fe y, si no contesta, a través de mundoquiniela.com.
async function santaFe(fecha, turno) {
  const intentos = [
    ['directo', `https://apps.loteriasantafe.gov.ar/Extractos/paginas/mostrarQuiniela${PAGINA_SF[turno]}.xhtml?display=0`, 8000],
    ['mundoquiniela', `https://mundoquiniela.com/q6/santafe.php?turno=${turno}`, 20000],
  ];
  const fallas = [];
  for (const [nombre, url, espera] of intentos) {
    try {
      const r = await pedir(url, { espera });
      if (r.codigo !== 200) throw new Error(`respondió ${r.codigo}`);
      // El hosting tiene una protección contra robots que a veces contesta con otra página
      if (!r.texto.includes('form:sorteoSeleccionado_input')) throw new Error('no llegó el extracto');
      return parsearSantaFe(r.texto, fecha);
    } catch (e) { fallas.push(`${nombre}: ${e.message}`); }
  }
  throw new Error(fallas.join(' / '));
}

const FUENTES = { buenosaires: buenosAires, cordoba, santafe: santaFe };
module.exports = { FUENTES, parsearBuenosAires, parsearCordoba, parsearSantaFe };
