// Extractos del IAFAS (Entre Ríos): https://servicios.iafas.gov.ar/iafasextractos/
// Esa página pública muestra los extractos del día de todas las loterías (Entre Ríos,
// Ciudad, Provincia, Santa Fe, Córdoba y Oro) y suele tenerlos mucho antes que la
// fuente de la Lotería de la Ciudad. El robot abre la página con un navegador sin
// ventana (como una persona) y toma los números que la propia página descarga.

const URL_PAGINA = 'https://servicios.iafas.gov.ar/iafasextractos/';

// NroLoteria del IAFAS → id de la jurisdicción en la web
const LOTERIAS = { 1: 'entrerios', 2: 'ciudad', 3: 'provincia', 4: 'oro', 5: 'santafe', 6: 'cordoba' };
const CIFRAS = { oro: 3 };

function turnoDe(modalidad) {
  const m = String(modalidad || '').toLowerCase();
  if (m.includes('poceada') || m.includes('turista')) return null;
  if (m.includes('previa')) return 'previa';
  if (m.includes('primer')) return 'primera';
  if (m.includes('matutin')) return 'matutina';
  if (m.includes('vespertin')) return 'vespertina';
  if (m.includes('nocturn')) return 'nocturna';
  return null;
}

// filas: lo que devuelve la página (una fila por número). Devuelve
// { 'AAAA-MM-DD': { jurisdiccion: { turno: [20 números o null] } } }
function parsearIafas(filas) {
  const out = {};
  for (const x of Array.isArray(filas) ? filas : []) {
    const jur = LOTERIAS[x.NroLoteria];
    const turno = turnoDe(x.Modalidad);
    const pos = Number(x.Ubicacion);
    const p = String(x.FechaSorteoSTR || '').split('/');
    if (!jur || !turno || !(pos >= 1 && pos <= 20) || p.length !== 3 || x.Valor == null || x.Valor === '') continue;
    const fecha = `${p[2]}-${p[1].padStart(2, '0')}-${p[0].padStart(2, '0')}`;
    const v = String(x.Valor).trim();
    if (!/^\d+$/.test(v)) continue;
    const nums = (((out[fecha] ??= {})[jur] ??= {})[turno] ??= Array(20).fill(null));
    // Cuántas cifras se juegan (Oro: 3). El IAFAS a veces manda más y muestra solo las últimas.
    const cifras = Number(x.Cifras) || CIFRAS[jur] || 4;
    nums[pos - 1] = v.padStart(cifras, '0').slice(-cifras);
  }
  return out;
}

let navegador = null;
async function abrirNavegador() {
  if (navegador) return navegador;
  const { chromium } = require('playwright');
  navegador = await chromium.launch();
  return navegador;
}
async function cerrarNavegador() { if (navegador) { try { await navegador.close(); } catch {} navegador = null; } }

async function resultadosIafas() {
  const b = await abrirNavegador();
  const page = await b.newPage();
  try {
    const datos = page.waitForResponse((r) => /\/ultimoExtracto$/i.test(r.url()) && r.status() === 200, { timeout: 45000 });
    // Si la página no carga, esta espera falla sola más tarde: sin este catch tiraba abajo todo el robot (11/12)
    datos.catch(() => {});
    await page.goto(URL_PAGINA, { waitUntil: 'domcontentloaded', timeout: 45000 });
    const r = await datos;
    return parsearIafas(await r.json());
  } finally {
    await page.close().catch(() => {});
  }
}

module.exports = { resultadosIafas, parsearIafas, cerrarNavegador, LOTERIAS };
