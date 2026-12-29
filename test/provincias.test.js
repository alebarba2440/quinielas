const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { parsearBuenosAires, parsearCordoba, parsearSantaFe } = require('../scripts/fuente-provincias');

const sf = fs.readFileSync(path.join(__dirname, 'fixtures', 'santafe-matutina.html'), 'utf8');

test('Santa Fe: lee las seis loterías del extracto', () => {
  const r = parsearSantaFe(sf, '2026-12-29');
  assert.deepEqual(Object.keys(r).sort(), ['ciudad', 'cordoba', 'entrerios', 'oro', 'provincia', 'santafe']);
  assert.equal(r.ciudad[0], '3572');
  assert.equal(r.provincia[19], '2072');
  assert.equal(r.santafe[0], '6887');
  assert.equal(r.oro[0], '496');
  assert.equal(r.oro[19], '017');
  assert.equal(r.entrerios[19], '8131');
  assert.equal(r.cordoba[0], '7456');
});

test('Santa Fe: si la página sigue en otra fecha no devuelve nada', () => {
  assert.deepEqual(parsearSantaFe(sf, '2026-12-30'), {});
  assert.deepEqual(parsearSantaFe(sf, '2026-11-29'), {});
});

const N = (b) => Array.from({ length: 20 }, (_, i) => String(b + i).padStart(4, '0'));
const bloque = (nombre, fecha, nums) => `<div class="sorteo"><h3>Quiniela ${nombre}<i class="x"></i></h3><p class="fechaSorteo">${fecha}</p><p class="nSorteo">Sorteo N°1</p>`
  + nums.map((n, i) => `<div class="">\n <span>${String(i + 1).padStart(2, '0')}</span>\n <span>${n}</span>\n</div>`).join('') + '</div>';

test('Buenos Aires: turno publicado, sin publicar, incompleto y de otra fecha', () => {
  const html = bloque('La Previa', '29/12/2026', N(100)) + bloque('El Primero', '28/12/2026', N(200))
    + bloque('Matutina', '29/12/2026', [...N(300).slice(0, 19), '----']) + bloque('Vespertina', '29/12/2026', Array(20).fill('----'));
  assert.deepEqual(parsearBuenosAires(html, '2026-12-29', 'previa'), { provincia: N(100) });
  assert.deepEqual(parsearBuenosAires(html, '2026-12-29', 'primera'), {});
  assert.deepEqual(parsearBuenosAires(html, '2026-12-29', 'matutina'), {});
  assert.deepEqual(parsearBuenosAires(html, '2026-12-29', 'vespertina'), {});
  assert.deepEqual(parsearBuenosAires(html, '2026-12-29', 'nocturna'), {});
});

test('Córdoba: lee sus loterías y controla fecha y turno', () => {
  const lot = (nombre, b) => ({ nombre, numeros: N(b).map((numero, i) => ({ posicion: i + 1, numero })) });
  const j = { data: { fecha_sorteo: '2026-12-29', tipo_juego: 'vespertino', resultado: [lot('LOTBA', 100), lot('BUENOS  AIRES', 200), lot('CORDOBA', 300), { nombre: 'SANTA FE', numeros: [] }] } };
  assert.deepEqual(parsearCordoba(j, '2026-12-29', 'vespertina'), { ciudad: N(100), provincia: N(200), cordoba: N(300) });
  assert.deepEqual(parsearCordoba(j, '2026-12-29', 'nocturna'), {});
  assert.deepEqual(parsearCordoba(j, '2026-12-28', 'vespertina'), {});
});
