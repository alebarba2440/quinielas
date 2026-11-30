// Números PROVISORIOS de quinielasypoceados.com (San Diego).
// Su página de resultados trae los números del turno en curso dentro de un
//   var jsonTexto = '[{"loteria":"Ciudad","turno":"Matutina","fecha":"Lunes 30/11/26","uno":"2817",...,"veinte":"5192"}, ...]';
// Los cargan a mano mientras se sortea, así que aparecen de a poco y pueden tener errores:
// en nuestra página se muestran como "provisorio" hasta que llega el extracto oficial, que los reemplaza.

const https = require('node:https');

const URL_SD = process.env.SANDIEGO_URL || 'https://quinielasypoceados.com/Sitio/Resultados/';
const CAMPOS = ['uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce',
  'trece', 'catorce', 'quince', 'dieciseis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte'];
const LOTERIAS = { 'ciudad': 'ciudad', 'buenos aires': 'provincia', 'santa fe': 'santafe', 'oro (uruguay)': 'oro', 'entre rios': 'entrerios', 'cordoba': 'cordoba' };
const TURNOS = { previa: 'previa', primera: 'primera', matutina: 'matutina', vespertina: 'vespertina', nocturna: 'nocturna' };

function pedirHtml(url) {
  return new Promise((ok, mal) => {
    const req = https.get(url, {
      agent: false,
      headers: { Accept: 'text/html,*/*', 'Accept-Language': 'es-AR,es;q=0.9', 'Cache-Control': 'no-cache', Connection: 'close' },
      timeout: 15000,
    }, (res) => {
      const partes = [];
      res.on('data', (c) => partes.push(c));
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) return mal(new Error(`San Diego respondió ${res.statusCode}`));
        ok(Buffer.concat(partes).toString('utf8'));
      });
    });
    req.on('timeout', () => req.destroy(new Error('San Diego: tardó demasiado')));
    req.on('error', mal);
  });
}

const sinAcentos = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Devuelve { 'AAAA-MM-DD': { turno: { jur: [20 números o null] } } }
function interpretar(html) {
  const m = html.match(/var\s+jsonTexto\s*=\s*'(\[.*?\])'\s*;/s);
  if (!m) throw new Error('San Diego: no encontré jsonTexto');
  const lista = JSON.parse(m[1]);
  const r = {};
  for (const x of lista) {
    const jur = LOTERIAS[sinAcentos(x.loteria)];
    const turno = TURNOS[sinAcentos(x.turno)];
    const f = String(x.fecha || '').match(/(\d{2})\/(\d{2})\/(\d{2})/);
    if (!jur || !turno || !f) continue;
    const fecha = `20${f[3]}-${f[2]}-${f[1]}`;
    const cifras = jur === 'oro' ? 3 : 4;
    const nums = CAMPOS.map((c) => {
      const v = String(x[c] == null ? '' : x[c]).trim();
      return new RegExp(`^\\d{${cifras}}$`).test(v) ? v : null;
    });
    if (!nums.some(Boolean)) continue;
    ((r[fecha] ??= {})[turno] ??= {})[jur] = nums;
  }
  return r;
}

async function resultadosSanDiego() {
  return interpretar(await pedirHtml(`${URL_SD}?_=${Date.now()}`));
}

module.exports = { resultadosSanDiego, interpretar };
