const test = require('node:test');
const assert = require('node:assert');
const { parsearTelekino, parsearLoto5, parsearCordoba } = require('../otros/fuente-otros.js');

// Recortes de lo que devolvieron las páginas oficiales el 30/12/2026
const dos = (n) => String(n).padStart(2, '0');
const TK = [1, 2, 3, 6, 7, 8, 10, 11, 12, 13, 14, 16, 17, 21, 24], RK = [5, 6, 7, 9, 11, 12, 13, 14, 15, 17, 18, 20, 21, 23, 24];
const fila = (a, g, p) => `<tr b-x><td class="tdCategoria" b-x>${a} ACIERTOS</td><td class="text-right" b-x>${g}</td><td class="text-right" b-x>$ ${p}</td></tr>`;
const TELEKINO = `<body><!--Blazor:{"a":"15 ACIERTOS"}--><select><option value="2460" selected>2460 /27-12-26/ ROSA </option><option value="2459">2459 /20-12-26/ AZUL </option></select>
<strong class="fontSize2" b-a58pmfhdid>2460</strong><strong class="fontSize2" b-qih81cmts1>27/12/2026</strong>
${TK.map((n) => `<div class="numTelekino682" b-o><br b-o> <strong class="tamNumTelekino2" b-o>${dos(n)}</strong></div>`).join(' ')}
<strong b-y>PREMIO VACANTE</strong><table><tr><th>CATEGORÍA</th><th>N° DE GANADORES</th><th>PREMIO $ C/U</th></tr>${fila(15, 'VACANTE', '1.300.660.624')}${fila(14, '14', '1.256.123')}${fila(13, '604', '87.885')}${fila(12, '7.258', '25.081')}</table>
${RK.map((n) => `<div class="numRekino682" b-8><strong class="fontSizeRekino2" b-8>${dos(n)}</strong></div>`).join(' ')}
<table>${fila(14, '18', '361.846')}</table><strong>PREMIO REKINO</strong>
<p>PREMIOS CON EL N° DE CARTÓN</p><p>UN PREMIO DE $ 4.000.000 PARA C/U - TOTAL 5</p><td>N° DE CARTÓN</td><td>VENDIDO EN</td><td>66.418</td><td>BUENOS AIRES</td><td>105.540</td><td>BUENOS AIRES</td>
<p>CADUCIDAD</p><b>18</b><b>01</b><b>2027</b><p>TOTAL DE GANADORES</p>7894 <p>PRÓXIMO SORTEO</p> NÚMERO <b>2461</b> FECHA <b>03</b> <b>01</b> <b>2027</b> COLOR DE CARTÓN CELESTE</body>`;

test('Telekino y Rekino', () => {
  const d = parsearTelekino(TELEKINO);
  assert.strictEqual(d.sorteo, 2460); assert.strictEqual(d.fecha, '2026-12-27');
  assert.deepStrictEqual(d.telekino.numeros, TK); assert.deepStrictEqual(d.rekino.numeros, RK);
  assert.deepStrictEqual(d.telekino.premios.map((p) => [p.aciertos, p.ganadores, p.premio]), [[15, 0, 1300660624], [14, 14, 1256123], [13, 604, 87885], [12, 7258, 25081]]);
  assert.deepStrictEqual(d.rekino.premios, [{ aciertos: 14, ganadores: 18, premio: 361846 }]);
  assert.deepStrictEqual(d.cartones, { premio: 4000000, numeros: [66418, 105540] });
  assert.strictEqual(d.caducidad, '2027-01-18');
  assert.deepStrictEqual(d.proximo, { sorteo: 2461, fecha: '2027-01-03', hora: null });
  assert.throws(() => parsearTelekino(TELEKINO.replace('tamNumTelekino2" b-o>24<', 'tamNumTelekino2" b-o><')), /raros/);
});

const LOTO5 = 'window.RESULTADOS_DATA = [{"sorteo":1476,"fecha":"26\\/12\\/2026","numeros_juegos":{"Tradicional":["07","11","22","33","36"]},"letras":null}];window.PREMIOS_DATA = [{"sorteo":1475,"fecha":"19\\/12\\/2026","numeros_juegos":{"Tradicional":["00","02","03","20","33"]},"juegos":[{"niveles":[{"aciertos":3,"label":"5 Aciertos","pozo":50000000,"ganadores":0,"premio_unid":0}]}]},{"sorteo":1476,"fecha":"26\\/12\\/2026","pozoEstimado":50000000,"numeros_juegos":{"Tradicional":["07","11","22","33","36"]},"asegurado":50000000,"juegos":[{"codigo":"0005","juego":"Tradicional","modalidad":"GEN","niveles":[{"aciertos":3,"label":"5 Aciertos","pozo":50000000,"ganadores":1,"premio_unid":50000000},{"aciertos":2,"label":"4 Aciertos","pozo":4445280,"ganadores":44,"premio_unid":101029.09090909091},{"aciertos":1,"label":"3 Aciertos","pozo":4223016,"ganadores":777,"premio_unid":5435.027027027027}]}],"archivos":{"extracto":"export\\/descargaExtracto.php?sorteo=1476.pdf"}}];window.POZO_ULTIMO_SORTEO = 50000000;';
test('Loto 5', () => {
  const l = parsearLoto5(LOTO5), d = l[1];
  assert.deepStrictEqual(l.map((s) => s.sorteo), [1475, 1476]);
  assert.deepStrictEqual(l[0].premios, [{ aciertos: 5, ganadores: 0, premio: 50000000 }]);
  assert.deepStrictEqual(d.numeros, [7, 11, 22, 33, 36]);
  assert.deepStrictEqual(d.premios[1], { aciertos: 4, ganadores: 44, premio: 101029.09 });
  assert.deepStrictEqual(d.proximo, { sorteo: 1477, fecha: '2027-01-02', hora: '22:30', pozo: 50000000 });
  assert.throws(() => parsearLoto5('window.RESULTADOS_DATA = [];window.PREMIOS_DATA = [];window.POZO_ULTIMO_SORTEO = 1;'), /ningún sorteo/);
});

const N = '37674-07187-48108-45205-18612-41588-30613-46265-11156-15776-01007-03752-32416-30130-45728-11036-34110-31448-20480-27710'.split('-');
const M = [10000000, 1000000, 500000, 300000, 200000, 150000, 150000, 150000, 150000, 150000].concat(Array(10).fill(100000));
const CBA = { data: { sorteo: 5314, tipo: 'ordinaria', fecha_sorteo: '2026-12-23', hora_sorteo: '21:00', fecha_prescripcion: '22/01/2027', proximo_sorteo: { sorteo: 5315, fecha_sorteo: '30/12/2026' },
  premios: N.map((n, i) => ({ premio: i + 1, numero: n, monto: M[i] })), progresion: 11,
  terminaciones: [['7674', 100000], ['674', 30000], ['74', 5000], ['4', 1200], ['87', 1200], ['08', 1200]].map((t, i) => ({ posicion: i + 1, numero: t[0], monto: t[1] })) } };
test('Billete de Córdoba', () => {
  const d = parsearCordoba(JSON.stringify(CBA));
  assert.deepStrictEqual(d.premios[1], { ubicacion: 2, numero: '07187', premio: 1000000 });
  assert.strictEqual(d.caducidad, '2027-01-22'); assert.strictEqual(d.terminaciones.length, 6);
  assert.deepStrictEqual(d.proximo, { sorteo: 5315, fecha: '2026-12-30', hora: null });
  const g = JSON.parse(JSON.stringify(CBA)); g.data.sorteo = 5315; g.data.premios[0].monto = 500000;
  assert.strictEqual(parsearCordoba(JSON.stringify(g)).premios[0].dolares, true);
  g.data.premios.pop();
  assert.throws(() => parsearCordoba(JSON.stringify(g)), /20 premios/);
});
module.exports = { TELEKINO, LOTO5, CBA };
