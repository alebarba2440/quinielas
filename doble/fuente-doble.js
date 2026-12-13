// Lector de la Doble Chance (Lotería de Santa Fe). Sorteo diario de lunes a sábado, después de la
// Nocturna (~22:10). No tiene números para jugar: entre los tickets de quiniela NO ganadores del día
// sale uno, que cobra el premio ($500.000). El extracto oficial es un PDF que se publica en
// https://pac.loteriasantafe.gov.ar/doble-chance-NNNN-DD-MM-AAAA/ (Plan de Asistencia Comercial).
// Está fuera de scripts/ a propósito: un cambio acá no reinicia el robot de las quinielas.
//
//   node doble/fuente-doble.js          → actualiza docs/data/doble.json
//   node doble/fuente-doble.js --git    → además commitea y sube
// Necesita pdftotext (poppler-utils).

const https = require('node:https');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execSync, execFileSync } = require('node:child_process');

const BASE = process.env.DOBLE_URL || 'https://pac.loteriasantafe.gov.ar';
const ARCHIVO = path.join(__dirname, '..', 'docs', 'data', 'doble.json');
const GUARDAR = 15;

function pedir(url, binario, saltos = 0) {
  return new Promise((ok, mal) => {
    const req = https.get(url, {
      agent: false,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
        Accept: binario ? 'application/pdf,*/*' : 'text/html,*/*', 'Accept-Language': 'es-AR,es;q=0.9', 'Cache-Control': 'no-cache', Connection: 'close',
      },
      timeout: 30000,
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && saltos < 4) {
        res.resume();
        return ok(pedir(new URL(res.headers.location, url).href, binario, saltos + 1));
      }
      const partes = [];
      res.on('data', (c) => partes.push(c));
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) return mal(new Error(`${url} respondió ${res.statusCode}`));
        const buf = Buffer.concat(partes);
        ok(binario ? buf : buf.toString('utf8'));
      });
    });
    req.on('timeout', () => req.destroy(new Error('tardó demasiado')));
    req.on('error', mal);
  });
}

// Links a las notas "Doble Chance NNNN DD-MM-AAAA" (los nombres varían: 0733-26-01-2026, 0831_26-05-2026...)
function buscarNotas(html) {
  const re = /https?:\/\/pac\.loteriasantafe\.gov\.ar\/doble-chance-(\d{3,5})[-_](\d{2})-(\d{2})-(\d{4})\/?/gi;
  const vistas = new Map();
  let m;
  while ((m = re.exec(html))) {
    const concurso = Number(m[1]);
    if (!vistas.has(concurso)) vistas.set(concurso, { concurso, fecha: `${m[4]}-${m[3]}-${m[2]}`, url: m[0] });
  }
  return [...vistas.values()].sort((a, b) => b.concurso - a.concurso);
}

function buscarPdf(html) {
  const m = html.match(/https?:\/\/[^"'\s<>]+EXTRACTO_[^"'\s<>]+\.pdf/i);
  return m ? m[0] : null;
}

const fechaIso = (s) => { const m = String(s).match(/(\d{2})[./](\d{2})[./](\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const plata = (s) => Number(String(s).replace(/\./g, '').replace(',', '.'));
const titulo = (s) => s.toLowerCase().replace(/(^|[\s,.(/-])([a-záéíóúñ])/g, (_, a, b) => a + b.toUpperCase());

// Texto del PDF (pdftotext) → datos del ganador. Tolerante: se busca por las etiquetas del extracto.
function parsearExtracto(texto) {
  const t = texto.replace(/\r/g, '');
  const plano = t.replace(/\s+/g, ' ');
  const d = {};
  let m = plano.match(/Concurso\s+N(?:ro|°|º)?\.?\s*(\d+)\D{0,20}?(\d{2}\/\d{2}\/\d{4})/i);
  if (!m) throw new Error('No encuentro el número de concurso en el extracto');
  d.concurso = Number(m[1]);
  d.fecha = fechaIso(m[2]);
  m = plano.match(/Ticket con premio\D{0,40}?\$\s*([\d.]+(?:,\d+)?)/i) || plano.match(/\$\s*(\d{1,3}(?:\.\d{3}){1,3}(?:,\d+)?)/);
  if (m) d.premio = plata(m[1]);
  m = plano.match(/secuencia\s*:?\s*(\d{5,})/i) || plano.match(/Sec\.?\s*:\s*(\d{5,})/i);
  if (!m) throw new Error('No encuentro la secuencia del ticket ganador');
  d.ticket = m[1];
  m = plano.match(/del sorteo\s*(\d+)\s*de\s+Quiniela\s+(.+?)\s+del\s+(\d{2}\/\d{2}\/\d{4})/i);
  if (m) { d.sorteoQuiniela = Number(m[1]); d.turno = titulo(m[2].trim()); }
  m = plano.match(/prescripci[oó]n\s*:?\s*(\d{2}\/\d{2}\/\d{4})/i) || plano.match(/Prescribe\s*:?\s*(\d{2}[./]\d{2}[./]\d{4})/i);
  if (m) d.prescribe = fechaIso(m[1]);
  // Agencia: "Ag. 09271-018" y en las líneas siguientes la dirección y "Localidad, Provincia"
  const lineas = t.split('\n').map((l) => l.trim()).filter(Boolean);
  const i = lineas.findIndex((l) => /^Ag\.?\s*\d/.test(l));
  if (i >= 0) {
    d.agencia = (lineas[i].match(/Ag\.?\s*([\d-]+)/) || [])[1];
    const resto = lineas[i].replace(/^Ag\.?\s*[\d-]+\s*/, '');
    const sig = (resto ? [resto] : []).concat(lineas.slice(i + 1, i + 4)).filter((l) => !/^(Nro|Ub|Ext|Valor|Lot|Sec|Venta|Sorteo|Prescribe)\b/i.test(l));
    const loc = sig.find((l) => /^[A-Za-zÁÉÍÓÚáéíóúÑñ .'-]+,\s*[A-Za-zÁÉÍÓÚáéíóúÑñ .'-]+$/.test(l));
    if (loc) d.localidad = titulo(loc.replace(/\s+/g, ' '));
    const dir = sig.find((l) => l !== loc);
    if (dir && !/^\d+(\s|$)/.test(dir)) d.direccion = dir.replace(/\s+/g, ' ');
  } else {
    m = plano.match(/Ag\.?\s*(\d{3,5}-\d{1,4})/);
    if (m) d.agencia = m[1];
  }
  return d;
}

function pdfATexto(buf) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'doble-'));
  const f = path.join(dir, 'e.pdf');
  fs.writeFileSync(f, buf);
  try { return execFileSync('pdftotext', [f, '-'], { encoding: 'utf8' }); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

async function actualizar() {
  let datos = { sorteos: [] };
  try { datos = JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')); } catch (e) { /* primera vez */ }
  const tengo = new Set((datos.sorteos || []).map((s) => s.concurso));
  const notas = buscarNotas(await pedir(`${BASE}/?s=doble+chance`));
  if (!notas.length) throw new Error('No encontré notas de la Doble Chance');
  const nuevos = [];
  for (const n of notas.slice(0, 5)) {
    if (tengo.has(n.concurso)) continue;
    try {
      const pdf = buscarPdf(await pedir(n.url));
      if (!pdf) { console.log(`Concurso ${n.concurso}: la nota todavía no tiene el PDF`); continue; }
      const d = parsearExtracto(pdfATexto(await pedir(pdf, true)));
      if (d.concurso !== n.concurso) console.log(`Ojo: la nota dice ${n.concurso} y el PDF ${d.concurso}`);
      d.extracto = pdf;
      nuevos.push(d);
      console.log(`Concurso ${d.concurso} (${d.fecha}): ticket ${d.ticket}, agencia ${d.agencia || '?'} ${d.localidad || ''}`);
    } catch (e) {
      console.log(`Concurso ${n.concurso}: ${e.message}`);
    }
  }
  if (!nuevos.length) return false;
  const porNro = new Map((datos.sorteos || []).map((s) => [s.concurso, s]));
  for (const d of nuevos) porNro.set(d.concurso, d);
  datos.sorteos = [...porNro.values()].sort((a, b) => b.concurso - a.concurso).slice(0, GUARDAR);
  datos.actualizado = new Date().toISOString();
  fs.writeFileSync(ARCHIVO, JSON.stringify(datos, null, 1) + '\n');
  return true;
}

function publicar() {
  const env = { ...process.env, GIT_AUTHOR_NAME: 'quinielas-bot', GIT_AUTHOR_EMAIL: 'quinielas-bot@users.noreply.github.com', GIT_COMMITTER_NAME: 'quinielas-bot', GIT_COMMITTER_EMAIL: 'quinielas-bot@users.noreply.github.com' };
  const git = (c) => execSync(c, { stdio: 'inherit', env });
  git('git add docs/data/doble.json');
  git('git commit -q -m "Doble Chance: resultados"');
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

module.exports = { parsearExtracto, buscarNotas, buscarPdf };
