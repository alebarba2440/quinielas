const test = require('node:test');
const assert = require('node:assert');
const { parsearPozoLoto, parsearPozoRespaldo, aplicarPozo } = require('../loto/pozo-loto.js');

// Imita la página de resultados de la Lotería de Neuquén: primero el Loto Plus y abajo el Loto5 Plus
const HTML = `<html><body>
<div class="pozo"><h3>A cruzar los dedos!</h3><p>Pozo estimado para el 19/12/2026</p><h2>$25.316.000.000</h2>
<a class="btn" href="https://ijan-neuquen.com/resultados/extracto/lotoplus">VER EXTRACTO COMPLETO</a></div>
<div class="pozo"><h3>JUEGA TODOS LOS SABADOS</h3><p>Pozo estimado para el 19/12/2026</p><h2>&#36;50.000.000</h2>
<a href="/resultados/extracto/loto5plus">VER EXTRACTO COMPLETO</a></div></body></html>`;

test('lee el pozo del Loto Plus y no el del Loto5', () => {
  assert.deepStrictEqual(parsearPozoLoto(HTML), { fecha: '2026-12-19', pozo: 25316000000 });
});

test('si el Loto5 está primero, igual elige el del Loto Plus', () => {
  const [a, b] = HTML.split('<div class="pozo">').slice(1);
  assert.deepStrictEqual(parsearPozoLoto('<div>' + b + '<div>' + a), { fecha: '2026-12-19', pozo: 25316000000 });
});

test('sin enlaces: solo acepta un pozo de Loto (más de mil millones)', () => {
  assert.deepStrictEqual(parsearPozoLoto('<p>Pozo estimado para el 9/1/2027 $ 26.000.000.000,00</p>'), { fecha: '2027-01-09', pozo: 26000000000 });
  assert.strictEqual(parsearPozoLoto('<p>Pozo estimado para el 9/1/2027 $50.000.000</p>'), null);
  assert.strictEqual(parsearPozoLoto('<p>Nada por acá</p>'), null);
});

test('solo pone el pozo si es del mismo próximo sorteo', () => {
  const d = { proximo: { sorteo: 3945, fecha: '2026-12-19', hora: '22:00' } };
  assert.strictEqual(aplicarPozo(d, { fecha: '2026-12-16', pozo: 1 }), false);
  assert.strictEqual(d.proximo.pozo, undefined);
  assert.strictEqual(aplicarPozo(d, { fecha: '2026-12-19', pozo: 25316000000 }), true);
  assert.strictEqual(d.proximo.pozo, 25316000000);
  assert.strictEqual(aplicarPozo(d, { fecha: '2026-12-19', pozo: 25316000000 }), false);
});

test('respaldo: lee el pozo y a qué sorteo sigue', () => {
  const pag = (n) => `<h2>LOTO PLUS</h2> Nro: ${n} - 26/12/2026 <td>TRADICIONAL $ 5.227.338.830</td><b>PROXIMO POZO LOTO PLUS</b><br><b>$ 25.321.000.000</b> <a href="loto.asp?sorteo=3946">SORTEO NRO. 3946 del: 23/12/2026</a>`;
  assert.deepStrictEqual(parsearPozoRespaldo(pag(3947)), { sorteo: 3947, pozo: 25321000000 });
  assert.strictEqual(parsearPozoRespaldo('<b>PROXIMO POZO LOTO PLUS</b> $ 25.321.000.000'), null);
  assert.strictEqual(parsearPozoRespaldo('<p>LOTO PLUS Nro: 3947</p>'), null);
});
