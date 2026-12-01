const test = require('node:test');
const assert = require('node:assert');
const { parsearSorteo, enlacesAnteriores } = require('../scripts/fuente-quini6.js');

// Imita la página de quini-6-resultados.com.ar (nombres en una fila y números en la siguiente).
const HTML = `<html><body><h2>Último Sorteo</h2>
<p><b>Sorteo del dia 29/11/2026&nbsp; Nro. Sorteo: 3430</b></p>
<table><tr><td>TRADICIONAL</td><td>LA SEGUNDA</td></tr>
<tr><td>22 - 30 - 33 - 36 - 37 - 44</td><td>08 - 14 - 21 - 22 - 27 - 31</td></tr></table>
<table><tr><td>REVANCHA</td><td>SIEMPRE SALE</td></tr>
<tr><td>00 - 07 - 08 - 17 - 38 - 41</td><td>03 - 06 - 08 - 38 - 39 - 43</td></tr></table>
<h3>Detalle de Ganadores</h3>
<table><tr><th colspan=3>TRADICIONAL</th></tr><tr><td>Aciertos</td><td>Ganadores</td><td>Premio</td></tr>
<tr><td>6</td><td>Vacante</td><td>$ 1.808.489.088</td></tr><tr><td>5</td><td>8</td><td>$ 6.737.612,50</td></tr><tr><td>4</td><td>706</td><td>$ 22.904,06</td></tr>
<tr><th colspan=3>LA SEGUNDA</th></tr><tr><td>6</td><td>Vacante</td><td>$ 1.100.000.000</td></tr><tr><td>5</td><td>122</td><td>$ 441.810,59</td></tr><tr><td>4</td><td>3399</td><td>$ 4.757,36</td></tr>
<tr><th colspan=3>REVANCHA</th></tr><tr><td>6</td><td>Vacante</td><td>$ 4.721.980.018</td></tr>
<tr><th colspan=3>SIEMPRE SALE</th></tr><tr><td>5</td><td>8</td><td>$ 60.444.225</td></tr>
<tr><th colspan=3>POZO EXTRA</th></tr><tr><td>6</td><td>1407</td><td>$ 142.146,41</td></tr></table>
<p>Próximo Sorteo el día Miércoles 02/12/2026 a las 21:15 hs POZO ACUMULADO: $9.000.000.000 Será el sorteo número 3431</p>
<h3>Sorteos Anteriores</h3><a href="/quini6/sorteo-3430-del-dia-29-11-2026.htm">3430</a><a href="/quini6/sorteo-3429-del-dia-25-11-2026.htm">3429</a>
</body></html>`;

test('parsea el último sorteo del Quini 6', () => {
  const s = parsearSorteo(HTML);
  assert.equal(s.sorteo, 3430);
  assert.equal(s.fecha, '2026-11-29');
  assert.deepEqual(s.modalidades.tradicional.numeros, [22, 30, 33, 36, 37, 44]);
  assert.deepEqual(s.modalidades.segunda.numeros, [8, 14, 21, 22, 27, 31]);
  assert.deepEqual(s.modalidades.revancha.numeros, [0, 7, 8, 17, 38, 41]);
  assert.deepEqual(s.modalidades.siempresale.numeros, [3, 6, 8, 38, 39, 43]);
  assert.deepEqual(s.modalidades.tradicional.premios, [
    { aciertos: 6, ganadores: 0, premio: 1808489088 },
    { aciertos: 5, ganadores: 8, premio: 6737612.5 },
    { aciertos: 4, ganadores: 706, premio: 22904.06 },
  ]);
  assert.equal(s.modalidades.segunda.premios[2].ganadores, 3399);
  assert.deepEqual(s.modalidades.siempresale.premios, [{ aciertos: 5, ganadores: 8, premio: 60444225 }]);
  assert.deepEqual(s.modalidades.extra.premios, [{ aciertos: 6, ganadores: 1407, premio: 142146.41 }]);
  assert.deepEqual(s.proximo, { sorteo: 3431, fecha: '2026-12-02', hora: '21:15', pozo: 9000000000 });
});

test('también si cada nombre está pegado a sus números', () => {
  const h = HTML.replace(/<table><tr><td>TRADICIONAL[\s\S]*?SIEMPRE SALE<\/td><\/tr>\s*<tr>[^\n]*<\/table>/,
    'TRADICIONAL 22 - 30 - 33 - 36 - 37 - 44 LA SEGUNDA 08 - 14 - 21 - 22 - 27 - 31 REVANCHA 00 - 07 - 08 - 17 - 38 - 41 SIEMPRE SALE 03 - 06 - 08 - 38 - 39 - 43');
  const s = parsearSorteo(h);
  assert.deepEqual(s.modalidades.revancha.numeros, [0, 7, 8, 17, 38, 41]);
});

test('enlaces a sorteos anteriores', () => {
  const e = enlacesAnteriores(HTML);
  assert.equal(e.length, 2);
  assert.equal(e[1].sorteo, 3429);
  assert.match(e[1].url, /^https:\/\/www\.quini-6-resultados\.com\.ar\/quini6\/sorteo-3429/);
});

// Página de un sorteo anterior (/quini6/sorteo-3429-del-dia-25-11-2026.htm): otro formato.
const ANTERIOR = `<title>QUINI 6 Sorteo: 3429 del miércoles 25-11-2026</title><h1>Quini 6 Resultados</h1>
<h2>Sorteo Nro. 3429 del dia miércoles 25-11-2026</h2>
<p>Un único ganador en La Segunda del Quini 6 se llevó un premio de 1.100 millones de pesos.</p>
<h3>SORTEO TRADICIONAL</h3><p>07 - 10 - 16 - 34 - 38 - 39</p>
<h3>LA SEGUNDA DEL QUINI</h3><p>01 - 09 - 25 - 32 - 40 - 45</p>
<h3>SORTEO REVANCHA</h3><p>03 - 06 - 07 - 10 - 36 - 37</p>
<h3>QUINI QUE SIEMPRE SALE</h3><p>21 - 24 - 25 - 32 - 33 - 43</p>
<h3>POZO EXTRA (55 millones de pesos)</h3><p>Se reparte entre los que tengan seis aciertos.</p>
<table><tr><td>Detalle de Ganadores</td><td></td><td></td></tr><tr><td>Aciertos</td><td>Ganadores</td><td>Premio</td></tr>
<tr><td>SORTEO TRADICIONAL</td><td></td><td></td></tr><tr><td>6</td><td>Vacante</td><td>$ 1.458.955.663</td></tr><tr><td>5</td><td>6</td><td>$ 6.612.576</td></tr><tr><td>4</td><td>596</td><td>$ 19.970,87</td></tr>
<tr><td>LA SEGUNDA DEL QUINI 6</td><td></td><td></td></tr><tr><td>6</td><td>1</td><td>$ 1.100.000.000</td></tr><tr><td>5</td><td>41</td><td>$ 967.694,05</td></tr><tr><td>4</td><td>1185</td><td>$ 10.044,42</td></tr>
<tr><td>LA SEGUNDA DEL QUINI 6 REVANCHA</td><td></td><td></td></tr><tr><td>6</td><td>Vacante</td><td>$ 4.123.453.651</td></tr>
<tr><td>EL QUINI QUE SIEMPRE SALE</td><td></td><td></td></tr><tr><td>5</td><td>10</td><td>$ 35.595.806,40</td></tr>
<tr><td>QUINI 6 POZO EXTRA</td><td></td><td></td></tr><tr><td>-</td><td>531</td><td>$ 376.647,83</td></tr></table>`;

test('parsea la página de un sorteo anterior', () => {
  const s = parsearSorteo(ANTERIOR);
  assert.equal(s.sorteo, 3429);
  assert.equal(s.fecha, '2026-11-25');
  assert.deepEqual(s.modalidades.tradicional.numeros, [7, 10, 16, 34, 38, 39]);
  assert.deepEqual(s.modalidades.segunda.numeros, [1, 9, 25, 32, 40, 45]);
  assert.deepEqual(s.modalidades.revancha.numeros, [3, 6, 7, 10, 36, 37]);
  assert.deepEqual(s.modalidades.siempresale.numeros, [21, 24, 25, 32, 33, 43]);
  assert.deepEqual(s.modalidades.segunda.premios[0], { aciertos: 6, ganadores: 1, premio: 1100000000 });
  assert.deepEqual(s.modalidades.revancha.premios, [{ aciertos: 6, ganadores: 0, premio: 4123453651 }]);
  assert.deepEqual(s.modalidades.siempresale.premios, [{ aciertos: 5, ganadores: 10, premio: 35595806.4 }]);
  assert.deepEqual(s.modalidades.extra.premios, [{ aciertos: 6, ganadores: 531, premio: 376647.83 }]);
});

const { parsearSantaFe, verificar } = require('../scripts/fuente-quini6.js');

test('extracto oficial de Santa Fe (formato desconocido: números sueltos en celdas)', () => {
  const sf = parsearSantaFe(`<h2>QUINI 6 - Sorteo Nro: 3430 - Fecha: 29/11/2026</h2>
    <table><tr><td>Tradicional Primer Sorteo</td><td>22</td><td>30</td><td>33</td><td>36</td><td>37</td><td>44</td></tr>
    <tr><td>Tradicional La Segunda</td><td>08</td><td>14</td><td>21</td><td>22</td><td>27</td><td>31</td></tr>
    <tr><td>Revancha</td><td>00</td><td>07</td><td>08</td><td>17</td><td>38</td><td>41</td></tr>
    <tr><td>Siempre Sale</td><td>03</td><td>06</td><td>08</td><td>38</td><td>39</td><td>43</td></tr></table>`);
  assert.equal(sf.sorteo, 3430);
  assert.equal(sf.fecha, '2026-11-29');
  assert.deepEqual(sf.modalidades.segunda, [8, 14, 21, 22, 27, 31]);
  assert.deepEqual(sf.modalidades.revancha, [0, 7, 8, 17, 38, 41]);
  const s = parsearSorteo(HTML);
  verificar(s, sf);
  assert.deepEqual(s.oficial, { estado: 'ok' });
  sf.modalidades.revancha = [1, 7, 8, 17, 38, 41];
  verificar(s, sf);
  assert.equal(s.oficial.estado, 'distinto');
  assert.deepEqual(s.oficial.modalidades, ['revancha']);
});

test('Santa Fe a medias no se usa', () => {
  assert.equal(parsearSantaFe('<p>Sorteo 3430 Tradicional 22 30 33</p>'), null);
});
