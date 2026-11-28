// Servidor de Quinielas en vivo.
// Sin dependencias: usa solo módulos de Node (>= 18).
//
//  GET  /api/config              -> jurisdicciones y sorteos
//  GET  /api/resultados?fecha=   -> resultados del día (por defecto hoy, hora Argentina)
//  GET  /api/stream              -> Server-Sent Events: cada número nuevo llega al instante
//  POST /api/admin/numero        -> carga/borra un número   (requiere ADMIN_PASSWORD)
//  POST /api/admin/sorteo        -> carga los 20 de un sorteo (requiere ADMIN_PASSWORD)

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'cambiame';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const PUBLIC_DIR = path.join(__dirname, 'public');

const JURISDICCIONES = [
  { id: 'ciudad', nombre: 'Ciudad' },
  { id: 'provincia', nombre: 'Buenos Aires' },
  { id: 'santafe', nombre: 'Santa Fe' },
  { id: 'cordoba', nombre: 'Córdoba' },
  { id: 'entrerios', nombre: 'Entre Ríos' },
  { id: 'mendoza', nombre: 'Mendoza' },
  { id: 'montevideo', nombre: 'Montevideo' },
];

const SORTEOS = [
  { id: 'previa', nombre: 'La Previa', hora: '10:15' },
  { id: 'primera', nombre: 'La Primera', hora: '12:00' },
  { id: 'matutina', nombre: 'Matutina', hora: '15:00' },
  { id: 'vespertina', nombre: 'Vespertina', hora: '18:00' },
  { id: 'nocturna', nombre: 'Nocturna', hora: '21:00' },
];

const JUR_IDS = new Set(JURISDICCIONES.map((j) => j.id));
const SORTEO_IDS = new Set(SORTEOS.map((s) => s.id));

if (ADMIN_PASSWORD === 'cambiame') {
  console.warn('[aviso] ADMIN_PASSWORD no está definida. Usando "cambiame". Definila antes de publicar.');
}

fs.mkdirSync(DATA_DIR, { recursive: true });

// ---------- Fechas (zona horaria de Argentina) ----------
function hoyArgentina() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;

// ---------- Almacenamiento (un JSON por día) ----------
const cache = new Map();
function archivo(fecha) { return path.join(DATA_DIR, `${fecha}.json`); }

function leerDia(fecha) {
  if (cache.has(fecha)) return cache.get(fecha);
  let dia = {};
  try { dia = JSON.parse(fs.readFileSync(archivo(fecha), 'utf8')); } catch { /* día vacío */ }
  cache.set(fecha, dia);
  return dia;
}

function guardarDia(fecha, dia) {
  cache.set(fecha, dia);
  const tmp = archivo(fecha) + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(dia));
  fs.renameSync(tmp, archivo(fecha));
}

function obtenerSorteo(dia, jur, sorteo) {
  dia[jur] ??= {};
  dia[jur][sorteo] ??= { numeros: Array(20).fill(null), actualizado: null };
  return dia[jur][sorteo];
}

// ---------- Clientes en vivo (SSE) ----------
const clientes = new Set();
function emitir(evento, datos) {
  const msg = `event: ${evento}\ndata: ${JSON.stringify(datos)}\n\n`;
  for (const res of clientes) res.write(msg);
}
setInterval(() => { for (const res of clientes) res.write(': ping\n\n'); }, 25000);

// ---------- Utilidades HTTP ----------
function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function leerBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e5) req.destroy(); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

function autorizado(req) {
  const h = req.headers.authorization || '';
  const pass = h.startsWith('Bearer ') ? h.slice(7) : '';
  const a = Buffer.from(pass);
  const b = Buffer.from(ADMIN_PASSWORD);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function validarNumero(n) {
  if (n === null || n === '') return null;
  const s = String(n).trim();
  if (!/^\d{1,4}$/.test(s)) throw new Error('El número debe tener hasta 4 dígitos');
  return s.padStart(4, '0');
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon',
};

function servirEstatico(req, res, pathname) {
  if (pathname === '/') pathname = '/index.html';
  if (pathname === '/admin') pathname = '/admin.html';
  const ruta = path.normalize(path.join(PUBLIC_DIR, pathname));
  if (!ruta.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
  fs.readFile(ruta, (err, buf) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('No encontrado'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(ruta)] || 'application/octet-stream' });
    res.end(buf);
  });
}

// ---------- Rutas ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;

  try {
    if (req.method === 'GET' && p === '/api/config') {
      return json(res, 200, { jurisdicciones: JURISDICCIONES, sorteos: SORTEOS, hoy: hoyArgentina() });
    }

    if (req.method === 'GET' && p === '/api/resultados') {
      const fecha = url.searchParams.get('fecha') || hoyArgentina();
      if (!FECHA_RE.test(fecha)) return json(res, 400, { error: 'Fecha inválida' });
      return json(res, 200, { fecha, resultados: leerDia(fecha) });
    }

    if (req.method === 'GET' && p === '/api/stream') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write('retry: 3000\n\n');
      clientes.add(res);
      req.on('close', () => clientes.delete(res));
      return;
    }

    if (req.method === 'POST' && p.startsWith('/api/admin/')) {
      if (!autorizado(req)) return json(res, 401, { error: 'Clave incorrecta' });
      const body = await leerBody(req);
      const fecha = body.fecha || hoyArgentina();
      const { jurisdiccion, sorteo } = body;
      if (!FECHA_RE.test(fecha) || !JUR_IDS.has(jurisdiccion) || !SORTEO_IDS.has(sorteo)) {
        return json(res, 400, { error: 'Fecha, jurisdicción o sorteo inválido' });
      }
      const dia = leerDia(fecha);
      const s = obtenerSorteo(dia, jurisdiccion, sorteo);


      if (p === '/api/admin/numero') {
        const pos = Number(body.posicion);
        if (!Number.isInteger(pos) || pos < 1 || pos > 20) return json(res, 400, { error: 'Posición 1 a 20' });
        s.numeros[pos - 1] = validarNumero(body.numero);
        s.actualizado = new Date().toISOString();
        guardarDia(fecha, dia);
        emitir('numero', { fecha, jurisdiccion, sorteo, posicion: pos, numero: s.numeros[pos - 1], actualizado: s.actualizado });
        return json(res, 200, { ok: true, sorteo: s });
      }

      if (p === '/api/admin/sorteo') {
        if (!Array.isArray(body.numeros) || body.numeros.length !== 20) return json(res, 400, { error: 'Se esperan 20 números' });
        s.numeros = body.numeros.map(validarNumero);
        s.actualizado = new Date().toISOString();
        guardarDia(fecha, dia);
        emitir('sorteo', { fecha, jurisdiccion, sorteo, ...s });
        return json(res, 200, { ok: true, sorteo: s });
      }
    }

    if (req.method === 'GET' && p === '/api/admin/ping') return json(res, autorizado(req) ? 200 : 401, {});

    if (req.method === 'GET') return servirEstatico(req, res, p);
    json(res, 404, { error: 'No encontrado' });
  } catch (e) {
    json(res, 400, { error: e.message || 'Error' });
  }
});

server.listen(PORT, () => console.log(`Quinielas en vivo escuchando en http://localhost:${PORT}`));
