// Historial de la quiniela para el buscador "¿Hace cuánto no sale?" de la página de inicio.
//
// Guarda en docs/data/historial.json todos los extractos completos que encuentra:
//   { actualizado, dias: { "AAAA-MM-DD": { previa: { ciudad: "8 0 cifras seguidas (20 números de 4)", ... }, ... } } }
//
// Fuentes, en orden:
//   1. Los archivos del día que deja el robot (docs/data/AAAA-MM-DD.json; el robot guarda solo 4 días).
//   2. Con --git: las versiones viejas de esos archivos en la historia del repo.
//   3. Hacia atrás, la Lotería de la Ciudad por número de sorteo (resultados-data.php?sorteo=N),
//      que trae Ciudad, Buenos Aires, Santa Fe, Córdoba y Entre Ríos. La Oro solo sale de 1 y 2.
//
// Está FUERA de scripts/ a propósito: un cambio acá no debe reiniciar al robot de resultados.
// Nunca pisa un dato que ya está: solo completa lo que falta.

const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

const RAIZ = path.join(__dirname, '..');
const DATA = path.join(RAIZ, 'docs', 'data');
const ARCHIVO = path.join(DATA, 'historial.json');
const TURNOS = ['previa', 'primera', 'matutina', 'vespertina', 'nocturna'];
const LOTERIAS = ['ciudad', 'provincia', 'santafe', 'cordoba', 'entrerios', 'oro'];

const arg = (n, def) => { const a = process.argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.split('=')[1] : (process.argv.includes(`--${n}`) ? true : def); };
const DIAS_ATRAS = Number(arg('dias', 400));      // hasta cuántos días atrás buscar
const MAX_PEDIDOS = Number(arg('pedidos', 700));   // pedidos a la Ciudad por corrida (se completa en varias noches)

function leer() {
  try { return JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')); } catch { return { dias: {} }; }
}

let agregados = 0;
function poner(h, fecha, turno, loteria, numeros) {
  if (!LOTERIAS.includes(loteria) || !TURNOS.includes(turno) || !Array.isArray(numeros)) return;
  if (numeros.length !== 20 || !numeros.every((n) => /^\d{4}$/.test(String(n)))) return; // solo extractos completos
  const dia = (h.dias[fecha] = h.dias[fecha] || {});
  const t = (dia[turno] = dia[turno] || {});
  if (t[loteria]) return;
  t[loteria] = numeros.join('');
  agregados++;
}

function desdeArchivoDia(h, json) {
  if (!json || !json.fecha || !json.resultados) return;
  for (const [lot, turnos] of Object.entries(json.resultados)) {
    for (const [turno, r] of Object.entries(turnos || {})) poner(h, json.fecha, turno, lot, r && r.numeros);
  }
}

function desdeArchivos(h) {
  for (const f of fs.readdirSync(DATA).filter((x) => /^\d{4}-\d{2}-\d{2}\.json$/.test(x))) {
    try { desdeArchivoDia(h, JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'))); } catch (e) { console.warn(f, e.message); }
  }
}

// Última versión de cada archivo de día que alguna vez estuvo en el repo.
function desdeGit(h) {
  const sh = (c) => execSync(c, { cwd: RAIZ, encoding: 'utf8', maxBuffer: 1 << 28 });
  const lista = sh("git log --format='C %H' --name-only -- 'docs/data/20*.json'").split('\n');
  const vistos = new Set();
  for (const l of lista) {
    if (l.startsWith('C ')) continue;
    if (!/^docs\/data\/\d{4}-\d{2}-\d{2}\.json$/.test(l) || vistos.has(l)) continue;
    // la última versión puede ser un borrado: buscar la última que existe
    const ultimo = sh(`git log -1 --format=%H --diff-filter=AM -- '${l}'`).trim();
    vistos.add(l);
    if (!ultimo) continue;
    try { desdeArchivoDia(h, JSON.parse(sh(`git show ${ultimo}:${l}`))); } catch (e) { console.warn(l, e.message); }
  }
}

const turnoIdx = (t) => TURNOS.indexOf(t);
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function desdeCiudad(h) {
  const fuente = require('../scripts/fuente.js'); // solo se lee, no se modifica
  // Número de sorteo de partida: el más viejo conocido, guardado en h.ciudad.min, o el ancla del robot.
  h.ciudad = h.ciudad || {};
  let n = (h.ciudad.min || 53227) - 1;
  const limite = new Date(Date.now() - DIAS_ATRAS * 864e5).toISOString().slice(0, 10);
  let pedidos = 0, vacios = 0;
  while (pedidos < MAX_PEDIDOS && n > 0) {
    let r = null;
    try { r = await fuente.resultadosSorteo(n); } catch (e) { console.warn(`sorteo ${n}:`, e.message); vacios++; }
    pedidos++;
    if (r && r.fecha) {
      vacios = 0;
      if (r.fecha < limite) { console.log(`Llegué al límite (${r.fecha}, sorteo ${n}).`); h.ciudad.completo = true; break; }
      if (turnoIdx(r.turno) >= 0) for (const [lot, nums] of Object.entries(r.jurisdicciones || {})) poner(h, r.fecha, r.turno, lot, nums);
      h.ciudad.min = n;
      if (pedidos % 50 === 0) console.log(`  … sorteo ${n} = ${r.fecha} ${r.turno}`);
    } else {
      vacios++;
      h.ciudad.min = n; // número sin datos (ej. sorteo especial): se saltea
    }
    if (vacios >= 25) { console.log(`25 sorteos seguidos sin datos antes del ${n}: corto.`); break; }
    n--;
    await espera(250);
  }
  console.log(`Ciudad: ${pedidos} pedidos, voy por el sorteo ${h.ciudad.min}.`);
}

function guardar(h) {
  const dias = {};
  for (const f of Object.keys(h.dias).sort().reverse()) dias[f] = h.dias[f];
  const limite = new Date(Date.now() - (DIAS_ATRAS + 10) * 864e5).toISOString().slice(0, 10);
  for (const f of Object.keys(dias)) if (f < limite) delete dias[f];
  const salida = { actualizado: new Date().toISOString(), ciudad: h.ciudad || {}, dias };
  fs.writeFileSync(ARCHIVO, JSON.stringify(salida));
  console.log(`historial.json: ${Object.keys(dias).length} días, ${agregados} extractos nuevos.`);
}

(async () => {
  const h = leer();
  desdeArchivos(h);
  if (arg('git', false)) desdeGit(h);
  if (!arg('sin-ciudad', false) && !(h.ciudad && h.ciudad.completo)) {
    try { await desdeCiudad(h); } catch (e) { console.warn('Ciudad falló:', e.message); }
  }
  guardar(h);
})();
