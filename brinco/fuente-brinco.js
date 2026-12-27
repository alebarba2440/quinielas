// Lector del Brinco (Lotería de Santa Fe). Sorteo los domingos 21:00.
// Fuente: https://www.quini-6-resultados.com.ar/brinco/brincoresultados.aspx (último sorteo + premios).
// No es la fuente oficial (vale el extracto oficial), pero publica todo junto y enseguida.
// Se lee como texto plano (sin depender de clases del HTML) para que un cambio de diseño no lo rompa.
//
// Está FUERA de scripts/ a propósito: un cambio en scripts/** reinicia el robot de las quinielas.
// Lo corre el workflow quini6.yml (después del Quini 6).
//
//   node brinco/fuente-brinco.js          → actualiza docs/data/brinco.json
//   node brinco/fuente-brinco.js --git    → además commitea y sube

const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');
const { textoPlano } = require('../scripts/fuente-quini6.js');
const https = require('node:https');

const URL_BRINCO = process.env.BRINCO_URL || 'https://www.quini-6-resultados.com.ar/brinco/brincoresultados.aspx';
// Pozo estimado del próximo Brinco: portada de la Lotería de Santa Fe ("PRÓXIMO POZO $900 MILLONES Sortea 06/12"
// en el bloque con fondo Fondo-Banner-Slider-Brinco). Si no le responde a GitHub, se pide por mundoquiniela.com/tv1/pozos.php.
const PORTADA = process.env.BRINCO_POZO_URL
  ? [process.env.BRINCO_POZO_URL]
  : ['https://www.loteriasantafe.gov.ar/', 'https://mundoquiniela.com/tv1/pozos.php'];
const ARCHIVO = path.join(__dirname, '..', 'docs', 'data', 'brinco.json');
const GUARDAR = 10;

function pedirHtml(url, saltos = 0) {
  return new Promise((ok, mal) => {
    const req = https.get(url, {
      agent: false,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
        Accept: 'text/html,*/*', 'Accept-Language': 'es-AR,es;q=0.9', 'Cache-Control': 'no-cache', Connection: 'close',
      },
      timeout: 25000,
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && saltos < 4) {
        res.resume();
        return ok(pedirHtml(new URL(res.headers.location, url).href, saltos + 1));
      }
      const partes = [];
      res.on('data', (c) => partes.push(c));
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) return mal(new Error(`${url} respondió ${res.statusCode}`));
        const buf = Buffer.concat(partes);
        let html = buf.toString('utf8');
        if (html.includes('�')) html = buf.toString('latin1');
        ok(html);
      });
    });
    req.on('timeout', () => req.destroy(new Error('tardó demasiado')));
    req.on('error', mal);
  });
}

// "801.596.709" → 801596709 ; "960.644,89" → 960644.89
function plata(s) { return Number(String(s).replace(/\./g, '').replace(',', '.')); }
function entero(s) { return Number(String(s).replace(/\./g, '')); }

// Seis números de 0 a 39 seguidos (separados por espacios o guiones); se devuelven ordenados
function seis(zona) {
  const m = zona.match(/\b(\d{1,2})[\s-]+(\d{1,2})[\s-]+(\d{1,2})[\s-]+(\d{1,2})[\s-]+(\d{1,2})[\s-]+(\d{1,2})\b/);
  if (!m) return null;
  const n = m.slice(1, 7).map(Number);
  if (!n.every((x) => x >= 0 && x <= 39)) return null;
  return n.sort((a, b) => a - b);
}

function parsearBrinco(html) {
  const t = textoPlano(html);
  const mS = t.match(/Sorteo\s+(?:N[°ºro.]*\s*)?(\d{3,5})\s+del\s+(?:d[ií]a\s+)?(?:\S+\s+)?(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/i);
  if (!mS) return null;
  const sorteo = Number(mS[1]);
  const fecha = `${mS[4]}-${mS[3].padStart(2, '0')}-${mS[2].padStart(2, '0')}`;
  const iTrad = t.search(/BRINCO\s+TRADICIONAL/);
  const iJun = t.search(/BRINCO\s+JUNIOR/);
  if (iTrad < 0 || iJun < iTrad) return null;
  let iFin = t.slice(iJun).search(/discrepancia|[uú]ltimos\s+\d*\s*sorteos|Nuevo\s+Brinco/i);
  iFin = iFin > 0 ? iJun + iFin : iJun + 1500;

  const zTrad = t.slice(iTrad, iJun).replace(/BRINCO\s+TRADICIONAL/, '');
  const zJun = t.slice(iJun, iFin).replace(/BRINCO\s+JUNIOR(\s+SIEMPRE\s+SALE)?/, '');

  const tradicional = { nombre: 'Tradicional', numeros: seis(zTrad), premios: [] };
  const re = /\d\s*(?:er|do|ro|to|°|º)?\s*Premio\s+(\d)\s+aciertos?\s+(Vacante|[\d.]+)\s+\$?\s*([\d.]+(?:,\d+)?)/gi;
  let f;
  while ((f = re.exec(zTrad))) {
    const vac = /vacante/i.test(f[2]);
    tradicional.premios.push({ aciertos: Number(f[1]), ganadores: vac ? 0 : entero(f[2]), premio: plata(f[3]) });
  }

  const junior = { nombre: 'Junior', numeros: seis(zJun), premios: [] };
  // "1er Premio 6 (con 5 aciertos) 5.602.003,54"  ó  "1er Premio 2 6.000.000" (6 aciertos)
  const zPrem = zJun.slice(Math.max(0, zJun.search(/Premio\s+por|Ganadores/i)));
  const mj = zPrem.match(/Premio\s+(Vacante|[\d.]+)\s*(?:\(\s*con\s+(\d)\s+aciertos?\s*\))?\s+\$?\s*([\d.]+(?:,\d+)?)/i);
  if (mj) {
    const vac = /vacante/i.test(mj[1]);
    junior.premios.push({ aciertos: mj[2] ? Number(mj[2]) : 6, ganadores: vac ? 0 : entero(mj[1]), premio: plata(mj[3]) });
  }

  if (!tradicional.numeros || !junior.numeros) return null;
  return { sorteo, fecha, modalidades: { tradicional, junior } };
}

// Devuelve { fecha: 'AAAA-MM-DD', pozo } del Brinco, o null
function parsearPozo(html, hoy = new Date()) {
  const re = /PR(?:Ó|O|&Oacute;)XIMO\s+POZO/gi;
  let m;
  while ((m = re.exec(html))) {
    const antes = html.slice(Math.max(0, m.index - 8000), m.index);
    const fondos = antes.match(/Fondo-Banner-Slider[^"' )]*/gi) || [];
    if (!fondos.length || !/brinco/i.test(fondos[fondos.length - 1])) continue;
    const t = textoPlano(html.slice(m.index, m.index + 1500));
    const x = t.match(/POZO\s*\$\s*([\d.,]+)\s*(MILLONES)?\s*Sortea\s*(\d{1,2})\/(\d{1,2})/i);
    if (!x) continue;
    let pozo = plata(x[1]);
    if (x[2]) pozo *= 1000000;
    const mes = Number(x[4]), dia = Number(x[3]);
    let anio = hoy.getUTCFullYear();
    if (mes < hoy.getUTCMonth() + 1 - 6) anio++; // diciembre → enero
    return { fecha: `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`, pozo, hora: '21:00' };
  }
  return null;
}

async function leerPozo() {
  for (const url of PORTADA) {
    try {
      const p = parsearPozo(await pedirHtml(url));
      if (p) { console.log(`Pozo del Brinco (${url}): ${JSON.stringify(p)}`); return p; }
      console.warn(`${url}: no encontré el pozo del Brinco`);
    } catch (e) { console.warn(`${url}: ${e.message}`); }
  }
  return null;
}

function leerArchivo() {
  try { return JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')); } catch { return { sorteos: [] }; }
}

async function actualizar() {
  const datos = leerArchivo();
  const antes = JSON.stringify([datos.sorteos || [], datos.proximo || null]);
  const pozo = await leerPozo();
  if (pozo) datos.proximo = pozo;
  const html = await pedirHtml(URL_BRINCO);
  const s = parsearBrinco(html);
  if (!s) {
    console.warn('No entendí la página del Brinco. Texto (para ajustar el lector):');
    console.warn(textoPlano(html).slice(0, 3000));
    throw new Error('No pude leer el Brinco (¿cambió el formato?)');
  }
  console.log(`Brinco ${s.sorteo} del ${s.fecha}: ${JSON.stringify(s.modalidades)}`);
  const porNro = new Map((datos.sorteos || []).map((x) => [x.sorteo, x]));
  // Si la página todavía no tiene los premios, no borrar los que ya había
  const viejo = porNro.get(s.sorteo);
  if (viejo) ['tradicional', 'junior'].forEach((id) => {
    if (!s.modalidades[id].premios.length && viejo.modalidades[id]) s.modalidades[id].premios = viejo.modalidades[id].premios;
  });
  porNro.set(s.sorteo, s);
  datos.sorteos = [...porNro.values()].sort((a, b) => b.sorteo - a.sorteo).slice(0, GUARDAR);
  if (JSON.stringify([datos.sorteos, datos.proximo || null]) === antes) return false;
  datos.actualizado = new Date().toISOString();
  fs.writeFileSync(ARCHIVO, JSON.stringify(datos, null, 1) + '\n');
  return true;
}

function publicar() {
  const env = { ...process.env, GIT_AUTHOR_NAME: 'quinielas-bot', GIT_AUTHOR_EMAIL: 'quinielas-bot@users.noreply.github.com', GIT_COMMITTER_NAME: 'quinielas-bot', GIT_COMMITTER_EMAIL: 'quinielas-bot@users.noreply.github.com' };
  const git = (c) => execSync(c, { stdio: 'inherit', env });
  git('git add docs/data/brinco.json');
  git('git commit -q -m "Brinco: resultados"');
  for (let i = 0; i < 5; i++) {
    try { git('git pull -q --rebase && git push -q'); break; } catch (e) { if (i === 4) throw e; }
  }
  console.log('Publicado');
}

if (require.main === module) {
  actualizar()
    .then((cambio) => {
      if (!cambio) return console.log('Sin cambios');
      if (process.argv.includes('--git')) publicar();
    })
    .catch((e) => { console.error(e.message); process.exit(1); });
}

module.exports = { parsearBrinco, parsearPozo };
