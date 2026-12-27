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

const { parsearLoto, parsearRespaldo, completarConRespaldo, unirPremios, completo, faltanPremios } = require('../loto/fuente-loto.js');
const pagLoto = (t5, t4) => `<h2>Sorteo N° 3947 del 26/12/2026</h2><p>NUMERO PLUS: 4</p>
<h3>TRADICIONAL</h3><p>14 19 25 33 37 40</p><table><tr><th>Aciertos</th><th>Ganadores</th><th>Premio</th></tr><tr><td>6</td><td>Vacante</td><td>$5.227.338.830,00</td></tr><tr><td>5</td><td>${t5}</td></tr><tr><td>4</td><td>${t4}</td></tr></table>
<h3>MATCH</h3><p>00 14 15 31 37 45</p><table><tr><th>Aciertos</th></tr><tr><td>6</td><td>Vacante</td><td>$3.095.239.457,00</td></tr><tr><td>5</td><td>2</td><td>$9.867.260,70</td></tr><tr><td>4</td><td>126</td><td>$31.324,63</td></tr></table>
<h3>DESQUITE</h3><p>00 20 22 33 42 44</p><table><tr><th>Aciertos</th></tr><tr><td>6</td><td>1</td><td>$430.702.085,00</td></tr></table>
<h3>SALE O SALE</h3><p>03 07 14 16 18 23</p><table><tr><th>Aciertos</th></tr><tr><td>5</td><td>24</td><td>$2.117.972,00</td></tr></table> Extracto oficial`;
const CEROS = pagLoto('Vacante</td><td>$0,00', '0</td><td>$0,00');
const LLENO = pagLoto('1</td><td>$19.734.521,40', '343</td><td>$11.507,00');

test('"Vacante $0" no se guarda y el sorteo queda incompleto', () => {
  const s = parsearLoto(CEROS);
  assert.deepStrictEqual(s.modalidades.tradicional.premios, [{ aciertos: 6, ganadores: 0, premio: 5227338830 }]);
  assert.strictEqual(completo(s), false);
  assert.strictEqual(faltanPremios({ sorteos: [s] }, '2026-12-27'), true);
  assert.strictEqual(faltanPremios({ sorteos: [s] }, '2026-12-26'), false);
});

test('con todos los premios queda completo, y una lectura incompleta no los borra', () => {
  const s = parsearLoto(LLENO);
  assert.strictEqual(completo(s), true);
  const otra = parsearLoto(CEROS);
  unirPremios(otra, s);
  assert.deepStrictEqual(otra.modalidades, s.modalidades);
  assert.strictEqual(completo(null), false);
});

// Texto real de TuJugada (27/12)
const TUJUGADA = `<h1>LOTO PLUS</h1> Nro: 3947 - 26/12/2026 <b>TRADICIONAL</b> 14 19 25 33 37 40 PREMIOS SORTEO TRADICIONAL Cant Gan. Premio $ 6 Vac. $ 5.227.338.830 5 1 $ 19.734.521 4 343 $ 11.507 N&uacute;mero plus: 4 Obteniendo 6 aciertos en cualquiera de las modalidades se agrega un premio x 2 .
MATCH 0 14 15 31 37 45 PREMIOS SORTEO MATCH Cant Gan. Premio $ 6 Vac. $ 3.095.239.457 5 2 $ 9.867.260 4 126 $ 31.324 DESQUITE 0 20 22 33 42 44 PREMIOS SORTEO DESQUITE Cant Gan. Premio $ 6 1 $ 430.702.085
SALE O SALE 3 7 14 16 18 23 PREMIOS SALE O SALE Cant Gan. Premio $ 5 24 $ 2.117.972 PROXIMO POZO LOTO PLUS $ 25.321.000.000`;

test('los premios que faltan se completan con el respaldo', () => {
  const s = parsearLoto(CEROS);
  completarConRespaldo(s, parsearRespaldo(TUJUGADA));
  assert.deepStrictEqual(s.modalidades.tradicional.premios, [
    { aciertos: 6, ganadores: 0, premio: 5227338830 }, { aciertos: 5, ganadores: 1, premio: 19734521 }, { aciertos: 4, ganadores: 343, premio: 11507 }]);
  assert.strictEqual(s.modalidades.match.premios[1].premio, 9867260.7); // lo que ya estaba no se toca
  assert.strictEqual(completo(s), true);
});

test('el respaldo no se usa si es otro sorteo o tiene otros números', () => {
  const a = parsearLoto(CEROS), b = parsearLoto(CEROS);
  completarConRespaldo(a, parsearRespaldo(TUJUGADA.replace('3947', '3946')));
  completarConRespaldo(b, parsearRespaldo(TUJUGADA.replace('14 19 25', '15 19 25')));
  assert.strictEqual(completo(a), false);
  assert.strictEqual(completo(b), false);
});
