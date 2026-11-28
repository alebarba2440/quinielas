// node --test test/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const f = require('../scripts/fuente');
const fx = (n) => fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8');

test('lee la lista de sorteos de la página principal', () => {
  const l = f.parsearListaSorteos(fx('home.html'));
  assert.deepStrictEqual(l.at(-1), { numero: 53225, fecha: '2026-11-27', turno: 'vespertina' });
  assert.strictEqual(l.find((s) => s.numero === 53222).turno, 'previa');
});

test('estima los números de sorteos todavía no listados (saltea domingo)', () => {
  const l = f.parsearListaSorteos(fx('home.html'));
  assert.strictEqual(f.sorteosDeFecha(l, '2026-11-27').get('nocturna'), 53226);
  const sab = f.sorteosDeFecha(l, '2026-11-28');
  assert.strictEqual(sab.get('previa'), 53227);
  assert.strictEqual(sab.get('nocturna'), 53231);
  assert.strictEqual(f.sorteosDeFecha(l, '2026-11-30').get('previa'), 53232); // lunes
});

test('lee los 20 números de cada jurisdicción', () => {
  const r = f.parsearResultados(fx('resultados-53225.js'));
  assert.strictEqual(r.fecha, '2026-11-27');
  assert.strictEqual(r.turno, 'vespertina');
  assert.deepStrictEqual(Object.keys(r.jurisdicciones).sort(), ['ciudad', 'cordoba', 'entrerios', 'mendoza', 'provincia', 'santafe']);
  assert.strictEqual(r.jurisdicciones.ciudad[0], '7878');
  assert.strictEqual(r.jurisdicciones.mendoza[19], '7557');
});

test('sorteo en curso: posiciones vacías quedan en null', () => {
  const js = fx('resultados-53225.js').replace(/"val": "2762"/, '"val": ""').replace(/"val": "1795"/, '"val": null');
  const r = f.parsearResultados(js);
  assert.strictEqual(r.jurisdicciones.ciudad[1], null);
  assert.strictEqual(r.jurisdicciones.ciudad[19], null);
  assert.strictEqual(r.jurisdicciones.ciudad[0], '7878');
});
