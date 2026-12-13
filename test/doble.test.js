const test = require('node:test');
const assert = require('node:assert');
const { parsearExtracto, buscarNotas, buscarPdf } = require('../doble/fuente-doble.js');

const EXTRACTO = `Doble Chance
Concurso Nro. 1000
12/12/2026
Ticket con premio
$ 500.000
Fecha de prescripción: 28/12/2026
Ganador el ticket con secuencia 210039383 del sorteo 12944
de Quiniela Nocturna del 12/12/2026
Quiniela Nocturna
Lotería de Santa Fe
Ag. 09271-018
B. CENTENARIO M 6 L 8 Y 9
SANTA FE, SANTA FE
Nro. Ub. Ext. Valor
Sec.: 210039383
Prescribe: 28.12.2026`;

test('lee el extracto de la Doble Chance', () => {
  const d = parsearExtracto(EXTRACTO);
  assert.strictEqual(d.concurso, 1000);
  assert.strictEqual(d.fecha, '2026-12-12');
  assert.strictEqual(d.premio, 500000);
  assert.strictEqual(d.ticket, '210039383');
  assert.strictEqual(d.turno, 'Nocturna');
  assert.strictEqual(d.agencia, '09271-018');
  assert.strictEqual(d.localidad, 'Santa Fe, Santa Fe');
  assert.strictEqual(d.prescribe, '2026-12-28');
});

test('encuentra las notas y el PDF', () => {
  const n = buscarNotas('<a href="https://pac.loteriasantafe.gov.ar/doble-chance-0831_26-05-2026/">a</a><a href="https://pac.loteriasantafe.gov.ar/doble-chance-1000-12-12-2026/">b</a>');
  assert.deepStrictEqual(n.map((x) => x.concurso), [1000, 831]);
  assert.strictEqual(buscarPdf('<a href="https://pac.loteriasantafe.gov.ar/wp-content/uploads/2026/12/EXTRACTO_QE01000_12_12_2026_22_10_13.pdf">x</a>'),
    'https://pac.loteriasantafe.gov.ar/wp-content/uploads/2026/12/EXTRACTO_QE01000_12_12_2026_22_10_13.pdf');
});
