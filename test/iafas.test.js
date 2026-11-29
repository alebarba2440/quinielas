const test = require('node:test');
const assert = require('node:assert');
const { parsearIafas } = require('../scripts/fuente-iafas');

const fila = (NroLoteria, Modalidad, Ubicacion, Valor, f = '28/11/2026') => ({ NroLoteria, Modalidad, Ubicacion, Valor, FechaSorteoSTR: f });

test('arma los 20 números por lotería y turno', () => {
  const filas = [
    fila(1, 'Tómbola Nocturna', 1, 2012), fila(1, 'Tómbola Nocturna', 3, 80),
    fila(5, 'Tómbola Nocturna', 1, 1202), fila(6, 'Tómbola La Previa', 20, 8237),
    fila(2, 'Tómbola El Primero', 1, 7656), fila(3, 'Tómbola Vespertina', 2, 6357),
    fila(4, 'Tómbola Nocturna', 1, 710), fila(4, 'Tómbola Nocturna', 11, 67),
    fila(5, 'Poceada Federal', 1, 12), fila(1, 'Tómbola La Turista', 1, 8566, '27/11/2026'),
    fila(8, 'Tómbola Nocturna', 1, 1111), fila(1, 'Tómbola Matutina', 21, 1),
    { ...fila(4, 'Tómbola Nocturna', 2, 2850), Cifras: 3 },
  ];
  const r = parsearIafas(filas)['2026-11-28'];
  assert.strictEqual(r.entrerios.nocturna[0], '2012');
  assert.strictEqual(r.entrerios.nocturna[2], '0080');
  assert.strictEqual(r.entrerios.nocturna[1], null);
  assert.strictEqual(r.santafe.nocturna[0], '1202');
  assert.strictEqual(r.cordoba.previa[19], '8237');
  assert.strictEqual(r.ciudad.primera[0], '7656');
  assert.strictEqual(r.provincia.vespertina[1], '6357');
  assert.strictEqual(r.oro.nocturna[0], '710');
  assert.strictEqual(r.oro.nocturna[10], '067');
  assert.strictEqual(r.oro.nocturna[1], '850');
  assert.ok(!r.santafe.previa && !r.entrerios.matutina);
  assert.strictEqual(parsearIafas(filas)['2026-11-27'], undefined);
});

test('tolera respuestas vacías o raras', () => {
  assert.deepStrictEqual(parsearIafas(null), {});
  assert.deepStrictEqual(parsearIafas([{}]), {});
});
