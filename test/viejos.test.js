const test = require('node:test');
const assert = require('node:assert');
const { parsear } = require('../historial/viejos.js');

const NOC = '6794 9797 1014 5997 2161 3759 6250 4935 1699 0258 1829 6836 7394 5518 9894 5862 1543 9058 1968 9142'.split(' ');
const VES = '8779 9638 0662 0046 8836 7695 4465 9058 8690 4480 3468 8274 6688 1570 5960 0214 0237 5821 6702 6224'.split(' ');
const fila = (n, i) => `<tr><td>${i + 1}</td><td>${n}</td></tr>`;
const dosCol = (n) => n.slice(0, 10).map((x, i) => `<tr><td>${i + 1}</td><td>${x}</td><td>${i + 11}</td><td>${n[i + 10]}</td></tr>`).join('');

test('una tabla por turno, con menú y fechas alrededor', () => {
  const html = `<a>Quiniela Nocturna</a><a>Quiniela Primera</a><h3>Quiniela Nocturna Jueves 16/01/20</h3><table>${NOC.map(fila).join('')}</table>
    <h3>Quiniela Vespertina Jueves 16/01/20</h3><table>${dosCol(VES)}</table><a>22/12/26</a>`;
  assert.deepStrictEqual(parsear(html, '2020-01-16'), { nocturna: NOC, vespertina: VES });
});
test('cabeza repetida arriba de la tabla y fecha en letras', () => {
  const html = `<h1>Sorteos del día jueves, 16 de enero de 2020</h1><h2>NOCTURNA</h2><p>6794 Cabeza 94 El cementerio</p><table>${dosCol(NOC)}</table>`;
  assert.deepStrictEqual(parsear(html, '2020-01-16'), { nocturna: NOC });
});
test('si la página es de otra fecha o está incompleta no devuelve nada', () => {
  const html = `<h3>Quiniela Nocturna 22/12/26</h3><table>${NOC.map(fila).join('')}</table>`;
  assert.deepStrictEqual(parsear(html, '2020-01-16'), {});
  assert.deepStrictEqual(parsear(`16/01/20 Nocturna ${NOC.slice(0, 19).map(fila).join('')}`, '2020-01-16'), {});
});
test('números escritos con 5 cifras: quedan las últimas 4', () => {
  const html = `17/11/2021 <h2>Nocturna</h2><p>06794 Cabeza</p><table>${dosCol(NOC.map((n) => '0' + n))}</table>`;
  assert.deepStrictEqual(parsear(html, '2021-11-17'), { nocturna: NOC });
});
