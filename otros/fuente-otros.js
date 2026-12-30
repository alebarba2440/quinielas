// Lector de "otros juegos" de la Lotería de Santa Fe: Lotería (billete, sorteo de los sábados 21:00)
// y Poceada Federal (lunes a sábado). Los extractos oficiales son PDF de dirección fija que se pisan
// con cada sorteo nuevo:
//   Lotería          https://www.loteriasantafe.gov.ar/Extractos_CAS/resources/Reports/CAS/Extractos_CAS/extracto_50.pdf
//   Poceada Federal  https://www.loteriasantafe.gov.ar/Extractos_CAS/resources/Reports/CAS/Extractos_CAS/extracto_30.pdf
// Guarda docs/data/loteria.json y docs/data/poceada.json (los usan la hoja impresa de /principal y /tv2).
// Desde el 30/12 (pedido: /tv2 con los otros poceados) también, siempre de la página oficial de cada uno:
//   Telekino y Rekino   https://www.telekino.com.ar/resultados (domingos)                           → telekino.json
//   Loto 5 Plus         https://loto5.loteriadelaciudad.gob.ar/includes/resultados-data.php (sábados 22:30) → loto5.json
//   Billete de Córdoba  https://www.loteriadecordoba.com.ar/api/sorteos/loteria?fechaTipoJuego=AAAA-MM-DD (miércoles) → loteria-cordoba.json
// Está FUERA de scripts/ a propósito: un cambio acá no reinicia el robot de las quinielas.
//
//   node otros/fuente-otros.js          → actualiza todos los archivos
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
const ARCHIVOS = ['poceada.json', 'loteria.json', 'telekino.json', 'loto5.json', 'loteria-cordoba.json'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function pedir(url, saltos = 0) {
  return new Promise((ok, mal) => {
    const req = https.get(url, {
      agent: false,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
        Accept: 'application/pdf,text/html,application/json,*/*', 'Accept-Language': 'es-AR,es;q=0.9', 'Cache-Control': 'no-cache', Connection: 'close',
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
        if (res.statusCode < 200 || res.statusCode >= 300) return mal(Object.assign(new Error(`${url} respondió ${res.statusCode}`), { codigo: res.statusCode }));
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

// ---------- Telekino y Rekino (telekino.com.ar) ----------
const fechaBarras = (s) => { const m = String(s).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null; };
function parsearTelekino(html) {
  const nums = (clase) => [...html.matchAll(new RegExp(`<strong[^>]*class="[^"]*${clase}[^"]*"[^>]*>\\s*(\\d{1,2})\\s*</strong>`, 'g'))].map((m) => Number(m[1]));
  const cartones = { telekino: nums('tamNumTelekino'), rekino: nums('fontSizeRekino') };
  for (const k of ['telekino', 'rekino']) {
    const n = cartones[k];
    if (n.length !== 15 || new Set(n).size !== 15 || n.some((x) => x < 1 || x > 25)) throw new Error(`El ${k} tiene números raros (${n.join(' ')})`);
  }
  const plano = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
  // el número y la fecha del sorteo que se muestra son los dos primeros <strong class="fontSize2">
  const cab = [...html.matchAll(/<strong[^>]*class="fontSize2"[^>]*>\s*([^<]+?)\s*<\/strong>/g)].map((m) => m[1]);
  const d = { sorteo: Number(cab[0]), fecha: fechaBarras(cab[1]) };
  if (!(d.sorteo > 2000) || !d.fecha) throw new Error('No encuentro el sorteo o la fecha del Telekino');
  const corte = plano.search(/PREMIO REKINO/i);
  const filas = (texto) => [...texto.matchAll(/(\d{2}) ACIERTOS\s+(VACANTE|[\d.]+)\s+\$\s*([\d.]+(?:,\d{1,2})?)/gi)]
    .map((m) => ({ aciertos: Number(m[1]), ganadores: /VACANTE/i.test(m[2]) ? 0 : Number(m[2].replace(/\./g, '')), premio: plata(m[3]) }));
  const todas = filas(plano.slice(0, corte < 0 ? undefined : corte));
  // primero la tabla del Telekino (15, 14, 13 y 12 aciertos) y después la del Rekino, que vuelve a empezar
  let fin = todas.findIndex((x, i) => i > 0 && x.aciertos >= todas[i - 1].aciertos);
  if (fin < 0) fin = todas.length;
  d.telekino = { numeros: cartones.telekino, premios: todas.slice(0, fin) };
  d.rekino = { numeros: cartones.rekino, premios: todas.slice(fin) };
  let m = plano.match(/UN PREMIO DE \$\s*([\d.]+)[\s\S]*?VENDIDO EN([\s\S]*?)CADUCIDAD/i);
  if (m) d.cartones = { premio: plata(m[1]), numeros: (m[2].match(/\b\d{1,3}(?:\.\d{3})+\b|\b\d{4,}\b/g) || []).map((x) => Number(x.replace(/\./g, ''))) };
  m = plano.match(/CADUCIDAD\s*(\d{1,2})\s*\/?\s*(\d{1,2})\s*\/?\s*(\d{4})/i);
  if (m) d.caducidad = fechaBarras(`${m[1]}/${m[2]}/${m[3]}`);
  m = plano.match(/PR[ÓO]XIMO SORTEO\s*N[ÚU]MERO\s*(\d+)\s*FECHA\s*(\d{1,2})\s*\/?\s*(\d{1,2})\s*\/?\s*(\d{4})/i);
  if (m) d.proximo = { sorteo: Number(m[1]), fecha: fechaBarras(`${m[2]}/${m[3]}/${m[4]}`), hora: null };
  return d;
}

// ---------- Loto 5 Plus (Lotería de la Ciudad): 5 números del 00 al 36 ----------
const sumarDias = (f, n) => new Date(Date.parse(f + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
function parsearLoto5(js) {
  const m = js.match(/window\.PREMIOS_DATA\s*=\s*(\[[\s\S]*?\]);\s*window\./);
  if (!m) throw new Error('El Loto 5 no trae los datos esperados');
  const lista = JSON.parse(m[1]).map((s) => {
    const numeros = ((s.numeros_juegos || {}).Tradicional || []).map(Number);
    if (numeros.length !== 5 || numeros.some((n) => !(n >= 0 && n <= 36))) return null;
    const niveles = (((s.juegos || [])[0] || {}).niveles) || [];
    return {
      sorteo: Number(s.sorteo), fecha: fechaBarras(s.fecha), numeros,
      premios: niveles.map((n) => ({ aciertos: parseInt(n.label, 10), ganadores: Number(n.ganadores) || 0, premio: Math.round((n.ganadores ? n.premio_unid : n.pozo) * 100) / 100 })).filter((p) => p.aciertos),
    };
  }).filter((s) => s && s.sorteo && s.fecha).sort((a, b) => a.sorteo - b.sorteo);
  if (!lista.length) throw new Error('El Loto 5 no trae ningún sorteo');
  const u = lista[lista.length - 1], pozo = js.match(/POZO_ULTIMO_SORTEO\s*=\s*(\d+)/);
  u.proximo = { sorteo: u.sorteo + 1, fecha: sumarDias(u.fecha, 7), hora: '22:30' };   // todos los sábados
  if (pozo && Number(pozo[1])) u.proximo.pozo = Number(pozo[1]);
  return lista;
}

// ---------- Billete de la Lotería de Córdoba (miércoles) ----------
// Gordo de Navidad 2026 (emisión 5315): el premio mayor es de U$S 500.000 y empieza más temprano (programación oficial).
const CBA_DOLARES = { 5315: 500000 };
function parsearCordoba(json) {
  const s = JSON.parse(json).data;
  const premios = ((s && s.premios) || []).map((p) => ({ ubicacion: Number(p.premio), numero: String(p.numero).padStart(5, '0'), premio: Number(p.monto) || 0 })).sort((a, b) => a.ubicacion - b.ubicacion);
  if (premios.length !== 20 || premios.some((p, i) => p.ubicacion !== i + 1 || !/^\d{5}$/.test(p.numero))) throw new Error('El billete de Córdoba todavía no tiene los 20 premios');
  const d = { sorteo: Number(s.sorteo), fecha: s.fecha_sorteo, hora: s.hora_sorteo || null, tipo: s.tipo || null, premios };
  const usd = CBA_DOLARES[d.sorteo];
  if (usd && (!premios[0].premio || premios[0].premio === usd)) { premios[0].premio = usd; premios[0].dolares = true; }
  if (s.fecha_prescripcion) d.caducidad = fechaBarras(s.fecha_prescripcion);
  if (s.progresion != null) d.progresion = { numero: Number(s.progresion) };
  if (s.terminaciones) d.terminaciones = s.terminaciones.map((t) => ({ numero: String(t.numero), premio: Number(t.monto) || 0 }));
  if (s.proximo_sorteo && s.proximo_sorteo.sorteo) d.proximo = { sorteo: Number(s.proximo_sorteo.sorteo), fecha: fechaBarras(s.proximo_sorteo.fecha_sorteo), hora: CBA_DOLARES[s.proximo_sorteo.sorteo] ? null : '21:00' };
  return d;
}
// La página contesta por fecha (404 si ese día no hubo sorteo): se busca de hoy para atrás hasta el último que ya está guardado
async function leerCordoba() {
  const hoy = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
  let ultimo = '';
  try { ultimo = JSON.parse(fs.readFileSync(path.join(DATA, 'loteria-cordoba.json'), 'utf8')).sorteos[0].fecha; } catch (e) { /* primera vez */ }
  for (let i = 0; i < 15; i++) {
    const f = sumarDias(hoy, -i);
    try { return parsearCordoba((await pedir(`https://www.loteriadecordoba.com.ar/api/sorteos/loteria?fechaTipoJuego=${f}`)).toString('utf8')); } catch (e) { if (e.codigo !== 404) throw e; }
    if (f <= ultimo) break;
  }
  throw new Error('No encontré ningún sorteo del billete de Córdoba');
}

function guardar(nombre, d) {
  const archivo = path.join(DATA, nombre);
  let datos = { sorteos: [] };
  try { datos = JSON.parse(fs.readFileSync(archivo, 'utf8')); } catch (e) { /* primera vez */ }
  const viejo = (datos.sorteos || []).find((s) => s.sorteo === d.sorteo);
  const proximo = d.proximo ? Object.assign({ sorteo: d.sorteo + 1 }, d.proximo) : null;
  d = Object.assign({}, d); delete d.proximo;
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
    { nombre: 'telekino.json', traer: async () => parsearTelekino((await pedir('https://www.telekino.com.ar/resultados')).toString('utf8')) },
    { nombre: 'loto5.json', traer: async () => parsearLoto5((await pedir(`https://loto5.loteriadelaciudad.gob.ar/includes/resultados-data.php?_=${Date.now()}`)).toString('utf8')) },
    { nombre: 'loteria-cordoba.json', traer: leerCordoba },
  ];
  let errores = 0;
  for (const j of juegos) {
    try {
      const r = j.traer ? await j.traer() : j.leer(await pedir(`${BASE}/${j.pdf}?t=${Date.now()}`));
      for (const d of Array.isArray(r) ? r : [r]) {
        if (guardar(j.nombre, d)) cambio = true; else console.log(`${j.nombre}: sin cambios (sorteo ${d.sorteo})`);
      }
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
  git('git add ' + ARCHIVOS.filter((a) => fs.existsSync(path.join(DATA, a))).map((a) => 'docs/data/' + a).join(' '));
  git('git commit -q -m "Otros juegos: resultados"');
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

module.exports = { parsearPoceada, parsearLoteria, parsearTelekino, parsearLoto5, parsearCordoba };
