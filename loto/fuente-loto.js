// Lector del Loto Plus (Lotería de Neuquén). Sorteos miércoles y sábados 22:00.
// Fuente: https://www.quini-6-resultados.com.ar/loto/ (último sorteo + premios), la misma familia de páginas
// que el Quini 6 y el Brinco. No es la fuente oficial (vale el extracto oficial).
// Se lee como texto plano (sin depender de clases del HTML) para que un cambio de diseño no lo rompa.
//
// La página suele poner primero los 5 y 4 aciertos como "Vacante $0" (pasó el 19/12 y el 26/12): esas filas no se
// guardan (no se muestran como dato final) y completo() da false, así los robots vuelven a mirar hasta que estén.
// Como a veces siguen en $0 al día siguiente, lo que falte se completa con TuJugada (mismo sorteo y mismos números).
//
// Está FUERA de scripts/ a propósito: un cambio en scripts/** reinicia el robot de las quinielas.
// Lo corre el workflow quini6.yml (robot de poceados), miércoles y sábados de noche.
//
//   node loto/fuente-loto.js          → actualiza docs/data/loto.json
//   node loto/fuente-loto.js --git    → además commitea y sube
//   node loto/fuente-loto.js --git --si-falta → solo si al último sorteo (de un día anterior) le faltan premios
//
// Guarda por sorteo: { sorteo, fecha, plus, modalidades: { tradicional, match, desquite, salesale } }
// y "proximo" { sorteo, fecha, hora, pozo? }. El pozo lo trae loto/pozo-loto.js (Lotería de Neuquén);
// si no lo encuentra, se respeta el que ya estaba cargado.

const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');
const { execSync } = require('node:child_process');
const { leerPozo, aplicarPozo, URL_RESPALDO, textoConEnlaces } = require('./pozo-loto.js');

const URL_LOTO = process.env.LOTO_URL || 'https://www.quini-6-resultados.com.ar/loto/';
const ARCHIVO = path.join(__dirname, '..', 'docs', 'data', 'loto.json');
const GUARDAR = 10;
const MODS = [
  { id: 'tradicional', nombre: 'Tradicional', re: /\bTRADICIONAL\b/ },
  { id: 'match', nombre: 'Match', re: /\bMATCH\b/ },
  { id: 'desquite', nombre: 'Desquite', re: /\bDESQUITE\b/ },
  { id: 'salesale', nombre: 'Sale o Sale', re: /\bSALE\s+[oO]\s+SALE\b/ },
];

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

function textoPlano(html) {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&deg;|&ordm;/gi, '°').replace(/&amp;/gi, '&').replace(/&oacute;/gi, 'ó').replace(/&iacute;/gi, 'í')
    .replace(/&aacute;/gi, 'á').replace(/&eacute;/gi, 'é').replace(/&uacute;/gi, 'ú').replace(/&Uacute;/g, 'Ú').replace(/&ntilde;/gi, 'ñ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ');
}

// Plata con formato argentino ("4.965.071.883,72") o inglés ("4,965,071,883.72")
function plata(s) {
  s = String(s).trim();
  const m = s.match(/^(.*)[.,](\d{1,2})$/);
  if (m && m[2].length <= 2) {
    // El último separador va seguido de 1-2 cifras → son decimales
    return Number(m[1].replace(/[.,]/g, '') + '.' + m[2]);
  }
  return Number(s.replace(/[.,]/g, ''));
}
function entero(s) { return Number(String(s).replace(/[.,]/g, '')); }

// Seis números de 0 a 45 seguidos (separados por espacios, guiones o comas)
function seis(zona) {
  const m = zona.match(/\b(\d{1,2})[\s,-]+(\d{1,2})[\s,-]+(\d{1,2})[\s,-]+(\d{1,2})[\s,-]+(\d{1,2})[\s,-]+(\d{1,2})\b/);
  if (!m) return null;
  const n = m.slice(1, 7).map(Number);
  if (!n.every((x) => x >= 0 && x <= 45)) return null;
  return n.sort((a, b) => a - b);
}

function parsearLoto(html) {
  const t = textoPlano(html);
  const mS = t.match(/Sorteo\s*(?:N[°ºro.]*\s*)?:?\s*(\d{4})\D{0,60}?(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/i);
  if (!mS) return null;
  const sorteo = Number(mS[1]);
  const fecha = `${mS[4]}-${mS[3].padStart(2, '0')}-${mS[2].padStart(2, '0')}`;
  const desde = mS.index;
  const mP = t.slice(desde).match(/(?:N[ÚU]MERO|Nro\.?|N[°º])\s*PLUS\s*:?\s*(\d{1,2})\b/i);
  const plus = mP ? Number(mP[1]) % 10 : null;

  // Dónde empieza cada modalidad (primera aparición después del encabezado del sorteo)
  const pos = MODS.map((m) => { const i = t.slice(desde).search(m.re); return i < 0 ? -1 : desde + i; });
  if (pos.some((i) => i < 0)) return null;
  let fin = t.slice(pos[3]).search(/discrepancia|extracto\s+oficial|Sorteos?\s+anteriores|LOTO\s+\d{4}\s*\|/i);
  fin = fin > 0 ? pos[3] + fin : pos[3] + 1500;
  const orden = pos.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p);

  const modalidades = {};
  orden.forEach(({ p, i }, k) => {
    const hasta = k + 1 < orden.length ? orden[k + 1].p : fin;
    const zona = t.slice(p, hasta).replace(MODS[i].re, ' ');
    const numeros = seis(zona);
    const premios = [];
    const tras = numeros ? zona.slice(zona.search(/aciertos|ganadores|premio/i) >= 0 ? zona.search(/aciertos|ganadores|premio/i) : 0) : zona;
    const re = /\b([3-6])\s*(?:aciertos?)?\s*\|?\s*(Vacante|\d[\d.,]*)\s*\|?\s*\$\s*(\d[\d.,]*\d)/gi;
    let f;
    while ((f = re.exec(tras))) {
      const vac = /vacante/i.test(f[2]);
      const fila = { aciertos: Number(f[1]), ganadores: vac ? 0 : entero(f[2]), premio: plata(f[3]) };
      if (!fila.ganadores && !fila.premio) continue;   // todavía sin cargar en la página
      if (!premios.some((x) => x.aciertos === fila.aciertos)) premios.push(fila);
    }
    modalidades[MODS[i].id] = { nombre: MODS[i].nombre, numeros, premios };
  });
  if (MODS.some((m) => !modalidades[m.id].numeros)) return null;
  // Mismo orden siempre (Tradicional, Match, Desquite, Sale o Sale)
  const mods = {};
  MODS.forEach((m) => { mods[m.id] = modalidades[m.id]; });
  const s = { sorteo, fecha };
  if (plus != null) s.plus = plus;
  s.modalidades = mods;
  return s;
}

// Próximo sorteo: el que sigue, el próximo miércoles o sábado a las 22:00
function proximoSorteo(ultimo) {
  const p = ultimo.fecha.split('-').map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  do { d.setUTCDate(d.getUTCDate() + 1); } while (d.getUTCDay() !== 3 && d.getUTCDay() !== 6);
  return { sorteo: ultimo.sorteo + 1, fecha: d.toISOString().slice(0, 10), hora: '22:00' };
}

// Agrega a s las filas de premios que ya estaban guardadas y que la página ahora no trae
function unirPremios(s, viejo) {
  MODS.forEach(({ id }) => {
    const ahora = s.modalidades[id].premios;
    const antes = (viejo.modalidades && viejo.modalidades[id] && viejo.modalidades[id].premios) || [];
    s.modalidades[id].premios = ahora.concat(antes.filter((x) => (x.ganadores || x.premio) && !ahora.some((y) => y.aciertos === x.aciertos)))
      .sort((a, b) => b.aciertos - a.aciertos);
  });
}

// Premios de TuJugada ("LOTO PLUS Nro: 3947 ... TRADICIONAL 14 19 25 33 37 40 PREMIOS SORTEO TRADICIONAL Cant Gan.
// Premio $ 6 Vac. $ 5.227.338.830 5 1 $ 19.734.521 ...") → { sorteo, modalidades: { id: { numeros, premios } } } o null
function parsearRespaldo(html) {
  const t = textoConEnlaces(html).replace(/\[\[[^\]]*\]\]/g, ' ').replace(/\s+/g, ' ');
  const n = t.match(/LOTO\s+PLUS\s+Nro\.?\s*:?\s*(\d{4})\b/i);
  if (!n) return null;
  const modalidades = {};
  MODS.forEach(({ id, nombre }) => {
    const m = t.match(new RegExp(nombre + '((?: \\d{1,2}){6}) PREMIOS (?:SORTEO )?' + nombre + ' (.*?)(?=PREMIOS |PR[OÓ]XIMO POZO|$)', 'i'));
    if (!m) return;
    const premios = [...m[2].matchAll(/\b([3-6]) (Vac\w*\.?|\d[\d.]*) \$ ?(\d[\d.,]*)/gi)]
      .map((f) => ({ aciertos: Number(f[1]), ganadores: /^vac/i.test(f[2]) ? 0 : entero(f[2]), premio: plata(f[3]) }));
    modalidades[id] = { numeros: seis(m[1]), premios };
  });
  return { sorteo: Number(n[1]), modalidades };
}

// Completa en s los premios que falten con el respaldo, solo si es el mismo sorteo y los mismos seis números
function completarConRespaldo(s, r) {
  if (!r || r.sorteo !== s.sorteo) return;
  const iguales = {};
  MODS.forEach(({ id }) => {
    const m = r.modalidades[id];
    if (m && m.numeros && m.numeros.join() === s.modalidades[id].numeros.join()) iguales[id] = m;
  });
  unirPremios(s, { modalidades: iguales });
}

// ¿Están todos los premios? Tradicional y Match pagan 6, 5 y 4 aciertos; Desquite y Sale o Sale, uno solo.
function completo(s) {
  const tiene = (id, ac) => (((s && s.modalidades && s.modalidades[id]) || {}).premios || [])
    .some((p) => (p.ganadores || p.premio) && (!ac || p.aciertos === ac));
  return ['tradicional', 'match'].every((id) => [6, 5, 4].every((ac) => tiene(id, ac))) && tiene('desquite') && tiene('salesale');
}

function leerArchivo() {
  try { return JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')); } catch { return { sorteos: [] }; }
}

async function actualizar() {
  const datos = leerArchivo();
  const antes = JSON.stringify([datos.sorteos || [], datos.proximo || null]);
  const html = await pedirHtml(URL_LOTO);
  const s = parsearLoto(html);
  if (!s) {
    console.warn('No entendí la página del Loto. Texto (para ajustar el lector):');
    console.warn(textoPlano(html).slice(0, 4000));
    throw new Error('No pude leer el Loto (¿cambió el formato?)');
  }
  console.log(`Loto ${s.sorteo} del ${s.fecha}: ${JSON.stringify(s)}`);
  const porNro = new Map((datos.sorteos || []).map((x) => [x.sorteo, x]));
  // Si la página todavía no tiene los premios (o el plus), no borrar lo que ya había
  const viejo = porNro.get(s.sorteo);
  if (viejo) {
    unirPremios(s, viejo);
    if (s.plus == null && viejo.plus != null) s.plus = viejo.plus;
  }
  if (!completo(s)) {
    try {
      completarConRespaldo(s, parsearRespaldo(await pedirHtml(URL_RESPALDO)));
      console.log(`Faltaban premios; con ${URL_RESPALDO}: ${completo(s) ? 'completos' : 'todavía faltan'} ${JSON.stringify(s.modalidades)}`);
    } catch (e) { console.warn(`Respaldo de premios del Loto: ${e.message}`); }
  }
  porNro.set(s.sorteo, s);
  datos.sorteos = [...porNro.values()].sort((a, b) => b.sorteo - a.sorteo).slice(0, GUARDAR);
  const ult = datos.sorteos[0];
  if (!datos.proximo || !(datos.proximo.sorteo > ult.sorteo)) {
    const viejoPozo = datos.proximo && datos.proximo.sorteo === ult.sorteo + 1 ? datos.proximo.pozo : undefined;
    datos.proximo = proximoSorteo(ult);
    if (viejoPozo) datos.proximo.pozo = viejoPozo;
  }
  // Pozo estimado del próximo (loto/pozo-loto.js: Lotería de Neuquén y, si tarda, TuJugada). Si falla, queda el que había.
  try { aplicarPozo(datos, await leerPozo(datos.proximo)); } catch (e) { console.warn(`Pozo del Loto: ${e.message}`); }
  if (JSON.stringify([datos.sorteos, datos.proximo || null]) === antes) return false;
  datos.actualizado = new Date().toISOString();
  fs.writeFileSync(ARCHIVO, JSON.stringify(datos, null, 1) + '\n');
  return true;
}

function publicar() {
  const env = { ...process.env, GIT_AUTHOR_NAME: 'quinielas-bot', GIT_AUTHOR_EMAIL: 'quinielas-bot@users.noreply.github.com', GIT_COMMITTER_NAME: 'quinielas-bot', GIT_COMMITTER_EMAIL: 'quinielas-bot@users.noreply.github.com' };
  const git = (c) => execSync(c, { stdio: 'inherit', env });
  git('git add docs/data/loto.json');
  git('git commit -q -m "Loto: resultados"');
  for (let i = 0; i < 5; i++) {
    try { git('git pull -q --rebase && git push -q'); break; } catch (e) { if (i === 4) throw e; }
  }
  console.log('Publicado');
}

// Para --si-falta: el último sorteo es de un día anterior (la misma noche lo mira el robot de poceados) y está incompleto
function faltanPremios(datos, hoy) {
  const u = datos.sorteos && datos.sorteos[0];
  return !!u && u.fecha < hoy && !completo(u);
}

const HOY = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);   // Argentina = UTC-3
if (require.main === module && process.argv.includes('--si-falta') && !faltanPremios(leerArchivo(), HOY)) {
  console.log('Premios del Loto: no falta ninguno');
} else if (require.main === module) {
  actualizar()
    .then((cambio) => {
      if (!cambio) return console.log('Sin cambios');
      if (process.argv.includes('--git')) publicar();
    })
    .catch((e) => { console.error(e.message); process.exit(1); });
}

module.exports = { parsearRespaldo, completarConRespaldo, parsearLoto, plata, proximoSorteo, unirPremios, completo, faltanPremios };
