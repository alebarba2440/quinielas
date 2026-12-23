// Historial de la quiniela para "¿Hace cuánto no sale?" de /principal (docs/inicio.html).
//
// Guarda desde 2020 hasta hoy, un archivo por año:
//   docs/data/historial-AAAA.json = { anio, lots: [...], dias: { "AAAA-MM-DD": { previa: [6 textos], ... } } }
// Cada texto son los 20 números seguidos (80 cifras) de una lotería, en el orden de `lots`;
// "" si ese día no hubo esa lotería. La Oro va con 3 cifras: se guarda como "-123" para que todo mida 4.
//   docs/data/historial.json = índice chico { anios, desde, hasta, actualizado, v } que lee la página
//                              (v = versión de cada año: los viejos no cambian y quedan en caché).
//   historial/estado.json    = hasta dónde se llegó con cada fuente (para seguir en la próxima corrida).
//
// Fuentes:
//   1. Los archivos del día que deja el robot (docs/data/AAAA-MM-DD.json, guarda solo 4 días).
//   2. Lotería de la Ciudad por número de sorteo (resultados-data.php?sorteo=N): trae Ciudad,
//      Buenos Aires, Santa Fe, Córdoba y Entre Ríos. Va hacia atrás hasta donde llega
//      (fines de 2020; antes de diciembre de 2023 trae solo la Ciudad) y hacia adelante desde el
//      último guardado (por si alguna noche no corrió).
//   3. La Oro (Montevideo) por fecha en loteria.gub.uy.
//   4. Lo que falta de 2020 a 2023: sitios de resultados por fecha, solo si dos coinciden (viejos.js).
//
// La carga hacia atrás de la Ciudad se hace solo cuando no hay sorteos (de 22:15 a 9:30 o domingo).
//
// Está FUERA de scripts/ a propósito: un cambio acá no reinicia al robot de resultados.
// Solo LEE scripts/fuente.js y scripts/fuente-oro.js. No pisa un dato que ya está
// (salvo la Lotería de la Ciudad, que es oficial, sobre lo que vino de los sitios viejos).
//
//   node historial/historial.js [--minutos=300] [--git]

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execSync } = require('node:child_process');

const RAIZ = path.join(__dirname, '..');
const DATA = path.join(RAIZ, 'docs', 'data');
const ESTADO = path.join(__dirname, 'estado.json');
const TURNOS = ['previa', 'primera', 'matutina', 'vespertina', 'nocturna'];
const LOTS = ['ciudad', 'provincia', 'santafe', 'cordoba', 'entrerios', 'oro'];
const ANCLA = 53227; // Previa del 28/11/2026 (ver scripts/fuente.js)

const arg = (n, def) => { const a = process.argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.split('=')[1] : (process.argv.includes(`--${n}`) ? true : def); };
const MINUTOS = Number(arg('minutos', 300));
const USAR_GIT = !!arg('git', false);
const FIN = Date.now() + MINUTOS * 60e3;
const quedaTiempo = () => Date.now() < FIN;
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Fecha de hoy en Argentina
const HOY = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const ANIO = Number(HOY.slice(0, 4));
const PRIMERO = 2020; // primer año que se guarda
const ANIOS = [];
for (let a = ANIO; a >= PRIMERO; a--) ANIOS.push(a);
const DESDE = `${PRIMERO}-01-01`;
const LEJOS = 60; // sorteos vacíos seguidos para dar por terminada la fuente
const YA = process.env.YA === 'true'; // pedido a mano: no esperar a la noche
function sinSorteos() { // de lunes a sábado entre 9:30 y 22:15 hay sorteos: no cargar la fuente oficial
  if (YA) return true;
  const a = new Date(Date.now() - 3 * 3600e3), min = a.getUTCHours() * 60 + a.getUTCMinutes();
  return a.getUTCDay() === 0 || min < 9 * 60 + 30 || min >= 22 * 60 + 15;
}

const archivoAnio = (a) => path.join(DATA, `historial-${a}.json`);
function leerJson(f, def) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return def; } }

const H = {}; // anio -> { anio, lots, dias }
for (const a of ANIOS) {
  const h = leerJson(archivoAnio(a), null);
  H[a] = h && h.dias ? h : { anio: a, lots: LOTS, dias: {} };
}
const estado = leerJson(ESTADO, {});
estado.ciudad = estado.ciudad || {};
estado.oro = estado.oro || {};

let agregados = 0;
function texto(lot, numeros) {
  if (!Array.isArray(numeros) || numeros.length !== 20) return null;
  const ancho = lot === 'oro' ? 3 : 4;
  const re = new RegExp(`^\\d{${ancho}}$`);
  let out = '';
  for (let n of numeros) {
    n = String(n == null ? '' : n).trim();
    if (lot === 'oro' && /^\d{4}$/.test(n)) n = n.slice(1); // por si viene con 4
    if (!re.test(n)) return null; // solo extractos completos
    out += lot === 'oro' ? '-' + n : n;
  }
  return out;
}
let corregidos = 0;
function poner(fecha, turno, lot, numeros, oficial) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '') || fecha < DESDE || fecha > HOY) return false;
  const i = LOTS.indexOf(lot);
  if (i < 0 || !TURNOS.includes(turno)) return false;
  const t = texto(lot, numeros);
  if (!t) return false;
  const h = H[Number(fecha.slice(0, 4))];
  if (!h) return false;
  const dia = (h.dias[fecha] = h.dias[fecha] || {});
  const fila = (dia[turno] = dia[turno] || LOTS.map(() => ''));
  if (fila[i] === t) return false;
  if (fila[i]) { // solo la fuente oficial corrige, y solo lo que vino de los sitios viejos
    if (!oficial || fecha >= '2024') return false;
    console.log(`  corrijo ${fecha} ${turno} ${lot} con el extracto oficial`);
    corregidos++;
  }
  fila[i] = t;
  agregados++;
  return true;
}

// 1. Archivos del día del robot
function desdeArchivosDia() {
  let max = 0;
  for (const f of fs.readdirSync(DATA).filter((x) => /^\d{4}-\d{2}-\d{2}\.json$/.test(x))) {
    const d = leerJson(path.join(DATA, f), null);
    if (!d || !d.fecha || !d.resultados) continue;
    for (const [lot, turnos] of Object.entries(d.resultados)) {
      for (const [turno, r] of Object.entries(turnos || {})) {
        if (!r) continue;
        poner(d.fecha, turno, lot, r.numeros);
        if (lot !== 'oro' && r.sorteo > max) max = r.sorteo;
      }
    }
  }
  return max;
}

// 2. Lotería de la Ciudad por número de sorteo
async function unSorteo(fuente, n) {
  for (let intento = 0; intento < 3; intento++) {
    try { return await fuente.resultadosSorteo(n); } catch (e) {
      if (intento === 2) { console.warn(`  sorteo ${n}: ${e.message}`); return undefined; }
      await espera(3000);
    }
  }
}
function cargarSorteo(r) {
  if (!r || !r.fecha || !TURNOS.includes(r.turno)) return;
  for (const [lot, nums] of Object.entries(r.jurisdicciones || {})) poner(r.fecha, r.turno, lot, nums, true);
}
async function desdeCiudad(maxDia) {
  const fuente = require('../scripts/fuente.js'); // solo se lee
  const c = estado.ciudad;
  // Hacia adelante: desde el último que trajimos hasta el último del robot (por si alguna noche no corrió)
  if (c.max) {
    const hasta = Math.max(maxDia, c.max);
    for (let n = c.max + 1; n <= hasta && quedaTiempo(); n++) {
      const r = await unSorteo(fuente, n);
      if (r && r.fecha) cargarSorteo(r);
      c.max = n;
      await espera(300);
    }
  }
  // Los que fallaron en otra corrida
  for (const n of (c.saltados || []).slice()) {
    if (!quedaTiempo()) break;
    const r = await unSorteo(fuente, n);
    if (r !== undefined) { cargarSorteo(r); c.saltados = c.saltados.filter((x) => x !== n); }
  }
  // Hacia atrás hasta DESDE (o hasta donde tenga la fuente)
  if (c.desde !== DESDE) { c.desde = DESDE; c.completo = false; }
  if (!c.min) { c.min = (maxDia || ANCLA) + 1; c.max = c.max || maxDia || ANCLA; }
  let pedidos = 0, vacios = 0, errores = 0, malos = 0;
  while (!c.completo && c.min > 1 && quedaTiempo() && sinSorteos()) {
    const n = c.min - 1;
    let r = await unSorteo(fuente, n);
    if (r === undefined) {
      if (++errores < 6) { await espera(10000); continue; }
      if (++malos >= 5) { console.log('La Ciudad no responde: sigo en la próxima corrida.'); break; }
      console.log(`El sorteo ${n} falló 6 veces: lo salteo y lo reintento en otra corrida.`);
      c.saltados = (c.saltados || []).concat([n]).slice(-200);
      r = null;
    }
    errores = 0;
    pedidos++;
    c.min = n;
    if (r && r.fecha) {
      vacios = 0; malos = 0;
      if (r.fecha < DESDE) { console.log(`Ciudad: llegué al ${r.fecha} (sorteo ${n}).`); c.completo = true; break; }
      cargarSorteo(r);
      c.fechaMin = r.fecha;
      if (pedidos % 100 === 0) console.log(`  … sorteo ${n} = ${r.fecha} ${r.turno}`);
    } else if (r !== undefined && ++vacios >= LEJOS) {
      console.log(`${LEJOS} sorteos seguidos vacíos antes del ${n}: la fuente no tiene más.`);
      c.completo = true;
      break;
    }
    if (pedidos % 1000 === 0) guardar(false);
    await espera(250);
  }
  console.log(`Ciudad: ${pedidos} pedidos hacia atrás, voy por el sorteo ${c.min} (${c.fechaMin || '?'}).`);
}

// 3. Oro (Montevideo) por fecha
async function desdeOro() {
  const { parsearOro } = require('../scripts/fuente-oro.js'); // solo se lee
  // La página de Uruguay escribe los días 1 a 9 con cero ("05 de marzo") y "setiembre":
  // se normaliza antes de usar el lector del robot (que busca "5 de marzo" y "septiembre").
  const URL_ORO = process.env.ORO_URL || 'https://www.loteria.gub.uy/ver_resultados.php';
  const resultadosOro = async (fecha) => {
    const [y, m, d] = fecha.split('-').map(Number);
    let html = await pedirHtml(`${URL_ORO}?vdia=${d}&vmes=${m}&vano=${y}`);
    html = html.replace(/\b0(\d)(\s+de\s+)/gi, '$1$2').replace(/setiembre/gi, 'septiembre');
    return parsearOro(html, fecha);
  };
  const o = estado.oro;
  if (o.version !== 2) { o.sin = []; o.version = 2; } // la 1ª carga marcó mal los días 1-9 y septiembre
  o.sin = o.sin || []; // fechas revisadas sin sorteo (feriados de Uruguay)
  const sin = new Set(o.sin);
  const fechas = [];
  for (let d = new Date(`${DESDE}T12:00:00Z`); d.toISOString().slice(0, 10) < HOY; d = new Date(d.getTime() + 864e5)) {
    if (d.getUTCDay() === 0) continue; // domingo
    fechas.push(d.toISOString().slice(0, 10));
  }
  fechas.reverse(); // primero lo más nuevo
  let pedidos = 0, errores = 0;
  for (const f of fechas) {
    if (!quedaTiempo() || errores >= 20) break;
    if (sin.has(f)) continue;
    const dia = (H[Number(f.slice(0, 4))].dias[f]) || {};
    const tiene = (t) => dia[t] && dia[t][LOTS.indexOf('oro')];
    const sab = new Date(`${f}T12:00:00Z`).getUTCDay() === 6;
    if (tiene('nocturna') && (sab || tiene('matutina'))) continue;
    let r = null;
    try { r = await resultadosOro(f); errores = 0; } catch (e) { errores++; console.warn(`  Oro ${f}: ${e.message}`); await espera(3000); continue; }
    pedidos++;
    let algo = false;
    for (const [t, nums] of Object.entries(r || {})) if (texto('oro', nums)) { poner(f, t, 'oro', nums); algo = true; }
    // Más de 3 días atrás: ya está lo que hay (feriado o un solo sorteo), no volver a preguntar
    const d2 = H[Number(f.slice(0, 4))].dias[f] || {}, ya = (t) => d2[t] && d2[t][LOTS.indexOf('oro')];
    if (!(ya('nocturna') && (sab || ya('matutina'))) && f < new Date(Date.now() - 4 * 864e5).toISOString().slice(0, 10)) { sin.add(f); }
    if (pedidos % 300 === 0) { console.log(`  … Oro ${f}`); o.sin = [...sin].sort(); guardar(false); }
    await espera(400);
  }
  o.sin = [...sin].sort();
  console.log(`Oro: ${pedidos} días pedidos.`);
}

// 4. Provincias de 2020 a 2023 (y la Ciudad de 2020), del día más nuevo al más viejo
async function desdeViejos() {
  const { unDia, fallas } = require('./viejos.js');
  const v = (estado.viejos = estado.viejos || { voy: '2023-12-31', dudas: {}, pendientes: [] });
  if (v.version !== 2) { // la 1ª versión no leía los números de 5 cifras: se repasan los días con dudas
    v.version = 2; v.completo = false;
    v.pendientes = [...new Set(v.pendientes.concat(Object.keys(v.dudas)))];
  }
  if (v.completo) return;
  const lots = LOTS.filter((l) => l !== 'oro');
  let dias = 0;
  const hacer = async (f) => {
    const dia = H[Number(f.slice(0, 4))].dias[f] || {};
    let falla = false;
    await Promise.all(lots.map(async (lot, i) => {
      const faltan = TURNOS.filter((t) => !(dia[t] && dia[t][LOTS.indexOf(lot)]));
      if (!faltan.length) return;
      await espera(i * 250); // de a uno por vez, sin amontonar pedidos
      const r = await unDia(lot, f, faltan);
      for (const [t, nums] of Object.entries(r.seguros)) poner(f, t, lot, nums);
      if (r.dudas.length) (v.dudas[f] = v.dudas[f] || {})[lot] = r.dudas;
      if (r.falla) falla = true;
    }));
    await espera(700);
    if (++dias % 50 === 0) console.log(`  … viejos ${f}: ${agregados} extractos`);
    if (dias % 300 === 0) guardar(false);
    return !falla;
  };
  const cortado = () => Object.values(fallas).some((n) => n >= 25);
  while (v.voy >= DESDE && quedaTiempo() && !cortado()) {
    const f = v.voy;
    const d = new Date(`${f}T12:00:00Z`);
    if (d.getUTCDay() !== 0 && !(await hacer(f))) v.pendientes.push(f);
    v.voy = new Date(d.getTime() - 864e5).toISOString().slice(0, 10);
  }
  for (const f of v.pendientes.slice()) {
    if (!quedaTiempo() || cortado()) break;
    delete v.dudas[f];
    if (await hacer(f)) v.pendientes = v.pendientes.filter((x) => x !== f);
  }
  if (cortado()) console.warn('Viejos: un sitio dejó de responder, sigo en la próxima corrida.');
  if (v.voy < DESDE && !v.pendientes.length) v.completo = true;
  console.log(`Viejos: ${dias} días, voy por ${v.voy}; ${Object.keys(v.dudas).length} días con dudas, ${v.pendientes.length} pendientes.`);
}

// Sorteos que tiene un solo sitio: primero se mide cuánto aciertan los sitios contra la Ciudad oficial
async function sorteosDeUnSitio() {
  const v = estado.viejos;
  if (!v || !v.completo || v.unicos || !estado.ciudad.completo) return;
  const { unicoSitio, medir } = require('./viejos.js');
  const muestra = [];
  for (const a of [2020, 2021, 2022]) {
    const fs_ = Object.keys(H[a].dias).filter((f) => f >= estado.ciudad.fechaMin && !/-12-(24|31)$/.test(f)).sort();
    for (let i = 0; i < fs_.length; i += a === 2020 ? 2 : 8) {
      const turnos = {};
      for (const [t, fila] of Object.entries(H[a].dias[fs_[i]])) if (fila[0]) turnos[t] = fila[0];
      muestra.push({ fecha: fs_[i], lot: 'ciudad', turnos });
    }
  }
  v.medida = await medir(muestra);
  console.log('Aciertos contra el extracto oficial:', JSON.stringify(v.medida));
  const confiables = Object.keys(v.medida).filter((s) => { const m = v.medida[s]; return m.bien >= 100 && m.bien / (m.bien + m.mal) >= 0.98; });
  const existentes = new Set();
  for (const a of ANIOS) for (const dia of Object.values(H[a].dias)) for (const fila of Object.values(dia)) for (const t of fila) if (t) existentes.add(t);
  let nuevos = 0;
  for (const f of Object.keys(v.dudas)) {
    const quedan = {};
    await Promise.all(Object.entries(v.dudas[f]).map(async ([lot, turnos]) => {
      const { out, contradice } = await unicoSitio(lot, f, turnos, confiables);
      for (const [t, nums] of Object.entries(out)) {
        const x = texto(lot, nums);
        if (x && !existentes.has(x) && poner(f, t, lot, nums)) { existentes.add(x); nuevos++; } else contradice.push(t);
      }
      if (contradice.length) quedan[lot] = contradice;
    }));
    if (Object.keys(quedan).length) v.dudas[f] = quedan; else delete v.dudas[f];
  }
  v.unicos = true;
  console.log(`Sorteos de un solo sitio (${confiables.join(', ') || 'ninguno confiable'}): ${nuevos} agregados, ${Object.keys(v.dudas).length} días siguen con dudas.`);
}

// Extractos repetidos (dos loterías o turnos con los mismos 20 números): ver resolverRepetido
async function sacarRepetidos() {
  if (!estado.viejos || !estado.viejos.completo || !estado.ciudad.completo) return;
  const { resolverRepetido } = require('./viejos.js');
  const donde = new Map();
  for (const a of ANIOS) for (const [fecha, dia] of Object.entries(H[a].dias)) for (const [turno, fila] of Object.entries(dia)) fila.forEach((t, i) => {
    if (!t || LOTS[i] === 'oro') return;
    const oficial = fecha >= '2024' || (LOTS[i] === 'ciudad' && fecha >= estado.ciudad.fechaMin);
    donde.set(t, (donde.get(t) || []).concat([{ fecha, turno, lot: LOTS[i], oficial }]));
  });
  let arreglados = 0, borrados = 0;
  for (const [t, grupo] of donde) {
    if (grupo.length < 2 || grupo.every((g) => g.oficial)) continue;
    const v = await resolverRepetido(grupo, t.match(/.{4}/g));
    grupo.forEach((g, k) => {
      const nuevo = v[k] ? texto(g.lot, v[k]) : '';
      if (nuevo === t) return;
      H[Number(g.fecha.slice(0, 4))].dias[g.fecha][g.turno][LOTS.indexOf(g.lot)] = nuevo && !donde.has(nuevo) ? nuevo : '';
      if (nuevo && !donde.has(nuevo)) arreglados++; else borrados++;
      console.log(`  repetido ${g.fecha} ${g.turno} ${g.lot}: ${nuevo && !donde.has(nuevo) ? 'arreglado' : 'borrado'}`);
    });
  }
  console.log(`Repetidos: ${arreglados} arreglados, ${borrados} borrados.`);
}

function pedirHtml(url) {
  const https = require('node:https');
  return new Promise((ok, mal) => {
    const req = https.get(url, {
      agent: false,
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36', Accept: 'text/html,*/*', Connection: 'close' },
      timeout: 20000,
    }, (res) => {
      const partes = [];
      res.on('data', (c) => partes.push(c));
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) return mal(new Error(`DNLQ respondió ${res.statusCode}`));
        const buf = Buffer.concat(partes);
        let html = buf.toString('utf8');
        if (html.includes('\ufffd')) html = buf.toString('latin1');
        ok(html);
      });
    });
    req.on('timeout', () => req.destroy(new Error('DNLQ: tardó demasiado')));
    req.on('error', mal);
  });
}

function guardar(final) {
  let desde = null, hasta = null, total = 0;
  for (const a of ANIOS) {
    const h = H[a];
    const dias = {};
    for (const f of Object.keys(h.dias).sort().reverse()) dias[f] = h.dias[f];
    const fs_ = Object.keys(dias);
    if (!fs_.length) { try { fs.unlinkSync(archivoAnio(a)); } catch {} continue; }
    total += fs_.length;
    if (!hasta || fs_[0] > hasta) hasta = fs_[0];
    if (!desde || fs_[fs_.length - 1] < desde) desde = fs_[fs_.length - 1];
    fs.writeFileSync(archivoAnio(a), JSON.stringify({ anio: a, lots: LOTS, dias }));
  }
  // Archivos de años anteriores a PRIMERO se borran
  for (const f of fs.readdirSync(DATA)) {
    const m = f.match(/^historial-(\d{4})\.json$/);
    if (m && !ANIOS.includes(Number(m[1]))) { fs.unlinkSync(path.join(DATA, f)); console.log(`Borré ${f} (fuera del historial).`); }
  }
  const anios = ANIOS.filter((a) => fs.existsSync(archivoAnio(a)));
  const v = {};
  for (const a of anios) v[a] = crypto.createHash('md5').update(fs.readFileSync(archivoAnio(a))).digest('hex').slice(0, 8);
  fs.writeFileSync(path.join(DATA, 'historial.json'), JSON.stringify({ anios, desde, hasta, dias: total, actualizado: new Date().toISOString(), v }));
  fs.writeFileSync(ESTADO, JSON.stringify(estado, null, 1));
  if (final) console.log(`Historial: ${total} días (${desde} a ${hasta}), ${agregados} extractos nuevos y ${corregidos} corregidos en esta corrida.`);
  if (USAR_GIT) subir();
}

function subir() {
  const git = (c) => execSync(c, { cwd: RAIZ, stdio: 'inherit' });
  try {
    git('git add -A docs/data/historial.json docs/data/historial-*.json historial/estado.json');
    try { execSync('git diff --cached --quiet', { cwd: RAIZ }); return; } catch { /* hay cambios */ }
    git('git commit -q -m "Historial de quinielas"');
    for (let i = 0; i < 5; i++) {
      try { git('git pull -q --rebase && git push -q'); return; } catch (e) { console.warn(`no pude subir (intento ${i + 1})`); execSync('sleep 5'); }
    }
  } catch (e) { console.warn('git:', e.message); }
}

(async () => {
  const maxDia = desdeArchivosDia();
  // Las tres fuentes son sitios distintos: se bajan a la vez
  const parte = (nombre, f) => f().catch((e) => console.warn(`${nombre} falló:`, e.message));
  await Promise.all([
    parte('Ciudad', () => desdeCiudad(maxDia)),
    arg('sin-oro', false) ? null : parte('Oro', desdeOro),
    arg('sin-viejos', false) ? null : parte('Viejos', desdeViejos),
  ]);
  try { await sorteosDeUnSitio(); } catch (e) { console.warn('Un solo sitio falló:', e.message); }
  try { await sacarRepetidos(); } catch (e) { console.warn('Repetidos falló:', e.message); }
  guardar(true);
})();
