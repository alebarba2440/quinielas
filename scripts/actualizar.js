#!/usr/bin/env node
// Trae los resultados de la fuente oficial y los guarda en docs/data/AAAA-MM-DD.json
//
// Uso:
//   node scripts/actualizar.js                    una pasada para hoy
//   node scripts/actualizar.js --fecha 2026-11-27 una pasada para esa fecha
//   node scripts/actualizar.js --vigilar 50       repite durante 50 minutos (para los sorteos en vivo)
//   node scripts/actualizar.js --vigilar 50 --git además hace commit y push en cada cambio

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const fuente = require('./fuente');
const oro = require('./fuente-oro');
const iafas = require('./fuente-iafas');
const sandiego = require('./fuente-sandiego');

// Red de seguridad: un error suelto de una fuente (IAFAS, Uruguay, San Diego) no debe apagar el robot.
process.on('unhandledRejection', (e) => console.warn(new Date().toISOString(), 'error suelto (sigo):', e && e.message || e));

const HORARIOS = { previa: '10:15', primera: '12:00', matutina: '15:00', vespertina: '18:00', nocturna: '21:00' };
const DATA_DIR = path.join(__dirname, '..', 'docs', 'data');

// Calendario de excepciones (docs/data/calendario.json): feriados sin sorteo y días con otros
// turnos u horarios (por ejemplo 24 y 31 de diciembre). Se relee en cada vuelta.
function calendario() {
  try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'calendario.json'), 'utf8')); }
  catch { return { sinSorteos: [], especiales: {} }; }
}
// Horarios de los turnos de la quiniela argentina para una fecha: { turno: 'HH:MM' }
function horariosDe(fecha) {
  const c = calendario();
  if ((c.sinSorteos || []).includes(fecha)) return {};
  return (c.especiales && c.especiales[fecha]) || HORARIOS;
}
const turnosDia = (fecha) => fuente.TURNOS.filter((t) => horariosDe(fecha)[t]);

const args = process.argv.slice(2);
const arg = (n, def) => { const i = args.indexOf('--' + n); return i >= 0 ? (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true) : def; };
const VIGILAR_MIN = Number(arg('vigilar', 0));
const INTERVALO_S = Number(arg('intervalo', 20));
const USAR_GIT = !!arg('git', false);

function ahoraArgentina() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}

function leer(fecha) {
  try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, `${fecha}.json`), 'utf8')); }
  catch { return { fecha, resultados: {} }; }
}

function guardar(dia) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(path.join(DATA_DIR, `${dia.fecha}.json`), JSON.stringify(dia) + '\n');
  let fechas = fs.readdirSync(DATA_DIR).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map((f) => f.slice(0, 10)).sort().reverse();
  // Solo se guardan los últimos 4 días con sorteos (hoy y 3 atrás); los más viejos se borran (pedido 30/11)
  fechas.slice(4).forEach((f) => { try { fs.unlinkSync(path.join(DATA_DIR, `${f}.json`)); } catch {} });
  fechas = fechas.slice(0, 4);
  fs.writeFileSync(path.join(DATA_DIR, 'indice.json'), JSON.stringify({ fechas, actualizado: new Date().toISOString() }) + '\n');
}

const completo = (nums) => Array.isArray(nums) && nums.every(Boolean);
// Un turno está listo cuando tiene los 20 números de una fuente oficial (los de San Diego son provisorios).
const oficial = (e) => !!e && !e.provisorio && completo(e.numeros);

let lista = null;
async function pasada(fecha) {
  const ahora = ahoraArgentina();
  const dia = leer(fecha);
  // Turnos que ya deberían haber empezado (con 5 minutos de margen) y que no están completos.
  const hs = horariosDe(fecha);
  const pendientes = turnosDia(fecha).filter((t) => {
    if (fecha === ahora.fecha && hs[t] > sumarMin(ahora.hora, 5)) return false;
    const r = dia.resultados;
    return !Object.keys(fuente.JURISDICCIONES).every((c) => oficial(r[fuente.JURISDICCIONES[c]]?.[t]));
  });
  if (!pendientes.length) return { cambios: 0, terminado: fecha !== ahora.fecha || ahora.hora > '21:40' };

  if (!lista || pendientes.some((t) => !lista.some((s) => s.fecha === fecha && s.turno === t))) {
    lista = await fuente.listaSorteos();
    console.log(`  la portada lista ${lista.length} sorteos`);
  }
  const numeros = fuente.sorteosDeFecha(lista, fecha, turnosDia);

  let cambios = 0;
  for (const turno of pendientes) {
    const n = numeros.get(turno);
    if (!n) { console.log(`  ${turno}: no sé el número de sorteo (lista con ${lista.length} sorteos)`); continue; }
    let r;
    try { r = await fuente.resultadosSorteo(n); } catch (e) { console.warn(`  ${turno} (${n}): ${e.message}`); continue; }
    if (!r) { console.log(`  ${turno} (${n}): la fuente todavía no tiene números`); continue; }
    if (r.fecha && r.fecha !== fecha) { console.warn(`  ${turno} (${n}): la fuente dice fecha ${r.fecha}, lo salteo`); continue; }
    if (r.turno && r.turno !== turno) { console.warn(`  ${turno} (${n}): la fuente dice turno ${r.turno}, lo salteo`); continue; }
    for (const [jur, nums] of Object.entries(r.jurisdicciones)) {
      if (!nums.some(Boolean)) continue;
      const antes = dia.resultados[jur]?.[turno];
      // La fuente oficial manda, pero no borra números que ya trajo otra fuente oficial (IAFAS).
      // Los provisorios de San Diego solo quedan donde la oficial todavía no tiene número.
      const previo = antes?.numeros;
      const mezcla = nums.map((v, i) => v || (previo && previo[i]) || null);
      const provisorio = !!antes?.provisorio && !completo(nums);
      if (JSON.stringify(previo) === JSON.stringify(mezcla) && !!antes?.provisorio === provisorio) continue;
      (dia.resultados[jur] ??= {})[turno] = { numeros: mezcla, actualizado: new Date().toISOString(), sorteo: n, ...(provisorio ? { provisorio: true } : {}) };
      cambios++;
      console.log(`  ${jur} ${turno}: ${mezcla.filter(Boolean).length}/20`);
    }
  }
  if (cambios) { dia.actualizado = new Date().toISOString(); guardar(dia); }
  return { cambios, terminado: false };
}

// Oro (Quiniela de Montevideo): se lee de la página oficial de Uruguay, como mucho una vez por minuto.
// Los sábados la Oro no tiene matutina (el vespertino de Uruguay no se juega ese día).
const turnosOro = (fecha) => Object.keys(oro.HORARIOS_ORO).filter((t) => !(t === 'matutina' && new Date(fecha + 'T12:00:00Z').getUTCDay() === 6));
let oroUltimo = 0;
async function pasadaOro(fecha) {
  const ahora = ahoraArgentina();
  const dia = leer(fecha);
  const pendientes = turnosOro(fecha).filter((t) =>
    !(fecha === ahora.fecha && oro.HORARIOS_ORO[t] > ahora.hora) && !oficial(dia.resultados.oro?.[t]));
  const terminado = !pendientes.length || fecha !== ahora.fecha || ahora.hora > '22:10';
  if (!pendientes.length || Date.now() - oroUltimo < 60000) return { cambios: 0, terminado };
  oroUltimo = Date.now();
  let r;
  try { r = await oro.resultadosOro(fecha); } catch (e) { console.warn(`  oro: ${e.message}`); return { cambios: 0, terminado }; }
  let cambios = 0;
  for (const t of pendientes) {
    const nums = r[t];
    if (!nums) { console.log(`  oro ${t}: todavía no está en la página de Uruguay`); continue; }
    const antes = dia.resultados.oro?.[t];
    const previo = antes?.numeros;
    const provisorio = !!antes?.provisorio && !completo(nums);
    const mezcla = provisorio ? nums.map((v, i) => v || previo[i] || null) : nums;
    if (JSON.stringify(previo) === JSON.stringify(mezcla) && !!antes?.provisorio === provisorio) continue;
    (dia.resultados.oro ??= {})[t] = { numeros: mezcla, actualizado: new Date().toISOString(), ...(provisorio ? { provisorio: true } : {}) };
    cambios++;
    console.log(`  oro ${t}: ${nums.filter(Boolean).length}/20`);
  }
  if (cambios) { dia.actualizado = new Date().toISOString(); guardar(dia); }
  return { cambios, terminado };
}

// IAFAS (Entre Ríos): publica los extractos de todas las loterías antes que la Ciudad.
// Se lee como mucho una vez cada 40 segundos y solo completa lo que falta.
let iafasUltimo = 0;
async function pasadaIafas(fecha) {
  const ahora = ahoraArgentina();
  const dia = leer(fecha);
  const turnosDe = (jur) => (jur === 'oro' ? turnosOro(fecha) : turnosDia(fecha));
  const hs = horariosDe(fecha);
  const empezo = (t, jur) => !(fecha === ahora.fecha && (jur === 'oro' ? oro.HORARIOS_ORO[t] : hs[t]) > sumarMin(ahora.hora, 1));
  const jurs = Object.values(iafas.LOTERIAS);
  const pendiente = jurs.some((j) => turnosDe(j).some((t) => empezo(t, j) && !oficial(dia.resultados[j]?.[t])));
  const terminado = !pendiente || fecha !== ahora.fecha || ahora.hora > '22:10';
  if (!pendiente || fecha !== ahora.fecha || Date.now() - iafasUltimo < 40000) return { cambios: 0, terminado };
  iafasUltimo = Date.now();
  let todo;
  try { todo = await iafas.resultadosIafas(); } catch (e) { console.warn(`  iafas: ${e.message}`); return { cambios: 0, terminado }; }
  const r = todo[fecha] || {};
  let cambios = 0;
  for (const [jur, turnos] of Object.entries(r)) {
    for (const [t, nums] of Object.entries(turnos)) {
      if (!turnosDe(jur).includes(t) || !empezo(t, jur)) continue;
      const antes = dia.resultados[jur]?.[t] || {};
      const previo = antes.numeros || Array(20).fill(null);
      // Sobre números oficiales solo completa huecos; sobre provisorios de San Diego, IAFAS manda.
      const mezcla = antes.provisorio ? previo.map((v, i) => nums[i] || v || null) : previo.map((v, i) => v || nums[i] || null);
      const provisorio = !!antes.provisorio && !completo(nums);
      if (JSON.stringify(mezcla) === JSON.stringify(previo) && !!antes.provisorio === provisorio) continue;
      const { provisorio: _p, ...resto } = antes;
      (dia.resultados[jur] ??= {})[t] = { ...resto, numeros: mezcla, actualizado: new Date().toISOString(), fuente: antes.provisorio ? 'iafas' : (antes.fuente || 'iafas'), ...(provisorio ? { provisorio: true } : {}) };
      cambios++;
      console.log(`  iafas ${jur} ${t}: ${mezcla.filter(Boolean).length}/20`);
    }
  }
  if (cambios) { dia.actualizado = new Date().toISOString(); guardar(dia); }
  return { cambios, terminado };
}

// San Diego: números PROVISORIOS mientras se sortea (los cargan a mano, de a poco).
// Solo para hoy, solo en turnos sin extracto oficial completo, y se lee como mucho una vez cada 20 segundos.
let sdUltimo = 0;
async function pasadaSanDiego(fecha) {
  const ahora = ahoraArgentina();
  if (fecha !== ahora.fecha || Date.now() - sdUltimo < 20000) return { cambios: 0, terminado: true };
  const turnosDe = (jur) => (jur === 'oro' ? turnosOro(fecha) : turnosDia(fecha));
  const dia = leer(fecha);
  // Turnos empezados hace menos de 90 minutos (para Oro, con sus propios horarios)
  const hs = horariosDe(fecha);
  const hora = (t) => hs[t] || oro.HORARIOS_ORO[t];
  const vigentes = fuente.TURNOS.filter((t) => hora(t) && hora(t) <= ahora.hora && sumarMin(hora(t), 90) > ahora.hora);
  const jurs = ['ciudad', 'provincia', 'santafe', 'cordoba', 'entrerios', 'oro'];
  if (!vigentes.some((t) => jurs.some((j) => turnosDe(j).includes(t) && !oficial(dia.resultados[j]?.[t])))) return { cambios: 0, terminado: true };
  sdUltimo = Date.now();
  let todo;
  try { todo = await sandiego.resultadosSanDiego(); } catch (e) { console.warn(`  san diego: ${e.message}`); return { cambios: 0, terminado: true }; }
  let cambios = 0;
  for (const t of vigentes) {
    for (const [jur, nums] of Object.entries(todo[fecha]?.[t] || {})) {
      if (!turnosDe(jur).includes(t)) continue;
      const antes = dia.resultados[jur]?.[t];
      if (antes && !antes.provisorio) {
        // Ya hay números oficiales: no se tocan.
        continue;
      }
      if (antes && JSON.stringify(antes.numeros) === JSON.stringify(nums)) continue;
      (dia.resultados[jur] ??= {})[t] = { numeros: nums, actualizado: new Date().toISOString(), provisorio: true, fuente: 'sandiego' };
      cambios++;
      console.log(`  san diego ${jur} ${t}: ${nums.filter(Boolean).length}/20 (provisorio)`);
    }
  }
  if (cambios) { dia.actualizado = new Date().toISOString(); guardar(dia); }
  return { cambios, terminado: true };
}

function sumarMin(hhmm, min) {
  const [h, m] = hhmm.split(':').map(Number);
  const t = h * 60 + m + min;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

// Identidad del robot para git: la necesita también el "pull --rebase" (si alguien subió algo
// mientras el robot corría, el rebase crea commits y sin identidad falla; pasó el 30/11).
const GIT_ENV = { ...process.env, GIT_AUTHOR_NAME: 'quinielas-bot', GIT_AUTHOR_EMAIL: 'quinielas-bot@users.noreply.github.com', GIT_COMMITTER_NAME: 'quinielas-bot', GIT_COMMITTER_EMAIL: 'quinielas-bot@users.noreply.github.com' };
let publicarPendiente = false; // si falló una publicación, se reintenta en la próxima vuelta

// GitHub Pages tarda ~45 s en publicar y cada push nuevo cancela la publicación anterior:
// con un push cada 20 s no llegaba a publicarse nada durante el sorteo (1/12). Se sube como mucho cada 70 s.
const PUBLICAR_CADA_MS = 70000;
let ultimaPublicacion = 0;
function publicar(fecha, forzar) {
  if (!forzar && Date.now() - ultimaPublicacion < PUBLICAR_CADA_MS) { publicarPendiente = true; return; }
  ultimaPublicacion = Date.now();
  const git = (c) => execSync(c, { stdio: 'inherit', env: GIT_ENV });
  try {
    git('git add docs/data');
    try { git(`git commit -q -m "Resultados ${fecha}"`); } catch (e) { /* nada nuevo para commitear (reintento) */ }
    let ok = false;
    for (let i = 0; i < 3 && !ok; i++) {
      try { git('git pull -q --rebase && git push -q'); ok = true; } catch (e) { console.warn(`  no pude subir (intento ${i + 1}):`, e.message); }
    }
    if (!ok) throw new Error('git push falló 3 veces');
    publicarPendiente = false;
    console.log('  publicado');
  } catch (e) { publicarPendiente = true; console.warn('  no pude publicar:', e.message); }
}

// Estado del robot para el punto de la web (verde activo, amarillo pausado, rojo apagado), pedido 1/12.
// docs/data/estado.json: { estado: 'activo'|'pausado', latido, latidoMs, hasta?, hastaMs? }
const LATIDO_MS = 10 * 60000;
let ultimoLatido = 0;
function escribirEstado(estado, hastaMs) {
  const ahora = Date.now();
  const e = { estado, latido: new Date(ahora).toISOString(), latidoMs: ahora };
  if (hastaMs) { e.hasta = new Date(hastaMs).toISOString(); e.hastaMs = hastaMs; }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(path.join(DATA_DIR, 'estado.json'), JSON.stringify(e) + '\n');
  ultimoLatido = ahora;
}
// Próximo arranque del robot: lunes a sábado 9:50 de Argentina (12:50 UTC)
function proximoArranque() {
  let d = new Date();
  for (let i = 0; i < 8; i++) {
    const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12, 50);
    const dia = new Date(t - 3 * 3600000).getUTCDay();
    if (t > Date.now() && dia !== 0) return t;
    d = new Date(d.getTime() + 86400000);
  }
  return Date.now() + 86400000;
}

// Días anteriores (sin domingos), para que la web siempre tenga los últimos resultados.
function diasAnteriores(fecha, n) {
  const out = [];
  let d = new Date(fecha + 'T12:00:00Z');
  while (out.length < n) {
    d = new Date(d.getTime() - 86400000);
    if (d.getUTCDay() !== 0) out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

(async () => {
  const fechaFija = arg('fecha', null);
  const fin = Date.now() + VIGILAR_MIN * 60000;

  if (!fechaFija) {
    const DIAS_ATRAS = Number(arg('dias-atras', 2));
    for (const f of diasAnteriores(ahoraArgentina().fecha, DIAS_ATRAS)) {
      try {
        const r = await pasada(f);
        oroUltimo = 0;
        const ro = await pasadaOro(f);
        console.log(`${new Date().toISOString()} ${f}: ${r.cambios + ro.cambios} cambios`);
        if ((r.cambios || ro.cambios) && USAR_GIT) publicar(f);
      } catch (e) { console.warn(f, e.message); }
    }
  }

  do {
    const fecha = fechaFija || ahoraArgentina().fecha;
    let res = { cambios: 0, terminado: false };
    try { res = await pasada(fecha); } catch (e) { console.warn(new Date().toISOString(), e.message); }
    let resOro = { cambios: 0, terminado: true };
    try { resOro = await pasadaOro(fecha); } catch (e) { console.warn(new Date().toISOString(), 'oro', e.message); }
    let resIafas = { cambios: 0, terminado: true };
    try { resIafas = await pasadaIafas(fecha); } catch (e) { console.warn(new Date().toISOString(), 'iafas', e.message); }
    let resSD = { cambios: 0 };
    try { resSD = await pasadaSanDiego(fecha); } catch (e) { console.warn(new Date().toISOString(), 'san diego', e.message); }
    console.log(`${new Date().toISOString()} ${fecha}: ${res.cambios + resOro.cambios + resIafas.cambios + resSD.cambios} cambios`);
    if (!fechaFija && Date.now() - ultimoLatido >= LATIDO_MS) { escribirEstado('activo'); publicarPendiente = true; }
    if ((res.cambios || resOro.cambios || resIafas.cambios || resSD.cambios || publicarPendiente) && USAR_GIT) publicar(fecha);
    if (!VIGILAR_MIN || (res.terminado && resOro.terminado && resIafas.terminado)) break;
    await new Promise((r) => setTimeout(r, INTERVALO_S * 1000));
  } while (Date.now() < fin);
  // Fin del día de sorteos (22:15): queda en pausa hasta el próximo arranque
  if (!fechaFija && ahoraArgentina().hora >= '22:10') { escribirEstado('pausado', proximoArranque()); publicarPendiente = true; }
  if (publicarPendiente && USAR_GIT) publicar(fechaFija || ahoraArgentina().fecha, true);
  await iafas.cerrarNavegador();
})();
