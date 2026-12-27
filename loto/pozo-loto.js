// Pozo estimado del próximo Loto Plus (pedido 17/12: que se ponga solo).
// Fuente oficial: la página de resultados de la Lotería de Neuquén (IJAN), que trae
// "Pozo estimado para el 19/12/2026  $25.316.000.000  VER EXTRACTO COMPLETO" (enlace a extracto/lotoplus).
// Ojo: abajo está el bloque del Loto5 Plus con la misma frase y un pozo chico (enlace a extracto/loto5plus);
// por eso se elige el bloque cuyo enlace es el del Loto Plus.
//
// Respaldo (27/12): Neuquén tarda uno o dos días en poner el pozo nuevo y la hoja impresa salía sin pozo.
// Mientras tanto se usa TuJugada, que muestra "LOTO PLUS Nro: 3947 - 26/12/2026 ... PROXIMO POZO LOTO PLUS $ 25.321.000.000".
// Solo vale si ese sorteo es el anterior al próximo; cuando Neuquén publica el suyo, queda el de Neuquén.
//
// Está FUERA de scripts/ a propósito: un cambio en scripts/** reinicia el robot de las quinielas.
// Lo corren el robot de poceados (después de leer el Loto) y el de otros juegos (otros.yml, cada 20 min),
// así el pozo aparece apenas lo publica la lotería y no recién la noche del sorteo.
//
//   node loto/pozo-loto.js          → actualiza proximo.pozo en docs/data/loto.json
//   node loto/pozo-loto.js --git    → además commitea y sube

const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');
const { execSync } = require('node:child_process');

const URL_POZO = process.env.LOTO_POZO_URL || 'https://ijan-neuquen.com/resultados/';
const URL_RESPALDO = process.env.LOTO_POZO_RESPALDO_URL || 'https://www.tujugada.com.ar/loto.asp';
const ARCHIVO = path.join(__dirname, '..', 'docs', 'data', 'loto.json');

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
        if (html.includes('\uFFFD')) html = buf.toString('latin1');
        ok(html);
      });
    });
    req.on('timeout', () => req.destroy(new Error('tardó demasiado')));
    req.on('error', mal);
  });
}

// Texto plano, pero dejando los enlaces como [[url]] para saber de qué juego es cada bloque
function textoConEnlaces(html) {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<a\b[^>]*\bhref\s*=\s*["']?([^"'\s>]+)[^>]*>/gi, ' [[$1]] ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&#36;|&dollar;/gi, '$').replace(/&amp;/gi, '&')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ');
}

// "25.316.000.000" o "25.316.000.000,00" → 25316000000
function plata(s) {
  return Math.round(Number(String(s).trim().replace(/[.,]\d{1,2}$/, '').replace(/[.,]/g, '')));
}

// Devuelve { fecha: 'AAAA-MM-DD', pozo } del Loto Plus, o null
function parsearPozoLoto(html) {
  const t = textoConEnlaces(html);
  const re = /Pozo\s+estimado[^\d$]{0,40}?(\d{1,2})\/(\d{1,2})\/(\d{4})[^$\d]{0,40}\$\s*([\d.,]+)(\s*millones)?/gi;
  const bloques = [];
  let m;
  while ((m = re.exec(t))) {
    let pozo = plata(m[4]);
    if (m[5]) pozo *= 1000000;
    if (!(pozo > 0)) continue;
    // Primer enlace después del monto: dice de qué juego es el bloque
    const resto = t.slice(re.lastIndex, re.lastIndex + 800);
    const enl = resto.match(/\[\[([^\]]+)\]\]/);
    const juego = enl ? (enl[1].match(/extracto\/([a-z0-9_-]+)/i) || [])[1] : null;
    bloques.push({
      fecha: `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`,
      pozo,
      juego: juego ? juego.toLowerCase() : null,
    });
  }
  let b = bloques.find((x) => x.juego === 'lotoplus');
  // Si la página dejara de tener enlaces: el primero sin enlace de otro juego y con pozo de Loto (más de mil millones)
  if (!b) b = bloques.find((x) => !x.juego && x.pozo >= 1e9);
  return b ? { fecha: b.fecha, pozo: b.pozo } : null;
}

// Página de TuJugada → { sorteo, pozo }: el sorteo ya jugado y el pozo del que sigue, o null
function parsearPozoRespaldo(html) {
  const t = textoConEnlaces(html).replace(/\[\[[^\]]*\]\]/g, ' ').replace(/\s+/g, ' ');
  const p = t.match(/PR[OÓ]XIMO\s+POZO\s+LOTO\s+PLUS[^$\d]{0,40}\$\s*(\d[\d.,]*)/i);
  if (!p) return null;
  // El número de sorteo más cercano antes del pozo
  const nros = [...t.slice(0, p.index).matchAll(/\bNro\.?\s*:?\s*(\d{1,2}\.?\d{3})\b/gi)];
  const pozo = plata(p[1]);
  if (!nros.length || !(pozo >= 1e9)) return null;
  return { sorteo: Number(nros[nros.length - 1][1].replace('.', '')), pozo };
}

// Pone el pozo en datos.proximo si es del mismo sorteo (misma fecha). Devuelve true si cambió algo.
function aplicarPozo(datos, p) {
  if (!p || !datos.proximo || datos.proximo.fecha !== p.fecha) return false;
  if (datos.proximo.pozo === p.pozo) return false;
  datos.proximo.pozo = p.pozo;
  return true;
}

// Pozo para datos.proximo: primero Neuquén (oficial); si todavía no tiene el de ese sorteo, el respaldo.
async function leerPozo(proximo) {
  if (!proximo) return null;
  try {
    const p = parsearPozoLoto(await pedirHtml(URL_POZO));
    if (!p) console.warn(`${URL_POZO}: no encontré el pozo estimado del Loto Plus`);
    else {
      console.log(`Pozo del Loto (${URL_POZO}): ${JSON.stringify(p)}`);
      if (p.fecha === proximo.fecha) return p;
      console.log(`El pozo es del ${p.fecha} y el próximo sorteo guardado es del ${proximo.fecha}: no lo uso`);
    }
  } catch (e) { console.warn(`Pozo del Loto: ${e.message}`); }
  // Con un pozo ya cargado para este sorteo no hace falta el respaldo
  if (proximo.pozo) return null;
  const html = await pedirHtml(URL_RESPALDO);
  const r = parsearPozoRespaldo(html);
  if (!r) console.warn('No entendí el respaldo. Texto (para ajustar el lector): ' + textoConEnlaces(html).slice(0, 6000));
  console.log(`Pozo del Loto, respaldo (${URL_RESPALDO}): ${JSON.stringify(r)}`);
  return r && r.sorteo + 1 === proximo.sorteo ? { fecha: proximo.fecha, pozo: r.pozo } : null;
}

async function actualizar() {
  let datos;
  try { datos = JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')); } catch { return false; }
  const p = await leerPozo(datos.proximo);
  if (!aplicarPozo(datos, p)) return false;
  datos.actualizado = new Date().toISOString();
  fs.writeFileSync(ARCHIVO, JSON.stringify(datos, null, 1) + '\n');
  return true;
}

function publicar() {
  const env = { ...process.env, GIT_AUTHOR_NAME: 'quinielas-bot', GIT_AUTHOR_EMAIL: 'quinielas-bot@users.noreply.github.com', GIT_COMMITTER_NAME: 'quinielas-bot', GIT_COMMITTER_EMAIL: 'quinielas-bot@users.noreply.github.com' };
  const git = (c) => execSync(c, { stdio: 'inherit', env });
  git('git add docs/data/loto.json');
  git('git commit -q -m "Loto: pozo del próximo sorteo"');
  for (let i = 0; i < 5; i++) {
    try { git('git pull -q --rebase && git push -q'); break; } catch (e) { if (i === 4) throw e; }
  }
  console.log('Publicado');
}

if (require.main === module) {
  actualizar()
    .then((cambio) => {
      if (!cambio) return console.log('Pozo del Loto: sin cambios');
      if (process.argv.includes('--git')) publicar();
    })
    .catch((e) => { console.error(`Pozo del Loto: ${e.message}`); process.exit(1); });
}

module.exports = { URL_RESPALDO, textoConEnlaces, parsearPozoLoto, parsearPozoRespaldo, aplicarPozo, leerPozo };
