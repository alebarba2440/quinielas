// Lector de "otros juegos" de la Lotería de Santa Fe: Lotería (billete, sorteo de los sábados 21:00)
// y Poceada Federal (lunes a sábado). Los extractos oficiales son PDF de dirección fija que se pisan
// con cada sorteo nuevo:
//   Lotería          https://www.loteriasantafe.gov.ar/Extractos_CAS/resources/Reports/CAS/Extractos_CAS/extracto_50.pdf
//   Poceada Federal  https://www.loteriasantafe.gov.ar/Extractos_CAS/resources/Reports/CAS/Extractos_CAS/extracto_30.pdf
// Guarda docs/data/loteria.json y docs/data/poceada.json (los usa la hoja impresa de /principal).
// Está FUERA de scripts/ a propósito: un cambio acá no reinicia el robot de las quinielas.
//
//   node otros/fuente-otros.js          → actualiza los dos archivos
//   node otros/fuente-otros.js --git    → además commitea y sube
// Necesita pdftotext (poppler-utils).

const https = require('node:https');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execSync, execFileSync } = require('node:child_process');

const BASE = process.env.OTROS_URL || 'https://www.loteriasantafe.gov.ar/Extractos_CAS/resources/Reports/CAS/Extractos_CAS';
const DATA = path.join(__dirname, '..', 'docs', 'data');
const GUARDAR = 10;
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function pedir(url, saltos = 0) {
  return new Promise((ok, mal) => {
    const req = https.get(url, {
      agent: false,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
        Accept: 'application/pdf,*/*', 'Accept-Language': 'es-AR,es;q=0.9', 'Cache-Control': 'no-cache', Connection: 'close',
      },
      timeout: 30000,
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && saltos < 4) {
        res.resume();
        return ok(pedir(new URL(res.headers.location, url).href, saltos + 1));
      }
      const partes = [];
      res.on('data', (c) => partes.push(c));
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) return mal(new Error(`${url} respondió ${res.statusCode}`));
        ok(Buffer.concat(partes));
      });
    });
    req.on('timeout', () => req.destroy(new Error('tardó demasiado')));
    req.on('error', mal);
  });
}

function pdfATexto(buf, layout) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'otros-'));
  const f = path.join(dir, 'e.pdf');
  fs.writeFileSync(f, buf);
  try { return execFileSync('pdftotext', (layout ? ['-layout'] : []).concat([f, '-']), { encoding: 'utf8' }).replace(/\r/g, ''); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

const plata = (s) => Number(String(s).replace(/[$\s]/g, '').replace(/\./g, '').replace(',', '.'));
// "12 de diciembre de 2026" → "2026-12-12"
function fechaTexto(s) {
  const m = String(s).match(/(\d{1,2})\s+de\s+([a-záéíóú]+)\s+de\s+(\d{4})/i);
  if (!m) return null;
  const mes = MESES.indexOf(m[2].toLowerCase()) + 1;
  return mes ? `${m[3]}-${String(mes).padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
}
function cabecera(plano) {
  const d = {};
  let m = plano.match(/SORTEO\s+N[º°o]?\s*(\d+)/i);
  if (!m) throw new Error('No encuentro el número de sorteo');
  d.sorteo = Number(m[1]);
  m = plano.match(/REALIZADO EL\s+(\d{1,2}\s+DE\s+[A-ZÁÉÍÓÚ]+\s+DE\s+\d{4})(?:\s+A LAS\s+(\d{1,2}:\d{2}))?(?:\s+EN\s+([A-ZÁÉÍÓÚÑ ]+?)(?=\s{2,}|\s+[A-ZÁÉÍÓÚ]{4,}\s+[A-ZÁÉÍÓÚ]|$))?/i);
  if (!m) throw new Error('No encuentro la fecha del sorteo');
  d.fecha = fechaTexto(m[1]);
  if (m[2]) d.hora = m[2];
  m = plano.match(/PR[ÓO]XIMO SORTEO:?\s*(\d{1,2}\s+de\s+[a-záéíóú]+\s+de\s+\d{4})(?:\s*-\s*(\d{1,2}:\d{2}))?/i);
  if (m) d.proximo = { fecha: fechaTexto(m[1]), hora: m[2] || null };
  m = plano.match(/caducidad de este concurso:?\s*(\d{1,2}\s+de\s+[a-záéíóú]+\s+de\s+\d{4})/i);
  if (m) d.caducidad = fechaTexto(m[1]);
  return d;
}

// ---------- Poceada Federal ----------
function parsearPoceada(texto) {
  const plano = texto.replace(/\s+/g, ' ');
  const d = cabecera(plano);
  const i = plano.search(/POCEADA FEDERAL/i), j = plano.search(/A los efectos/i);
  if (i < 0 || j < 0) throw new Error('No encuentro los números de la Poceada');
  const numeros = (plano.slice(i + 15, j).match(/\b\d{2}\b/g) || []).map(Number);
  if (numeros.length !== 20) throw new Error(`La Poceada tiene ${numeros.length} números (esperaba 20)`);
  d.numeros = numeros;
  d.premios = [];
  const re = /(\d)º\s*premio\s+(\d)\s+aciertos\s+(VACANTE|[\d.]+)\s+([\d.]+,\d{2})/gi;
  let m;
  while ((m = re.exec(plano))) d.premios.push({ aciertos: Number(m[2]), ganadores: /VACANTE/i.test(m[3]) ? 0 : Number(m[3].replace(/\./g, '')), premio: plata(m[4]) });
  m = plano.match(/Pr[óo]ximo pozo\s+estimado\s+\$?\s*([\d.]+(?:,\d+)?)/i);
  if (m && d.proximo) d.proximo.pozo = plata(m[1]);
  m = plano.match(/\$\s*([\d.]+,\d{2})\s+Valor de la apuesta/i);
  if (m) d.apuesta = plata(m[1]);
  return d;
}

// ---------- Lotería (billete) ----------
function parsearLoteria(texto, layout) {
  const plano = texto.replace(/\s+/g, ' ');
  const d = cabecera(plano);
  // Premios mayores: en el texto sin -layout salen 10 ubicaciones, 10 importes y 10 números, dos veces
  const ini = texto.search(/PREMIOS MAYORES/i), fin = texto.search(/PRIMER PREMIO/i);
  if (ini < 0 || fin < 0) throw new Error('No encuentro los premios mayores');
  const lineas = texto.slice(ini, fin).split('\n').map((l) => l.trim()).filter(Boolean);
  const importes = lineas.filter((l) => /^\d{1,3}(\.\d{3})+$/.test(l)).map(plata);
  const nros = lineas.filter((l) => /^\d{5}$/.test(l));
  if (importes.length !== 20 || nros.length !== 20) throw new Error(`Premios mayores raros: ${importes.length} importes y ${nros.length} números`);
  d.premios = nros.map((n, k) => ({ ubicacion: k + 1, numero: n, premio: importes[k] }));
  let m = plano.match(/PROGRESI[ÓO]N[\s\S]*?PREMIO DE\s*\$\s*([\d.]+,\d{2})\s+(\d)\b/i);
  if (m) d.progresion = { numero: Number(m[2]), premio: plata(m[1]) };
  // 600 premios de tres cifras: las 10 terminaciones (cada una en 60 billetes)
  m = plano.match(/(\d+)\s+PREMIOS POR EXTRACCIONES DE TRES CIFRAS DE\s*\$\s*([\d.]+,\d{2})/i);
  if (m) {
    const a = plano.indexOf(m[0]) + m[0].length, b = plano.search(/TERMINACIONES/i);
    const vistos = [];
    (plano.slice(a, b > a ? b : a + 3000).match(/\b\d{5}\b/g) || []).forEach((n) => { const t = n.slice(2); if (vistos.indexOf(t) < 0) vistos.push(t); });
    d.tresCifras = { premio: plata(m[2]), numeros: vistos.slice(0, 10) };
  }
  // Terminaciones del primer premio (con -layout quedan en dos renglones)
  m = layout.replace(/[ \t]+/g, ' ').match(/TERMINACIONES\s*\|\s*(\d+)\s+PREMIO DE\s*\|\s*(\d+)\s+PREMIO DE\s*\|\s*(\d+)\s+PREMIO DE\s*\n\s*\$([\d.]+,\d{2})\s+\$([\d.]+,\d{2})\s+\$([\d.]+,\d{2})/i);
  if (m) d.terminaciones = [[m[1], m[4]], [m[2], m[5]], [m[3], m[6]]].map((x) => ({ numero: x[0], premio: plata(x[1]) }));
  // Aproximaciones: importes y dos renglones de números (anterior y posterior); cada columna va con el premio más cercano
  const L = layout.split('\n'), k = L.findIndex((l) => /APROXIMACIONES/i.test(l));
  if (k >= 0) {
    let fila = k + 1;
    while (fila < L.length && !/\$\d/.test(L[fila])) fila++;
    const imp = (L[fila] || '').match(/\$[\d.]+(?:,\d{2})?/g) || [];
    const ant = (L[fila + 1] || '').match(/\b\d{5}\b/g) || [], post = (L[fila + 2] || '').match(/\b\d{5}\b/g) || [];
    if (imp.length && imp.length === ant.length && ant.length === post.length) {
      const grupos = [];
      imp.forEach((p, c) => {
        let u = 0, dist = 1e9;
        d.premios.slice(0, 3).forEach((x, q) => { const dd = Math.abs(Number(x.numero) - Number(ant[c])); if (dd < dist) { dist = dd; u = q; } });
        if (!grupos[u]) grupos[u] = { del: u + 1, numero: d.premios[u].numero, filas: [] };
        grupos[u].filas.push({ premio: plata(p), anterior: ant[c], posterior: post[c] });
      });
      d.aproximaciones = grupos.filter(Boolean);
    }
  }
  return d;
}

function guardar(nombre, d) {
  const archivo = path.join(DATA, nombre);
  let datos = { sorteos: [] };
  try { datos = JSON.parse(fs.readFileSync(archivo, 'utf8')); } catch (e) { /* primera vez */ }
  const viejo = (datos.sorteos || []).find((s) => s.sorteo === d.sorteo);
  const proximo = d.proximo ? Object.assign({ sorteo: d.sorteo + 1 }, d.proximo) : null; delete d.proximo;
  if (viejo && JSON.stringify(viejo) === JSON.stringify(d) && (!proximo || JSON.stringify(datos.proximo || null) === JSON.stringify(proximo))) return false;
  const porNro = new Map((datos.sorteos || []).map((s) => [s.sorteo, s]));
  porNro.set(d.sorteo, d);
  datos.sorteos = [...porNro.values()].sort((a, b) => b.sorteo - a.sorteo).slice(0, GUARDAR);
  if (proximo && d.sorteo === datos.sorteos[0].sorteo) datos.proximo = proximo;
  datos.actualizado = new Date().toISOString();
  fs.writeFileSync(archivo, JSON.stringify(datos, null, 1) + '\n');
  console.log(`${nombre}: sorteo ${d.sorteo} del ${d.fecha} guardado`);
  return true;
}

async function actualizar() {
  let cambio = false;
  const juegos = [
    { nombre: 'poceada.json', pdf: 'extracto_30.pdf', leer: (buf) => parsearPoceada(pdfATexto(buf, false)) },
    { nombre: 'loteria.json', pdf: 'extracto_50.pdf', leer: (buf) => parsearLoteria(pdfATexto(buf, false), pdfATexto(buf, true)) },
  ];
  let errores = 0;
  for (const j of juegos) {
    try {
      const d = j.leer(await pedir(`${BASE}/${j.pdf}?t=${Date.now()}`));
      if (guardar(j.nombre, d)) cambio = true; else console.log(`${j.nombre}: sin cambios (sorteo ${d.sorteo})`);
    } catch (e) {
      errores++;
      console.log(`${j.nombre}: ${e.message}`);
    }
  }
  if (errores === juegos.length) throw new Error('No pude leer ningún extracto');
  return cambio;
}

function publicar() {
  const env = { ...process.env, GIT_AUTHOR_NAME: 'quinielas-bot', GIT_AUTHOR_EMAIL: 'quinielas-bot@users.noreply.github.com', GIT_COMMITTER_NAME: 'quinielas-bot', GIT_COMMITTER_EMAIL: 'quinielas-bot@users.noreply.github.com' };
  const git = (c) => execSync(c, { stdio: 'inherit', env });
  git('git add docs/data/poceada.json docs/data/loteria.json');
  git('git commit -q -m "Lotería y Poceada: resultados"');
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

module.exports = { parsearPoceada, parsearLoteria };
