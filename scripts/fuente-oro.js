// Lector de la Quiniela de Montevideo ("Oro") en la página oficial de Uruguay (DNLQ):
//   https://www.loteria.gub.uy/ver_resultados.php?vdia=28&vmes=11&vano=2026
// La página muestra cada sorteo con un encabezado en imagen
//   (cabezal_quinielas_vespertina.png / cabezal_quinielas_nocturna.png)
// y los 20 premios en filas con la imagen de la posición (numeros_tablas/l_01.gif ... l_20.gif)
// seguida del número como texto.
// En Argentina el sorteo Vespertino de Montevideo (15 h) va en la Matutina y el Nocturno (21 h) en la Nocturna.

const https = require('node:https');

const URL_BASE = process.env.ORO_URL || 'https://www.loteria.gub.uy/ver_resultados.php';
const TURNOS_ORO = { vespertina: 'matutina', nocturna: 'nocturna' };
const HORARIOS_ORO = { matutina: '15:00', nocturna: '21:00' };

function pedirHtml(url) {
  return new Promise((ok, mal) => {
    const req = https.get(url, {
      agent: false,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
        Accept: 'text/html,*/*', 'Accept-Language': 'es-UY,es;q=0.9', 'Cache-Control': 'no-cache', Connection: 'close',
      },
      timeout: 20000,
    }, (res) => {
      const partes = [];
      res.on('data', (c) => partes.push(c));
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) return mal(new Error(`DNLQ respondió ${res.statusCode}`));
        const buf = Buffer.concat(partes);
        let html = buf.toString('utf8');
        if (html.includes('�')) html = buf.toString('latin1');
        ok(html);
      });
    });
    req.on('timeout', () => req.destroy(new Error('DNLQ: tardó demasiado')));
    req.on('error', mal);
  });
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// Devuelve { matutina: [20 números o null], nocturna: [...] } para la fecha pedida (AAAA-MM-DD).
function parsearOro(html, fecha) {
  const [y, m, d] = fecha.split('-').map(Number);
  const fechaTexto = new RegExp(`\\b${d}\\s+de\\s+${MESES[m - 1]}\\s+de\\s+${y}\\b`, 'i');
  const marcas = [];
  const re = /cabezal_quinielas_(vespertin|nocturn)[a-z]*\.(?:png|gif|jpg)/gi;
  let x;
  while ((x = re.exec(html))) marcas.push({ turno: x[1].toLowerCase().startsWith('v') ? 'vespertina' : 'nocturna', i: x.index });
  const out = {};
  marcas.forEach((mk, k) => {
    const fin = k + 1 < marcas.length ? marcas[k + 1].i : html.length;
    const bloque = html.slice(mk.i, Math.min(fin, mk.i + 40000));
    const textoPlano = bloque.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
    if (!fechaTexto.test(textoPlano.slice(0, 400))) return; // el encabezado no es de esta fecha
    const nums = new Array(20).fill(null);
    const rp = /l_(\d{2})\.gif[\s\S]{0,400}?>\s*(\d{3,4})\s*</g;
    let p;
    while ((p = rp.exec(bloque))) {
      const pos = Number(p[1]);
      if (pos >= 1 && pos <= 20 && !nums[pos - 1]) nums[pos - 1] = p[2];
    }
    const turno = TURNOS_ORO[mk.turno];
    if (nums.some(Boolean) && !out[turno]) out[turno] = nums;
  });
  return out;
}

async function resultadosOro(fecha) {
  const [y, m, d] = fecha.split('-').map(Number);
  const html = await pedirHtml(`${URL_BASE}?vdia=${d}&vmes=${m}&vano=${y}`);
  return parsearOro(html, fecha);
}

module.exports = { resultadosOro, parsearOro, HORARIOS_ORO };
