// Lector del Quini 6 (Lotería de Santa Fe). Sorteos miércoles y domingos 21:15.
// Fuente: https://www.quini-6-resultados.com.ar/ (último sorteo + premios + pozo del próximo)
// y sus páginas de sorteos anteriores (/quini6/sorteo-NNNN-del-dia-DD-MM-AAAA.htm).
// No es la fuente oficial (vale el extracto oficial), pero publica todo junto y enseguida.
// Se lee como texto plano (sin depender de clases del HTML) para que un cambio de diseño no lo rompa.
//
//   node scripts/fuente-quini6.js          → actualiza docs/data/quini6.json
//   node scripts/fuente-quini6.js --git    → además commitea y sube

const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

const BASE = process.env.QUINI6_URL || 'https://www.quini-6-resultados.com.ar';
// Extracto oficial de la Lotería de Santa Fe (segunda fuente: para verificar, y por si la primera falla).
// Lo suben ~media hora después del sorteo.
// El servidor de Santa Fe no le responde a GitHub (EE.UU.), así que después se prueba por
// mundoquiniela.com/q6/santafe.php (hosting en Argentina, repo inventario-casa), que lo trae de ahí.
const SANTAFE = process.env.QUINI6_SF_URL
  ? [process.env.QUINI6_SF_URL]
  : ['https://apps.loteriasantafe.gov.ar:8443/Extractos/paginas/mostrarQuini6.xhtml?display=0', 'https://mundoquiniela.com/q6/santafe.php'];
const ARCHIVO = path.join(__dirname, '..', 'docs', 'data', 'quini6.json');
const GUARDAR = 10; // sorteos que se guardan (para controlar jugadas de sorteos anteriores)

const MODALIDADES = [
  { id: 'tradicional', nombre: 'Tradicional', re: /TRADICIONAL/ },
  { id: 'segunda', nombre: 'La Segunda', re: /LA\s+SEGUNDA/ },
  { id: 'revancha', nombre: 'Revancha', re: /REVANCHA/ },
  { id: 'siempresale', nombre: 'Siempre Sale', re: /SIEMPRE\s+SALE/ },
];

function pedirHtml(url, saltos = 0, espera = 25000) {
  return new Promise((ok, mal) => {
    const req = https.get(url, {
      agent: false,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
        Accept: 'text/html,*/*', 'Accept-Language': 'es-AR,es;q=0.9', 'Cache-Control': 'no-cache', Connection: 'close',
      },
      timeout: espera,
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && saltos < 4) {
        res.resume();
        return ok(pedirHtml(new URL(res.headers.location, url).href, saltos + 1, espera));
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
    .replace(/&aacute;/gi, 'á').replace(/&eacute;/gi, 'é').replace(/&uacute;/gi, 'ú').replace(/&ntilde;/gi, 'ñ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ');
}

// "1.808.489.088" → 1808489088 ; "6.737.612,50" → 6737612.5
function plata(s) {
  return Number(String(s).replace(/\./g, '').replace(',', '.'));
}
function entero(s) {
  return Number(String(s).replace(/\./g, ''));
}

// Los nombres van en MAYÚSCULAS a propósito: en el texto común ("ganador en La Segunda...") no cuentan.
// Toma el texto de una página de sorteo y devuelve el sorteo, o null si no se entiende.
function parsearSorteo(html) {
  const t = textoPlano(html);
  const mNro = t.match(/Nro\.?\s*(?:de\s*)?Sorteo:?\s*(\d{4})/i) || t.match(/Sorteo\s+Nro\.?\s*(\d{4})/i) || t.match(/Sorteo\s*(?:N[°ºro.]*\s*)?(\d{4})/i);
  const mFecha = t.match(/Sorteo\s+del\s+d[ií]a\s+(\d{1,2})\/(\d{1,2})\/(\d{4})/i) || t.match(/Sorteo\s+Nro\.?\s*\d{4}\s+del\s+d[ií]a\s+\S+\s+(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/i) || t.match(/(\d{1,2})[-\/](\d{1,2})[-\/](20\d{2})/);
  if (!mNro || !mFecha) return null;
  const fecha = `${mFecha[3]}-${mFecha[2].padStart(2, '0')}-${mFecha[1].padStart(2, '0')}`;

  // Desde el número de sorteo hasta el detalle de ganadores están las bolillas de cada modalidad.
  const iIni = Math.max(0, t.search(/Sorteo\s+(?:del\s+d[ií]a|Nro\.?\s*\d{4}\s+del)/i));
  let iDet = t.search(/Detalle\s+de\s+Ganadores/i);
  if (iDet < iIni) iDet = -1;
  const zonaNums = t.slice(iIni, iDet > 0 ? iDet : iIni + 3000);
  const grupos = [];
  const reSeis = /\b(\d{2})\s*-\s*(\d{2})\s*-\s*(\d{2})\s*-\s*(\d{2})\s*-\s*(\d{2})\s*-\s*(\d{2})\b/g;
  let g;
  while ((g = reSeis.exec(zonaNums))) grupos.push(g.slice(1, 7).map(Number));
  // Orden de los nombres en la página (pueden estar en una fila y los números en la siguiente).
  const orden = MODALIDADES
    .map((m) => ({ m, i: zonaNums.search(m.re) }))
    .filter((x) => x.i >= 0)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.m);
  const modalidades = {};
  orden.forEach((m, k) => {
    const nums = grupos[k];
    if (nums && nums.every((n) => n >= 0 && n <= 45)) modalidades[m.id] = { nombre: m.nombre, numeros: nums, premios: [] };
  });
  if (!modalidades.tradicional) return null;

  // Detalle de ganadores: por modalidad, filas "aciertos  ganadores|Vacante  $ premio".
  if (iDet > 0) {
    let fin = t.slice(iDet).search(/Pr[oó]ximo\s+Sorteo|Sorteos\s+Anteriores/i);
    const det = t.slice(iDet, fin > 0 ? iDet + fin : iDet + 4000);
    const secciones = [...MODALIDADES, { id: 'extra', nombre: 'Pozo Extra', re: /(POZO|PREMIO)\s+EXTRA/i }];
    const marcas = [];
    secciones.forEach((s) => {
      const re = new RegExp(s.re.source, 'gi');
      let x;
      while ((x = re.exec(det))) marcas.push({ s, i: x.index, fin: x.index + x[0].length });
    });
    marcas.sort((a, b) => a.i - b.i);
    marcas.forEach((mk, k) => {
      const trozo = det.slice(mk.fin, k + 1 < marcas.length ? marcas[k + 1].i : det.length);
      const filas = [];
      const rf = /(?:\b([3-6])|(?:^|\s)(-))\s+(Vacante|[\d.]+)\s+\$\s*([\d.]+(?:,\d+)?)/gi;
      let f;
      while ((f = rf.exec(trozo))) {
        const vac = /vacante/i.test(f[3]);
        filas.push({ aciertos: f[1] ? Number(f[1]) : 6, ganadores: vac ? 0 : entero(f[3]), premio: plata(f[4]) });
      }
      if (!filas.length) return;
      if (mk.s.id === 'extra') {
        modalidades.extra = { nombre: 'Pozo Extra', numeros: null, premios: filas };
      } else if (modalidades[mk.s.id] && !modalidades[mk.s.id].premios.length) {
        modalidades[mk.s.id].premios = filas;
      }
    });
  }

  localidades(t, modalidades);
  const out = { sorteo: Number(mNro[1]), fecha, modalidades };
  // Próximo sorteo y pozo
  const mProx = t.match(/Pr[oó]ximo\s+Sorteo[^0-9]{0,40}(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s*a\s*las\s*(\d{1,2}:\d{2}))?/i);
  const mPozo = t.match(/POZO\s+(?:ACUMULADO|ESTIMADO)\s*:?\s*\$\s*([\d.]+)/i);
  const mProxN = t.match(/ser[aá]\s+el\s+sorteo\s+(?:n[uú]mero\s+)?(\d{4})/i);
  if (mProx || mPozo) {
    out.proximo = {
      sorteo: mProxN ? Number(mProxN[1]) : out.sorteo + 1,
      fecha: mProx ? `${mProx[3]}-${mProx[2].padStart(2, '0')}-${mProx[1].padStart(2, '0')}` : null,
      hora: mProx && mProx[4] ? mProx[4] : '21:15',
      pozo: mPozo ? plata(mPozo[1]) : null,
    };
  }
  return out;
}

// Dónde se jugó la boleta ganadora del pozo (pedido 2/12). La página lo cuenta en el texto de arriba:
// "Un único ganador en La Segunda del Quini 6 se llevó ... La boleta ganadora fue jugada en la localidad
// de Carcarañá, provincia de Santa Fe." (a veces "en la ciudad de"). La modalidad se busca en el texto
// justo antes; si no se nombra, va a la única modalidad con ganadores de 6 aciertos. Queda en
// modalidades[id].localidad, p. ej. "Carcarañá (Santa Fe)". Si no se entiende, no se pone nada.
function localidades(t, modalidades) {
  const nombres = [
    { id: 'tradicional', re: /tradicional/gi }, { id: 'segunda', re: /la\s+segunda/gi },
    { id: 'revancha', re: /revancha/gi }, { id: 'siempresale', re: /siempre\s+sale/gi },
  ];
  const conPozo = Object.keys(modalidades).filter((id) => (modalidades[id].premios || []).some((p) => p.aciertos === 6 && p.ganadores > 0));
  const re = /jugadas?\s+en\s+(?:la|las)\s+(?:localidad(?:es)?|ciudad(?:es)?)\s+de\s+([^.]{2,120}?)\s*\./gi;
  let x;
  while ((x = re.exec(t))) {
    const antes = t.slice(Math.max(0, x.index - 300), x.index);
    let id = null, mejor = -1;
    nombres.forEach((n) => { let y; n.re.lastIndex = 0; while ((y = n.re.exec(antes))) if (y.index > mejor) { mejor = y.index; id = n.id; } });
    if (!id && conPozo.length === 1) id = conPozo[0];
    if (!id || !modalidades[id] || modalidades[id].localidad) continue;
    const lugar = x[1].trim()
      .replace(/,?\s+(?:en\s+la\s+)?provincia\s+de\s+([^,]+)/gi, ' ($1)')
      .replace(/\s+/g, ' ');
    if (lugar.length <= 70) modalidades[id].localidad = lugar;
  }
}

// Lee el extracto oficial de Santa Fe. Devuelve { sorteo, fecha, modalidades } solo si entendió
// las 4 modalidades con 6 números cada una (si no, null: nunca se compara con algo a medias).
// Los nombres pueden venir en mayúsculas o no, y los números con o sin guiones.
function parsearSantaFe(html) {
  const t = textoPlano(html);
  // El enlace "Ver extracto oficial" lleva el número: ...visualizaExtracto.php?param_ID_sor=4003430
  const mNro = html.match(/param_ID_sor=\d*?(\d{4})\b/) || t.match(/Sorteo\s*(?:N[°ºro.]*|Nro\.?|n[uú]mero)?\s*:?\s*(\d{4})\b/i) || t.match(/\b(3[4-9]\d\d)\b/);
  if (!mNro) return null;
  const mFecha = t.match(/(\d{1,2})[\/-](\d{1,2})[\/-](20\d{2})/);
  const etiquetas = [
    { id: 'tradicional', re: /TRADICIONAL|PRIMER\s+SORTEO/i },
    { id: 'segunda', re: /LA\s+SEGUNDA|SEGUNDO\s+SORTEO/i },
    { id: 'revancha', re: /REVANCHA/i },
    { id: 'siempresale', re: /SIEMPRE\s+SALE/i },
  ];
  const pos = etiquetas.map((e) => ({ e, i: t.search(e.re) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i);
  if (pos.length < 4) return null;
  const modalidades = {};
  pos.forEach((x, k) => {
    const hasta = k + 1 < pos.length ? pos[k + 1].i : x.i + 600;
    const trozo = t.slice(x.i, hasta).replace(x.e.re, ' ');
    const nums = (trozo.match(/\b\d{1,2}\b/g) || []).map(Number).filter((n) => n <= 45).slice(0, 6);
    const distintos = new Set(nums).size === 6;
    if (nums.length === 6 && distintos) modalidades[x.e.id] = nums.slice().sort((a, b) => a - b);
  });
  if (Object.keys(modalidades).length < 4) return null;
  return {
    sorteo: Number(mNro[1]),
    fecha: mFecha ? `${mFecha[3]}-${mFecha[2].padStart(2, '0')}-${mFecha[1].padStart(2, '0')}` : null,
    modalidades,
    premios: premiosSantaFe(t),
  };
}

// Tablas de premios del extracto de Santa Fe, en orden: Tradicional, La Segunda, Revancha, Siempre Sale.
// Filas "1° Premio  POZO  Ganadores|VACANTE  Premio" (1° = 6 aciertos, 2° = 5, 3° = 4);
// Siempre Sale trae además la columna ACIERTOS: "1° Premio  POZO  5  8  60.444.225,00".
// Al final "Premio Extra": "POZO  Ganadores  Premio". Si algo no cierra, devuelve null y se usan los de la otra fuente.
function premiosSantaFe(t) {
  const ids = ['tradicional', 'segunda', 'revancha', 'siempresale'];
  const out = {};
  let tabla = -1;
  const re = /([123])\s*[°º]\s*Premio\s+(.*?)(?=[123]\s*[°º]\s*Premio|Est[ií]mulo|\*|Premio\s+Extra|Tradicional|Revancha|Siempre\s+Sale|$)/gi;
  let f;
  while ((f = re.exec(t))) {
    const n = Number(f[1]);
    if (n === 1) tabla++;
    const id = ids[tabla];
    if (!id) break;
    const tk = f[2].trim().split(/\s+/).filter(Boolean);
    const conAciertos = id === 'siempresale';
    const aciertos = conAciertos ? Number(tk[1]) : 7 - n;
    const gan = tk[conAciertos ? 2 : 1];
    const prem = tk[conAciertos ? 3 : 2];
    if (!tk[0] || !gan || !(aciertos >= 4 && aciertos <= 6)) return null;
    const vacante = /vacante/i.test(gan);
    const fila = { aciertos, ganadores: vacante ? 0 : entero(gan), premio: vacante ? plata(tk[0]) : plata(prem) };
    if (Number.isNaN(fila.ganadores) || Number.isNaN(fila.premio)) return null;
    (out[id] = out[id] || []).push(fila);
  }
  if (ids.some((id) => !out[id])) return null;
  const iExtra = t.search(/Premio\s+Extra[^\d]*(\d{2}\s+){6}/i);
  if (iExtra >= 0) {
    const m = t.slice(iExtra).match(/([\d.]+,\d{2})\s+(VACANTE\*?|[\d.]+)\s+([\d.]+,\d{2})?/i);
    if (m) {
      const vac = /vacante/i.test(m[2]);
      out.extra = [{ aciertos: 6, ganadores: vac ? 0 : entero(m[2]), premio: vac ? plata(m[1]) : plata(m[3]) }];
    }
  }
  return out;
}

async function leerSantaFe() {
  let html = null;
  for (const url of SANTAFE) {
    try { html = await pedirHtml(url, 0, 15000); console.log(`Santa Fe: leído de ${url}`); break; }
    catch (e) { console.warn(`Santa Fe: ${url} no respondió (${e.message})`); }
  }
  if (!html) return null;
  const sf = parsearSantaFe(html);
  if (!sf) {
    console.warn('Santa Fe: no entendí el extracto. Texto (para ajustar el lector):');
    console.warn(textoPlano(html).slice(0, 2500));
    return null;
  }
  console.log(`Santa Fe oficial: sorteo ${sf.sorteo} ${JSON.stringify(sf.modalidades)}`);
  return sf;
}

// Marca el sorteo como verificado ('ok') o con diferencias ('distinto') según el extracto oficial.
function verificar(s, sf) {
  if (!s || !sf || s.sorteo !== sf.sorteo) return;
  const distintas = [];
  ['tradicional', 'segunda', 'revancha', 'siempresale'].forEach((id) => {
    const a = s.modalidades[id] && s.modalidades[id].numeros;
    if (!a || a.slice().sort((x, y) => x - y).join() !== sf.modalidades[id].join()) distintas.push(id);
  });
  s.oficial = distintas.length ? { estado: 'distinto', modalidades: distintas, numeros: sf.modalidades } : { estado: 'ok' };
  // Si los números coinciden, los premios oficiales mandan (la otra fuente a veces tiene diferencias de centavos o de categoría)
  if (!distintas.length && sf.premios) {
    Object.keys(sf.premios).forEach((id) => { if (s.modalidades[id]) s.modalidades[id].premios = sf.premios[id]; });
    s.oficial.premios = true;
  }
  console.log(`  verificación ${s.sorteo}: ${distintas.length ? 'DISTINTO en ' + distintas.join(', ') : 'coincide'}`);
}

function enlacesAnteriores(html) {
  const out = [];
  const re = /href=["']([^"']*sorteo-(\d{4})-del-dia-[\d-]+\.htm)["']/gi;
  let x;
  while ((x = re.exec(html))) {
    const n = Number(x[2]);
    if (!out.some((o) => o.sorteo === n)) out.push({ sorteo: n, url: new URL(x[1], BASE + '/').href });
  }
  return out;
}

function leerArchivo() {
  try { return JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')); } catch { return { sorteos: [] }; }
}

async function actualizar() {
  const datos = leerArchivo();
  const antes = JSON.stringify(datos.sorteos);
  const sf = await leerSantaFe();
  let html = '', ultimo = null;
  try { html = await pedirHtml(BASE + '/'); ultimo = parsearSorteo(html); } catch (e) { console.warn(`${BASE}: ${e.message}`); }
  if (!ultimo && sf) {
    // La primera fuente falló: uso los números oficiales de Santa Fe (sin premios hasta que vuelva la otra)
    const ya = (datos.sorteos || []).find((x) => x.sorteo === sf.sorteo);
    ultimo = ya || {
      sorteo: sf.sorteo, fecha: sf.fecha,
      modalidades: Object.fromEntries(MODALIDADES.map((m) => [m.id, { nombre: m.nombre, numeros: sf.modalidades[m.id], premios: [] }])),
    };
    console.warn('Uso el extracto oficial de Santa Fe');
  }
  if (!ultimo) throw new Error('No pude entender la página del último sorteo (¿cambió el formato?)');
  console.log(`Último sorteo: ${ultimo.sorteo} del ${ultimo.fecha} (${Object.keys(ultimo.modalidades).join(', ')})`);

  const porNro = new Map((datos.sorteos || []).map((s) => [s.sorteo, s]));
  const { proximo } = ultimo;
  delete ultimo.proximo;
  // Conservar la verificación que ya tenía (Santa Fe muestra solo el último sorteo)
  const viejo = porNro.get(ultimo.sorteo);
  if (viejo && viejo.oficial && !ultimo.oficial) {
    ultimo.oficial = viejo.oficial;
    // y los premios oficiales que ya se habían copiado
    if (viejo.oficial.premios) Object.keys(viejo.modalidades).forEach((id) => { if (ultimo.modalidades[id]) ultimo.modalidades[id].premios = viejo.modalidades[id].premios; });
  }
  // Conservar la localidad del ganador si ya estaba (la página a veces no la publica y se carga a mano)
  if (viejo) Object.keys(viejo.modalidades || {}).forEach((id) => {
    const m = ultimo.modalidades[id];
    if (m && !m.localidad && viejo.modalidades[id].localidad) m.localidad = viejo.modalidades[id].localidad;
    if (m && !m.provincias && viejo.modalidades[id].provincias) m.provincias = viejo.modalidades[id].provincias;
  });
  verificar(ultimo, sf);
  porNro.set(ultimo.sorteo, ultimo);

  // Sorteos anteriores que falten
  for (const e of enlacesAnteriores(html).sort((a, b) => b.sorteo - a.sorteo).slice(0, GUARDAR)) {
    if (porNro.has(e.sorteo)) continue;
    try {
      const s = parsearSorteo(await pedirHtml(e.url));
      if (s && s.sorteo === e.sorteo) { delete s.proximo; porNro.set(s.sorteo, s); console.log(`  anterior ${s.sorteo} del ${s.fecha}`); }
      else console.warn(`  no entendí ${e.url}`);
    } catch (err) { console.warn(`  ${e.url}: ${err.message}`); }
  }

  datos.sorteos = [...porNro.values()].sort((a, b) => b.sorteo - a.sorteo).slice(0, GUARDAR);
  if (proximo) datos.proximo = proximo;
  const cambio = JSON.stringify(datos.sorteos) !== antes || JSON.stringify(proximo) !== JSON.stringify(leerArchivo().proximo);
  if (cambio) {
    datos.actualizado = new Date().toISOString();
    fs.writeFileSync(ARCHIVO, JSON.stringify(datos, null, 1) + '\n');
  }
  return cambio;
}

function publicar() {
  const env = { ...process.env, GIT_AUTHOR_NAME: 'quinielas-bot', GIT_AUTHOR_EMAIL: 'quinielas-bot@users.noreply.github.com', GIT_COMMITTER_NAME: 'quinielas-bot', GIT_COMMITTER_EMAIL: 'quinielas-bot@users.noreply.github.com' };
  const git = (c) => execSync(c, { stdio: 'inherit', env });
  git('git add docs/data/quini6.json');
  git('git commit -q -m "Quini 6: resultados"');
  for (let i = 0; i < 5; i++) {
    try { git('git pull -q --rebase && git push -q'); break; } catch (e) { if (i === 4) throw e; }
  }
  if (process.env.GITHUB_REPOSITORY) {
    try { execSync(`gh api -X POST repos/${process.env.GITHUB_REPOSITORY}/pages/builds`, { stdio: 'ignore' }); } catch {}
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

module.exports = { parsearSorteo, parsearSantaFe, verificar, enlacesAnteriores, textoPlano };
