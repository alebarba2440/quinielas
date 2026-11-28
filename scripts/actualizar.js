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

const HORARIOS = { previa: '10:15', primera: '12:00', matutina: '15:00', vespertina: '18:00', nocturna: '21:00' };
const DATA_DIR = path.join(__dirname, '..', 'docs', 'data');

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
  const fechas = fs.readdirSync(DATA_DIR).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map((f) => f.slice(0, 10)).sort().reverse();
  fs.writeFileSync(path.join(DATA_DIR, 'indice.json'), JSON.stringify({ fechas, actualizado: new Date().toISOString() }) + '\n');
}

const completo = (nums) => Array.isArray(nums) && nums.every(Boolean);

let lista = null;
async function pasada(fecha) {
  const ahora = ahoraArgentina();
  const dia = leer(fecha);
  // Turnos que ya deberían haber empezado (con 5 minutos de margen) y que no están completos.
  const pendientes = fuente.TURNOS.filter((t) => {
    if (fecha === ahora.fecha && HORARIOS[t] > sumarMin(ahora.hora, 5)) return false;
    const r = dia.resultados;
    return !Object.keys(fuente.JURISDICCIONES).every((c) => completo(r[fuente.JURISDICCIONES[c]]?.[t]?.numeros));
  });
  if (!pendientes.length) return { cambios: 0, terminado: fecha !== ahora.fecha || ahora.hora > '21:40' };

  if (!lista || pendientes.some((t) => !lista.some((s) => s.fecha === fecha && s.turno === t))) {
    lista = await fuente.listaSorteos();
    console.log(`  la portada lista ${lista.length} sorteos`);
  }
  const numeros = fuente.sorteosDeFecha(lista, fecha);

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
      const previo = dia.resultados[jur]?.[turno]?.numeros;
      if (JSON.stringify(previo) === JSON.stringify(nums)) continue;
      (dia.resultados[jur] ??= {})[turno] = { numeros: nums, actualizado: new Date().toISOString(), sorteo: n };
      cambios++;
      console.log(`  ${jur} ${turno}: ${nums.filter(Boolean).length}/20`);
    }
  }
  if (cambios) { dia.actualizado = new Date().toISOString(); guardar(dia); }
  return { cambios, terminado: false };
}

function sumarMin(hhmm, min) {
  const [h, m] = hhmm.split(':').map(Number);
  const t = h * 60 + m + min;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

function publicar(fecha) {
  try {
    execSync('git add docs/data', { stdio: 'inherit' });
    execSync(`git -c user.name="quinielas-bot" -c user.email="quinielas-bot@users.noreply.github.com" commit -q -m "Resultados ${fecha}"`, { stdio: 'inherit' });
    execSync('git pull -q --rebase && git push -q', { stdio: 'inherit' });
    // Pedirle a GitHub Pages que publique ya (si no hay permiso, Pages igual se actualiza solo).
    if (process.env.GITHUB_REPOSITORY) {
      try { execSync(`gh api -X POST repos/${process.env.GITHUB_REPOSITORY}/pages/builds`, { stdio: 'ignore' }); } catch {}
    }
    console.log('  publicado');
  } catch (e) { console.warn('  no pude publicar:', e.message); }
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
        console.log(`${new Date().toISOString()} ${f}: ${r.cambios} cambios`);
        if (r.cambios && USAR_GIT) publicar(f);
      } catch (e) { console.warn(f, e.message); }
    }
  }

  do {
    const fecha = fechaFija || ahoraArgentina().fecha;
    let res = { cambios: 0, terminado: false };
    try { res = await pasada(fecha); } catch (e) { console.warn(new Date().toISOString(), e.message); }
    console.log(`${new Date().toISOString()} ${fecha}: ${res.cambios} cambios`);
    if (res.cambios && USAR_GIT) publicar(fecha);
    if (!VIGILAR_MIN || res.terminado) break;
    await new Promise((r) => setTimeout(r, INTERVALO_S * 1000));
  } while (Date.now() < fin);
})();
