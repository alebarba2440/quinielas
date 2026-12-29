/* =========================================================
   TUTORIAL (dic 2026): recorrido guiado de cada pantalla.
   Resalta una parte de la pantalla y la explica en un cartel con Anterior / Siguiente / Omitir.
   - Lo carga personalizar.js en todas las pantallas (igual que sonidos.js).
   - La primera vez que se entra a una pantalla se abre solo. Se puede omitir ese o todos.
   - Se repite desde Configuración > Tutoriales (Tutorial.pedir / Tutorial.reiniciar).
   - No registra ni guarda nada: mientras está abierto, los clics, las teclas y los atajos no llegan al programa.
     Lo único que se guarda es cuáles ya se vieron: localStorage 'tutoriales' = { vistos: {inicio: 1, ...}, omitirTodos: true }.

   Para cambiar un texto o agregar un paso: buscar la pantalla en PANTALLAS, más abajo. Cada paso es
     { en: 'selector de lo que se resalta',   (sin "en" el cartel va en el centro)
       t: 'Título', x: 'Texto (puede llevar <b>)',
       lista: [['etiqueta o ícono', 'explicación'], ...],
       antes: función que prepara la pantalla, despues: función que la deja como estaba }
   Si lo que se resalta no existe o está oculto, ese paso se saltea.
   ========================================================= */
(function () {
    if (window.Tutorial) return;

    var CLAVE = 'tutoriales';
    var PEDIDO = 'tutorialPedido';          // sessionStorage: tutorial pedido desde Configuración
    var CLAVE_BD = 'preferencias_pc';       // la misma de personalizar.js

    // ---------- Ayudas para los textos y los pasos ----------
    function $(s) { return document.querySelector(s); }
    function tocar(s) { var e = $(s); if (e) e.click(); }
    function teclas() { return window.Personalizacion.leerAtajos(); }
    function turnos() { return window.Personalizacion.leerTurnos(); }
    function escapar(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function tecla() { return ''; }
    function ico(clase, color) { return '<i class="' + clase + '" style="color:' + (color || 'rgb(var(--fondo-luz))') + '"></i>'; }
    function punto(color) { return '<span class="tuto-punto" style="background:' + color + '"></span>'; }
    function tipo(t) { return function () { tocar('.reg-tipo[data-tipo="' + t + '"]'); }; }
    function pestana(t) { return function () { tocar('.tab[data-tab="' + t + '"]'); }; }
    function ventana(id) {
        return {
            antes: function () { tocar('.cfg-fila[data-ventana="' + id + '"]'); },
            despues: function () { tocar('#' + id + ' .cfg-cerrar'); }
        };
    }

    // Pasos que se repiten en varias pantallas
    function pasoFecha(en, texto) {
        return { en: en, t: 'La fecha', x: texto, lista: [
            ['« »', 'Las flechas van al día anterior o al siguiente.'],
            [ico('fas fa-calendar-alt'), 'Tocando la fecha se abre un calendario para elegir cualquier día.'],
            ['HOY', 'Si aparece en verde, estás parado en el día de hoy. Si no, aparece <b>Ir a hoy</b> para volver.']
        ] };
    }

    // ---------- Textos de cada tarjeta del inicio ----------
    var TARJETAS = {
        'registros': ['Registrar', 'Es la pantalla de todos los días. Acá anotás lo que pasa en el mostrador: fiados, pagos, premios, retiros, ventas por transferencia y gastos. También ves los movimientos de cada día.'],
        'clientes': ['Control de Clientes', 'La libreta de tus clientes: agregarlos, ver cuánto debe o tiene a favor cada uno, y revisar todo su historial.'],
        'caja': ['Caja Diaria', 'Para cerrar la caja. El programa te dice cuánta plata debería haber, vos contás la que hay, y te muestra si falta, sobra o está exacto.'],
        'fijos': ['Fijos Semanales', 'Para los clientes que juegan siempre lo mismo. Los cargás una sola vez y cada semana los anotás a todos juntos con un botón.'],
        'pagos-centro': ['Pagos Centro', 'Para hacer la cuenta de lo que le pagás al centro: cuánto hay que pagar, con qué lo pagás y qué saldo queda.'],
        'comisiones': ['Comisiones', 'Para calcular lo que ganás de comisión en el mes, con los impuestos ya descontados. Al entrar pide la contraseña.'],
        'estadisticas': ['Estadísticas', 'Los totales y gráficos de cada mes: ventas, fiados, pagos, transferencias y gastos.']
    };

    // ---------- PANTALLAS ----------
    var PANTALLAS = {
        inicio: {
            nombre: 'Inicio', icono: 'fas fa-home', url: 'index.html',
            intro: 'Este es un recorrido corto por el programa. Te voy mostrando cada parte y para qué sirve. <b>No se guarda ni se modifica nada</b> mientras lo mirás.',
            pasos: function () {
                var p = [
                    { t: 'Cómo usar el tutorial', x: 'Avanzá con <b>Siguiente</b> y volvé con <b>Anterior</b>. Podés cortar cuando quieras con <b>Omitir</b>. Cada pantalla tiene el suyo y se abre solo la primera vez que entrás.' },
                    { en: '.agencia-fila', t: 'Tu agencia', x: 'Acá se ve el nombre de tu agencia. También se usa para el nombre de los archivos de respaldo. Se cambia en <b>Configuración</b>.' },
                    { en: '.stats-grid', t: 'Resumen rápido', x: 'De un vistazo: cuántos clientes tenés cargados y cuántos están activos, o sea, los que hoy deben algo o tienen plata a favor.' }
                ];
                document.querySelectorAll('#card-grid > .card').forEach(function (c) {
                    var clave = c.classList[1], d = TARJETAS[clave];
                    if (d && visible(c)) p.push({ en: '#card-grid > .card.' + clave, t: d[0], x: d[1] });
                });
                return p.concat([
                    { en: '#card-grid', t: 'Ordená las tarjetas a tu gusto', x: 'Mantené apretada una tarjeta un momento y arrastrala para cambiarla de lugar. El orden queda guardado. Las que no uses las podés ocultar en <b>Configuración</b>.' },
                    { en: '#btn-abrir-respaldo', t: 'Respaldo', x: 'Es la copia de seguridad de todos tus datos. Si se te rompe o perdés el celular, con el respaldo recuperás todo. <b>Hacelo seguido</b>, por ejemplo al cerrar cada día.' },
                    { en: '#respaldo-modal .modal-content', t: 'Guardar y cargar un respaldo', x: 'También te muestra cuándo fue la última vez de cada cosa.',
                        antes: function () { tocar('#btn-abrir-respaldo'); }, despues: function () { tocar('#btn-cerrar-respaldo'); }, lista: [
                        ['Guardar', 'Crea la copia. Lo mejor es mandarla por WhatsApp, mail o Drive, así no queda solo en el celular.'],
                        ['Cargar', 'Trae una copia guardada. <b>Ojo:</b> reemplaza todo lo que hay ahora en la app. También sirve un respaldo del programa de la PC.']
                    ] },
                    { en: '.bottom-button.configuracion', t: 'Configuración', x: 'Colores, tamaño de la letra, horario de los turnos, contraseña y más. Ahí también está <b>Tutoriales</b>, para repetir el de cualquier pantalla.' },
                    { en: '#btn-close-app', t: 'Cerrar el programa', x: 'Este botón cierra el programa por completo.' },
                    { t: '¡Listo!', x: 'Ya conocés el inicio. Lo más común es empezar por <b>Control de Clientes</b>, para cargar tus clientes, y después usar <b>Registrar</b> todos los días.' }
                ]);
            }
        },

        registrar: {
            nombre: 'Registrar', icono: 'fas fa-pen', url: 'control-cliente.html?vista=registros',
            intro: 'Acá se anota todo lo que pasa en el día. Es la pantalla que más vas a usar.',
            pasos: function () {
                var k = teclas(), t = turnos();
                return [
                    { en: '.tabs', t: 'Dos pestañas', x: 'En <b>Registrar</b> anotás. En <b>Movimientos</b> ves todo lo anotado en el día y corregís errores.', antes: pestana('principal') },
                    { en: '#principal .turno-selector', t: 'El turno', x: 'Dice en qué turno queda lo que anotes. El programa lo elige solo según la hora: Mañana de ' + t.manana + ' a ' + t.tarde + ' y Tarde desde las ' + t.tarde + '. Si elegís el otro turno te pregunta, para que no sea sin querer. El horario se cambia en Configuración.' },
                    pasoFecha('#principal .fp', 'Lo que anotes queda en esta fecha. Si te olvidaste de algo de ayer, cambiá la fecha, anotalo y volvé a hoy.' + (t.manana === '00:00' ? '' : ' Antes de las ' + t.manana + ' el programa sigue en el día anterior.')),
                    { en: '#regMenu', t: 'Qué vas a anotar', x: 'Primero elegí el tipo de movimiento. Los de arriba son de un cliente; los de abajo no llevan cliente.' },
                    { en: '.reg-cuadro', t: 'Fiado ' + tecla(k.fiado), x: 'El cliente jugó y te queda debiendo. <b>Ejemplo:</b> Juan juega $2.000 y te paga el viernes. Elegís a Juan, ponés 2000 y registrás. Su deuda sube $2.000.', antes: tipo('fiado') },
                    { en: '#clienteInput', t: 'Elegir el cliente', x: 'Escribí parte del nombre y elegilo de la lista. Debajo te aparece cuánto debe o cuánto tiene a favor. El cliente tiene que estar cargado antes en <b>Control de Clientes</b>.' },
                    { en: '#montoInput', t: 'El monto', x: 'Escribí solo el número, los puntos se ponen solos. Para los centavos usá la coma.' },
                    { en: '#btnRegistrarRapido', t: 'Registrar', x: 'Guarda el movimiento en el momento y te avisa. Mirá bien el cliente y el monto antes: no pide confirmación. Si te equivocás, se borra desde <b>Movimientos</b>.' },
                    { en: '.reg-cuadro', t: 'Pago efectivo ' + tecla(k.pago), x: 'El cliente te paga en billetes, toda la deuda o una parte. Baja lo que debe y la plata se suma a la Caja. Si paga de más, le queda saldo a favor.', antes: tipo('pago') },
                    { en: '.reg-cuadro', t: 'Pago transferencia ' + tecla(k.pagoTransf), x: 'Igual que el anterior, pero te pagó por transferencia. Baja lo que debe y <b>no</b> se suma al efectivo, porque esa plata no está en el cajón.', antes: tipo('pago transferencias') },
                    { en: '.reg-cuadro', t: 'Premio descontado ' + tecla(k.premio), x: 'El cliente ganó un premio y, en vez de llevarse la plata, se lo descontás de su cuenta. <b>Ejemplo:</b> debe $5.000 y ganó $3.000: pasa a deber $2.000.', antes: tipo('premio_no_pago') },
                    { en: '.reg-cuadro', t: 'Retiro de saldo ' + tecla(k.retiro), x: 'Para cuando el cliente tiene plata a favor y se la quiere llevar. El monto se completa solo con todo lo que tiene; podés bajarlo, pero no pasarte. Elegí si se la das en <b>Efectivo</b> o por <b>Transferencia</b>.', antes: tipo('retiro') },
                    { en: '.reg-cuadro', t: 'Venta por transferencia ' + tecla(k.transferencia), x: 'Alguien jugó y te pagó por transferencia en el momento, sin deber nada. No hace falta cliente: solo el monto. Así la Caja sabe que esa venta no está en billetes.', antes: tipo('venta') },
                    { en: '.reg-cuadro', t: 'Gasto ' + tecla(k.gastos), x: 'Lo que gastás en la agencia: limpieza, bolsas, un arreglo. Escribí en qué fue, con qué se pagó y el monto. Si es en efectivo, se descuenta de la Caja.', antes: tipo('gasto') },
                    { en: '.reg-ultimos', t: 'Últimos registros', x: 'Lo que se anotó en esta fecha, lo más nuevo arriba. Sirve para revisar que quedó bien cargado. Es solo para mirar.', antes: tipo('fiado') },
                    { en: '#btnOjoUltimos', t: 'Ocultar la lista', x: 'El ojo esconde o muestra los últimos registros. Útil si no querés que la gente del mostrador los vea.' },
                    { en: '#movimientos > .form-row', t: 'Movimientos del día', x: 'En esta pestaña está todo lo anotado en la fecha que elijas. El botón PDF arma una hoja con los movimientos, para guardar o imprimir.', antes: pestana('movimientos') },
                    { en: '.movimientos-tabs', t: 'Separados por tipo', x: 'Cada pestaña muestra un tipo de movimiento. Si mantenés una apretada, la podés arrastrar para cambiar el orden.' },
                    { en: '#stat-display-area', t: 'Total del día', x: 'La suma de ese tipo en el día y cuántos movimientos hubo en cada turno.' },
                    { en: '#fiados-tab', t: 'El listado', x: 'Arriba lo de la Mañana y abajo lo de la Tarde.', lista: [
                        [ico('fas fa-history'), 'Abre el historial de ese cliente.'],
                        ['<b style="color:#ff416c">✖</b>', 'Borra el movimiento si te equivocaste, y el saldo del cliente se corrige solo. Pide la contraseña.'],
                        ['FIJO', 'Marca los fiados que se cargaron desde Fijos Semanales.']
                    ], despues: pestana('principal') },
                    { t: '¡Listo!', x: 'Ya sabés anotar todo lo del día. Con esto la <b>Caja</b> se completa casi sola.' }
                ];
            }
        },

        clientes: {
            nombre: 'Control de Clientes', icono: 'fas fa-users', url: 'control-cliente.html',
            intro: 'Acá está la libreta de tus clientes: sus datos, sus saldos y todo lo que hicieron.',
            pasos: function () {
                return [
                    { en: '.tabs', t: 'Tres pestañas', x: '', antes: pestana('clientes'), lista: [
                        ['Gestión', 'Agregar, corregir o borrar clientes.'],
                        ['Saldos', 'Cuánto debe o tiene a favor cada uno.'],
                        ['Historial', 'Todos los movimientos de un cliente.']
                    ] },
                    { en: '#clientes .section', t: 'Agregar un cliente', x: 'Escribí el nombre y, si querés, el teléfono o algún dato. Tocá <b>Agregar Cliente</b> y ya lo podés usar en Registrar. Si hay dos con el mismo nombre, agregales algo para distinguirlos, como "Juan taller".' },
                    { en: '#buscarCliente', t: 'Buscar en la lista', x: 'Escribí parte del nombre y la lista muestra solo los que coinciden.' },
                    { en: '#clientes .tabla-clientes', t: 'La lista de clientes', x: 'Cada renglón es un cliente con su saldo y sus botones:', lista: [
                        [ico('fab fa-whatsapp', '#25a244'), 'Abre WhatsApp. Aparece si cargaste un teléfono válido.'],
                        [ico('fas fa-history'), 'Va directo a su historial.'],
                        [ico('fas fa-pen', '#c79100'), 'Corrige el nombre o el teléfono.'],
                        [ico('fas fa-sync-alt', '#e67300'), 'Resetea la cuenta: el saldo vuelve a $0 y se limpia el historial. No se puede deshacer y pide la contraseña.'],
                        [ico('fas fa-times', '#bb0e0e'), 'Elimina el cliente. Solo se puede con el saldo en $0 y pide la contraseña.']
                    ] },
                    { t: 'Los colores del saldo', x: 'Se entienden de un vistazo y son iguales en todo el programa. Se pueden cambiar en Configuración.', lista: [
                        [punto('var(--saldo-deudor)'), '<b>Debe:</b> el cliente te tiene que pagar.'],
                        [punto('var(--saldo-favor)'), '<b>A favor:</b> vos le debés a él. Se ve con un signo menos adelante.'],
                        [punto('var(--saldo-cero)'), '<b>En $0:</b> está al día.']
                    ] },
                    { en: '#saldo .saldo-total', t: 'Suma total de saldos', x: 'La suma de todos los saldos: lo que te deben menos lo que los clientes tienen a favor. Abajo, cuántos clientes tienen saldo.', antes: pestana('saldo') },
                    { en: '#saldo .controles-exportar', t: 'Buscar e imprimir', x: '', lista: [
                        ['Filtrar', 'Muestra solo los clientes con ese nombre. El total de arriba pasa a ser el de los que se ven.'],
                        ['PDF', 'Una hoja con el saldo de todos, más la lista de los que más deben.'],
                        ['PDF ' + ico('fas fa-calendar-alt'), 'El saldo de cada cliente contando solamente lo que se anotó entre dos fechas que elijas.'],
                        ['Top', '<b>Ver Top Deudores</b> muestra los 10, 20 o 30 que más deben.']
                    ] },
                    { en: '#clienteHistorialInput', t: 'Historial de un cliente', x: 'Buscá el cliente acá y elegilo de la lista. Vas a ver todo lo que hizo, desde el primer movimiento.', antes: pestana('historial') },
                    { en: '#contenidoHistorial, #historial .section', t: 'Qué vas a ver', x: 'Cuando elijas un cliente, acá aparece:', lista: [
                        ['Totales', 'Saldo actual, total fiado, total pagado y cantidad de movimientos.'],
                        ['Fechas', 'Botones para ver solo hoy, los últimos 7 días, este mes, el mes pasado o las fechas que elijas.'],
                        ['Detalle', 'Cada movimiento, con el saldo que le quedó. Ideal para mostrarle si tiene dudas.'],
                        ['PDF', 'El historial en una hoja, para imprimir o mandarle.']
                    ], despues: pestana('clientes') },
                    { t: '¡Listo!', x: 'Cargá tus clientes desde <b>Gestión de clientes</b> y ya podés empezar a anotar en <b>Registrar</b>.' }
                ];
            }
        },

        caja: {
            nombre: 'Caja Diaria', icono: 'fas fa-cash-register', url: 'caja.html',
            intro: 'Acá se controla la plata del cajón. Una parte se completa sola con lo que anotaste en Registrar, y el resto lo cargás vos.',
            pasos: function () {
                var efectivo = function () { tocar('.caja-tabs .tab[data-caja="efectivo"]'); };
                return [
                    { t: 'La idea', x: 'La cuenta es siempre la misma:', antes: efectivo, lista: [
                        [ico('fas fa-arrow-down', '#2e7d32'), '<b>Ingresos:</b> toda la plata que entró al cajón.'],
                        [ico('fas fa-arrow-up', '#c62828'), '<b>Egresos:</b> lo que salió o nunca llegó a entrar en billetes, como un fiado.'],
                        [ico('fas fa-equals'), 'Ingresos menos egresos es lo que <b>debería haber</b>. Eso se compara con lo que contaste.']
                    ] },
                    pasoFecha('.fila-fecha .fp', 'La caja del día que se está viendo. Podés volver a cualquier día anterior.'),
                    { en: '.caja-barra .turno-selector', t: 'Mañana y Tarde', x: '<b>Mañana</b> es la caja del primer turno. <b>Tarde</b> es la de <b>todo el día</b>: ya incluye lo de la Mañana. Por eso, a la tarde poné los totales del día completo.' },
                    { en: '.solo-efectivo .caja-grilla > .columna:nth-of-type(1)', t: 'Ingresos', x: 'Los campos blancos los completás vos. Los de color se llenan solos con lo que anotaste en Registrar.', lista: [
                        ['Inicial', 'La plata con la que abriste el cajón.'],
                        ['Venta', 'El total vendido, incluidos los fiados y lo pagado por transferencia.'],
                        ['Pagos', 'Se llena solo: lo que pagaron los clientes en efectivo.'],
                        ['Premios desc.', 'Se llena solo: los premios que descontaste de una deuda.']
                    ] },
                    { en: '#info-premios-oficial', t: 'Dinero para premios', x: 'Si sale un premio más grande que tus ventas, el agente oficial te manda plata para pagarlo. Poné ese importe acá. La mayoría de los días queda vacío.' },
                    { en: '.solo-efectivo .caja-grilla > .columna:nth-of-type(2)', t: 'Egresos', x: 'Acá, lo único que se completa a mano son los <b>Premios Pagados</b>: la plata que entregaste por premios. Lo demás se llena solo:', lista: [
                        ['Fiados', 'Se vendió, pero todavía no te lo pagaron.'],
                        ['Gastos', 'Solo los pagados en efectivo.'],
                        ['Venta transf.', 'Se vendió, pero la plata está en la cuenta.'],
                        ['Retiros', 'Lo que le diste en efectivo a clientes con saldo a favor.']
                    ] },
                    { en: '.extras[data-lado="egreso"] .extras-agregar', t: 'Agregar ingreso o egreso', x: 'Para cualquier otra plata que entró o salió del cajón. <b>Ejemplo:</b> sacaste $10.000 para hacer cambio en el banco. Ponés el importe y el motivo. Después lo corregís tocándolo, o lo borrás con la cruz.' },
                    { en: '#total-calculado-box', t: 'Debería haber', x: 'La cuenta ya hecha: la plata que tendría que haber en el cajón en este momento.' },
                    { en: '.caja-efectivo', t: 'Efectivo en Caja', x: 'La plata que contaste de verdad. Escribila, o tocá el botón de la calculadora para que el programa la sume.' },
                    { en: '#calculatorModal .modal-content', t: 'Contador de dinero', x: 'Poné <b>cuántos billetes</b> hay de cada valor y se suman solos. En CAMBIO y FEOS va directo el importe: las monedas y los billetes rotos. Con <b>Copiar a Efectivo en Caja</b> el total pasa a la caja.',
                        antes: function () { tocar('.btn-calculator'); }, despues: function () { tocar('.calc-cerrar'); } },
                    { en: '#diferencia-box', t: 'Diferencia', x: 'Compara lo que contaste con lo que debería haber:', lista: [
                        [punto('#2e7d32'), '<b>Sobra:</b> hay más plata de la que debería.'],
                        [punto('#c62828'), '<b>Falta:</b> hay menos. Fijate si quedó algo sin anotar.'],
                        [punto('#1565c0'), '<b>Exacto:</b> la caja cerró perfecta.']
                    ] },
                    { en: '.acciones-iconos', t: 'PDF y Diferencias', x: '', lista: [
                        ['PDF', 'La caja en una hoja, para imprimir o guardar.'],
                        [ico('fas fa-plus-minus', '#c79100'), 'Abre las <b>Diferencias del mes</b>: cuánto sobró o faltó cada día.']
                    ] },
                    { en: '.solo-transf .caja-grilla', t: 'La pestaña Transferencia', x: 'Todo lo que entró y salió por transferencia en el día, para comparar con tu cuenta. No hay nada para completar. Los pagos al centro <b>no</b> están incluidos.',
                        antes: function () { tocar('.caja-tabs .tab[data-caja="transferencia"]'); }, despues: efectivo },
                    { t: 'Se guarda solo', x: 'No hay botón de guardar: lo que escribís queda guardado al instante. También cuando cambiás de turno o de fecha, o cuando salís.' }
                ];
            }
        },

        diferencias: {
            nombre: 'Diferencias del mes', icono: 'fas fa-plus-minus', url: 'diferencias.html',
            intro: 'Acá ves si las cajas de cada día cerraron bien: cuánto sobró o faltó. No hay nada para cargar, sale todo de la Caja Diaria.',
            pasos: function () {
                return [
                    { en: '.controls', t: 'El mes', x: 'Cambiá de mes con las flechas, o tocá el nombre para elegir uno de la lista.' },
                    { en: '.main-content > .tarjeta:nth-child(1)', t: 'El año completo', x: 'Los 12 meses con su total. Tocá un mes para ver sus días.' },
                    { en: '.main-content > .tarjeta:nth-child(2)', t: 'Día por día', x: 'La diferencia de cada caja. En verde sobró y en rojo faltó. Si el día tiene la caja de la Tarde, se usa esa, porque es la del día completo.' },
                    { en: '#total-summary', t: 'Total del mes', x: 'La suma de todas las diferencias. Un día puede faltar y otro sobrar: acá ves cómo terminó el mes.' },
                    { en: '.conteo-dias', t: 'Cuántos días', x: 'Cuántos días sobró, cuántos dio exacto y cuántos faltó. Si falta muy seguido, conviene revisar qué no se está anotando.' }
                ];
            }
        },

        fijos: {
            nombre: 'Fijos Semanales', icono: 'fas fa-calendar-check', url: 'fijos.html',
            intro: 'Para los clientes que juegan siempre lo mismo. Los cargás una vez y después, cada semana, los anotás a todos con un solo botón.',
            pasos: function () {
                return [
                    { en: '.fijos-lateral', t: '1. Los precios', x: 'Empezá por acá: poné cuánto sale cada juego y tocá <b>Guardar precios</b>. Cuando un juego aumente, cambiás el precio acá y los importes de todos los clientes se recalculan solos.' },
                    { en: '#buscador-clientes', t: '2. Buscar el cliente', x: 'Escribí al menos 2 letras del nombre. Al lado de cada cliente aparece <b>Agregar</b>. Si ya es fijo, aparece el lápiz para cambiarlo y <b>Quitar</b> para sacarlo.' },
                    { en: '#editor-modal .modal-content', t: '3. Elegir sus juegos', x: 'Así se ve al agregar uno. Tocá los juegos que lleva y poné cuántos de cada uno: el total se suma solo. Si juega otra cosa, no elijas ningún juego y escribí el importe a mano.',
                        antes: function () { if (window.abrirEditor) window.abrirEditor('Cliente de ejemplo'); }, despues: function () { tocar('#editor-btn-cancel'); } },
                    { en: '#lista-fijos-container', t: 'Tus fijos', x: 'La lista de todos los clientes fijos, con sus juegos y lo que pagan por semana. Con el lápiz los cambiás.' },
                    { en: '#resumen-fijos', t: 'El total', x: 'Cuántos clientes fijos hay y cuánto suman entre todos.' },
                    { en: '#cargar-rapido-btn', t: '4. Cargar la semana', x: 'Anota un <b>fiado</b> a cada cliente de la lista, todos juntos. Te pregunta en qué día y te pide confirmar. <b>Ojo:</b> tocalo una sola vez por semana. Si lo hacés dos veces, se anotan dos veces.' },
                    { t: 'Después de cargarlos', x: 'Los fiados aparecen en <b>Registrar</b> con la etiqueta FIJO. Cuando el cliente te paga, lo anotás como cualquier pago.' }
                ];
            }
        },

        pagoscentro: {
            nombre: 'Pagos Centro', icono: 'fas fa-landmark', url: 'pagoscentro.html',
            intro: 'Acá hacés la cuenta con el centro: cuánto hay que pagar, con qué lo pagás y cómo queda el saldo.',
            pasos: function () {
                return [
                    pasoFecha('.fila-fecha .fp', 'Cada pago queda guardado en su fecha. Poné el día en que le pagás al centro.'),
                    { en: '.main-layout > .column:nth-child(1)', t: '1. Lo que hay que pagar', x: 'Completá los importes de la liquidación:', lista: [
                        ['Pases', 'El importe de Quiniela y de Quini 6. Suman a lo que hay que pagar.'],
                        ['Premios', 'Los premios de cada juego. Se descuentan.'],
                        ['Arrastre', 'Se llena solo con el saldo que quedó la última vez, si debías o si tenías a favor.'],
                        ['Pagó el centro', 'La plata que el centro te pagó a vos. Suma.']
                    ] },
                    { en: '#liquidacion-total-box', t: 'Total', x: 'Lo que hay que pagarle al centro, con los premios y el arrastre ya incluidos.' },
                    { en: '.cash-calculator-column', t: '2. Contar el efectivo', x: 'Poné cuántos billetes de cada valor vas a entregar y se suman solos. En CAMBIO va directo el importe de las monedas. Con <b>Poner en cero</b> empezás de nuevo.' },
                    { en: '.cash-movements-column', t: '3. Lo que no es efectivo', x: 'Lo demás que forma parte del pago: jugadas, premios, transferencias y tres lugares para otras cosas. Todo se suma al efectivo que contaste.' },
                    { en: '#pago-centro-box', t: 'Pago al centro', x: 'El total que estás entregando: el efectivo más lo que pusiste en Movimientos de Caja.' },
                    { en: '#saldo-box', t: 'El saldo', x: 'La diferencia entre lo que había que pagar y lo que pagaste. Pasa sola al próximo pago.', lista: [
                        [punto('#c62828'), '<b>Debe:</b> pagaste de menos.'],
                        [punto('#2e7d32'), '<b>Saldo a favor:</b> pagaste de más.'],
                        [punto('#424a57'), '<b>Saldo en $0:</b> quedó justo.']
                    ] },
                    { en: '#export-pdf-btn', t: 'PDF', x: 'Todo el pago en una hoja, para imprimir y llevar o guardar de comprobante.' },
                    { t: 'Se guarda solo', x: 'No hay botón de guardar: lo que escribís queda guardado en la fecha que está arriba.' }
                ];
            }
        },

        comisiones: {
            nombre: 'Comisiones', icono: 'fas fa-percent', url: 'comisiones.html', clave: true,
            intro: 'Acá calculás lo que ganás de comisión en el mes. Vos ponés los importes de cada día y el programa descuenta los impuestos.',
            pasos: function () {
                return [
                    { en: '.filtros', t: 'El mes', x: 'Abre siempre en el mes actual. Para ver otro, elegí el mes y el año. El botón PDF arma la hoja del mes.' },
                    { en: '.tabla-com thead', t: 'Qué va en cada columna', x: '', lista: [
                        ['Comisión', 'La comisión de ese día. La escribís vos.'],
                        ['Ing. Brutos', 'El 4,5% de la comisión. Se calcula solo.'],
                        ['Imp. Sellos', 'El impuesto de sellos. Lo escribís vos.'],
                        ['Total diario', 'Lo que te queda ese día, con los dos impuestos descontados.']
                    ] },
                    { en: '#tabla-dias tr', t: 'Un renglón por día', x: 'Tocá el campo, escribí el importe y pasá al siguiente. Se guarda solo. Los días sin cargar se ven en gris.' },
                    { en: '.kpi-grid', t: 'Totales del mes', x: 'La suma de las comisiones, de cada impuesto y, en el último cuadro, las <b>comisiones netas</b>: lo que queda después de los impuestos.' },
                    { en: '.abajo > .section', t: 'Cálculo adicional', x: 'Si vendés mucho, hay una comisión extra:', lista: [
                        ['Recaudación', 'Escribí la recaudación imponible del mes. Según el monto, se aplica un porcentaje.'],
                        ['Terminales', 'Lo que te cobran por las terminales. Se resta.']
                    ] },
                    { en: '#modal-com-adic .modal-content', t: 'Configurar los porcentajes', x: 'Acá ponés a partir de qué monto corresponde cada porcentaje. Se guarda para ese mes, y el mes siguiente arranca con los mismos valores.',
                        antes: function () { tocar('#btn-com-adic'); }, despues: function () { tocar('#btn-cancel-config'); } },
                    { en: '.kpi-card.total', t: 'Total general', x: 'Lo que ganaste en el mes con todo incluido. Abajo está la cuenta detallada, y también te dice si subió o bajó respecto del mes anterior.' }
                ];
            }
        },

        estadisticas: {
            nombre: 'Estadísticas', icono: 'fas fa-chart-bar', url: 'estadisticas.html',
            intro: 'Acá ves cómo viene la agencia, con totales y gráficos. No hay nada para cargar: sale todo de lo que ya anotaste.',
            pasos: function () {
                return [
                    { en: '.filtros', t: 'Qué período ver', x: 'Elegí el mes y el año. En el menú de Mes también está <b>Todo el año</b>. Los números cambian al instante.' },
                    { en: '#kpi-contenedor, #mensaje-no-datos', t: 'Los totales', x: 'Si el mes todavía no tiene nada cargado, acá dice "Sin Datos". Cuando hay, se ven:', lista: [
                        ['Ventas', 'Lo que cargaste como Venta en la Caja Diaria.'],
                        ['Fiados', 'Todo lo que se fió.'],
                        ['Pagos', 'Lo que pagaron los clientes, en efectivo y por transferencia.'],
                        ['Transf.', 'Las jugadas pagadas por transferencia en el momento.'],
                        ['Gastos', 'Los gastos de la agencia, en efectivo y por transferencia.']
                    ] },
                    { en: '.section:has(#grafico-resumen)', t: 'Comparado con antes', x: 'Una barra para cada total. Debajo del nombre dice cuánto cambió respecto del mes anterior: verde si subió, rojo si bajó y azul si quedó igual.' },
                    { en: '.section:has(#grafico-mensual)', t: 'Tendencias del año', x: 'La evolución mes a mes. Tocá un punto para ver el importe exacto.' },
                    { en: '.btn-deudores', t: 'Top deudores', x: 'La lista de los clientes que más te deben. Podés ver 10, 20 o 30.' }
                ];
            }
        },

        configuracion: {
            nombre: 'Configuración', icono: 'fas fa-cog', url: 'config.html',
            intro: 'Acá dejás el programa a tu gusto. Lo que cambies se guarda solo y se aplica en todas las pantallas.',
            pasos: function () {
                var tarj = ventana('ventanaTarjetas'), tur = ventana('ventanaTurnos'), ata = ventana('ventanaAtajos');
                return [
                    { en: '#persoFondos', t: 'El color del programa', x: 'Elegí el color que más te guste, o tocá <b>Personalizado</b> para usar cualquier otro. Cambia el fondo, los botones y los títulos.' },
                    { en: '.perso-grupo:has(#colmovTipos)', t: 'Colores de movimientos y saldos', x: 'El color con el que se reconoce cada tipo: fiado, pago, premio, gasto. Tocá uno para cambiarlo. Con el botón de abajo volvés a los originales.' },
                    { en: '.cfg-dos', t: 'La letra', x: 'Si te cuesta leer, agrandala con <b>A+</b>. Al lado elegís si la querés más fina o más gruesa.' },
                    { en: '.perso-grupo:has(#persoFuentes)', t: 'El tipo de letra', x: 'Cada botón está escrito con su propia letra, para que veas cómo queda.' },
                    { en: '.perso-grupo:has(#persoRendimiento)', t: 'Modo rendimiento', x: 'Si el celular es viejo o la app anda lenta, prendelo. Saca sombras y animaciones para que todo vaya más rápido.' },
                    { en: '.cfg-fila[data-ventana="ventanaLicencia"]', t: 'Licencia', x: 'Cuándo vence tu licencia y los datos para renovarla. Si ya pagaste, entrá y tocá <b>Verificar ahora</b>.' },
                    { en: '#ventanaTarjetas .cfg-ventana-caja', t: 'Tarjetas del inicio', x: 'Apagá las que no uses para que no aparezcan en el inicio. No se borra nada, y las podés volver a prender.', antes: tarj.antes, despues: tarj.despues },
                    { en: '#ventanaTurnos .cfg-ventana-caja', t: 'Horario de los turnos', x: 'A qué hora empieza la Mañana y a qué hora la Tarde. Según eso, Registrar y Caja se abren en el turno que corresponde.', antes: tur.antes, despues: tur.despues },
                    { en: '.cfg-fila[data-ventana="ventanaSonidos"]', t: 'Sonidos', x: 'El volumen de los sonidos del programa. En cero queda en silencio.' },
                    { en: '.cfg-fila[data-ventana="ventanaAgencia"]', t: 'Nombre de la agencia', x: 'El nombre que se ve en el inicio y en los archivos de respaldo.' },
                    { en: '.cfg-fila[data-ventana="ventanaPassword"]', t: 'Contraseña', x: 'La que se pide para borrar movimientos, resetear o eliminar clientes, y entrar a Comisiones. Cambiala por una que solo sepan los encargados, y no la pierdas.' },
                    { en: '.cfg-fila[data-ventana="ventanaTutoriales"]', t: 'Tutoriales', x: 'Para repetir el tutorial de una pantalla, o hacer que vuelvan a aparecer todos. Sirve cuando entra alguien nuevo a trabajar.' },
                    { en: '.cfg-fila[data-ventana="ventanaBorrar"]', t: 'Borrar datos antiguos', x: 'Borra los movimientos, cajas, comisiones y pagos al centro del año que pongas <b>y de todos los anteriores</b>. Los saldos de los clientes no cambian y los totales quedan en Estadísticas. No se puede deshacer: hacé un respaldo antes.' }
                ];
            }
        }
    };
    var ORDEN = ['inicio', 'registrar', 'clientes', 'caja', 'diferencias', 'fijos', 'pagoscentro', 'comisiones', 'estadisticas', 'configuracion'];

    // ---------- Qué se vio ----------
    function leer() {
        var g = null;
        try { g = JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch (e) {}
        if (!g || typeof g !== 'object') g = {};
        if (!g.vistos || typeof g.vistos !== 'object') g.vistos = {};
        return g;
    }
    function guardar(g) { localStorage.setItem(CLAVE, JSON.stringify(g)); }
    function marcarVisto(id) { var g = leer(); if (!g.vistos[id]) { g.vistos[id] = 1; guardar(g); } }
    function omitirTodos() { var g = leer(); g.omitirTodos = true; guardar(g); }

    function pantallaActual() {
        var archivo = location.pathname.split('/').pop() || 'index.html';
        if (archivo === 'control-cliente.html') return new URLSearchParams(location.search).get('vista') === 'registros' ? 'registrar' : 'clientes';
        return ORDEN.filter(function (id) { return PANTALLAS[id].url === archivo; })[0] || null;
    }

    // ---------- Estilo ----------
    function ponerEstilo() {
        if (document.getElementById('estilo-tutorial')) return;
        var st = document.createElement('style');
        st.id = 'estilo-tutorial';
        st.textContent = [
            '#tutorial{position:fixed;inset:0;z-index:100000;overflow:hidden;user-select:none;}',
            '#tutorial *{box-sizing:border-box;margin:0;}',
            '#tutorial .tuto-foco{position:absolute;border-radius:8px 24px 8px 24px;pointer-events:none;outline:3px solid #ffcc00;outline-offset:0;',
            '  box-shadow:0 0 0 9999px rgba(4,6,14,.74) !important;transition:left .22s ease,top .22s ease,width .22s ease,height .22s ease;}',
            '#tutorial.centro .tuto-foco{outline-color:transparent;}',
            '#tutorial .tuto-cartel{position:absolute;width:min(430px,max(320px,44%));max-width:calc(100% - 24px);max-height:calc(100% - 24px);display:flex;flex-direction:column;background:#fff;color:#1b2240;overflow:hidden;outline:none;',
            '  border-radius:8px 30px 8px 30px;box-shadow:0 18px 50px rgba(0,0,0,.6);text-align:left;}',
            '#tutorial .tuto-cab{flex:none;display:flex;align-items:center;gap:12px;padding:11px 20px;color:#fff;background:linear-gradient(to right,rgb(var(--fondo-luz)),color-mix(in oklab,rgb(var(--fondo-luz)),black 38%));}',
            '#tutorial .tuto-cab>span{flex:none;width:32px;height:32px;display:grid;place-items:center;border-radius:50%;background:rgba(255,255,255,.2);font-size:15px;}',
            '#tutorial .tuto-titulo{flex:1;min-width:0;font-size:18px;line-height:1.25;font-weight:var(--peso-negrita,900);}',
            '#tutorial .tuto-num{flex:none;font-size:13px;opacity:.85;}',
            '#tutorial .tuto-avance{flex:none;height:4px;background:#e4e7ee;}',
            '#tutorial .tuto-avance>div{height:100%;background:#ffcc00;transition:width .22s ease;}',
            '#tutorial .tuto-cuerpo{overflow-y:auto;padding:16px 20px 4px;font-size:16px;line-height:1.45;}',
            '#tutorial .tuto-lista{display:grid;grid-template-columns:auto 1fr;gap:8px 12px;margin:10px 0 6px;font-size:15px;line-height:1.35;align-items:start;}',
            '#tutorial .tuto-cuerpo>.tuto-lista:first-child{margin-top:0;}',
            '#tutorial .tuto-et{min-width:34px;max-width:118px;text-align:center;padding:3px 9px;border-radius:4px 12px 4px 12px;background:#eef0f6;color:#1b2240;font-weight:var(--peso-negrita,900);font-size:14px;}',
            '#tutorial .tuto-punto{display:inline-block;width:14px;height:14px;border-radius:50%;vertical-align:-2px;}',
            '#tutorial kbd{display:inline-block;padding:0 7px;border-radius:4px 9px 4px 9px;background:#fff;border:1px solid #b9bfd0;border-bottom-width:2px;color:#1b2240;font-size:.85em;line-height:1.5;white-space:nowrap;}',
            '#tutorial .tuto-pie{flex:none;display:flex;align-items:center;gap:8px;padding:14px 20px 16px;}',
            '#tutorial .tuto-pie button,#tutorial .tuto-todos{font-family:inherit;border:none;cursor:pointer;font-size:15px;padding:9px 18px;font-weight:var(--peso-negrita,900);letter-spacing:0;text-transform:none;width:auto;height:auto;}',
            '#tutorial .tuto-omitir{margin-right:auto;background:none;color:#5b6278;padding-left:4px !important;padding-right:10px !important;text-decoration:none;}',
            '#tutorial .tuto-ant{background:#e4e7ee;color:#1b2240;}',
            '#tutorial .tuto-sig{color:#fff;background:linear-gradient(to right,rgb(var(--fondo-luz)),color-mix(in oklab,rgb(var(--fondo-luz)),black 38%));}',
            '#tutorial button:hover{filter:brightness(1.1);}',
            '#tutorial button:focus-visible{outline:2px solid #ffcc00;outline-offset:2px;}',
            '#tutorial .tuto-todos{flex:none;display:block;margin:-6px auto 14px;background:none;color:#5b6278;font-size:14px;padding:4px 10px;text-decoration:none;}',
            '#tuto-aviso{position:fixed;left:50%;bottom:34px;transform:translateX(-50%);z-index:100000;max-width:90%;padding:11px 22px;background:#fff;color:#1b2240;font-size:15px;border-radius:6px 20px 6px 20px;box-shadow:0 10px 30px rgba(0,0,0,.6);pointer-events:none;}'
        ].join('\n');
        document.head.appendChild(st);
    }

    // ---------- Recorrido ----------
    var abierto = null;   // { id, pasos, i, pedido, raiz, foco, cartel, reloj, antesFoco }

    function visible(el) {
        if (!el || !el.getClientRects().length) return false;
        var r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    }

    // "en" puede llevar varios selectores separados por coma: se usa lo primero que se vea
    function buscar(sel) {
        return Array.prototype.filter.call(document.querySelectorAll(sel), visible)[0] || null;
    }

    function empezar(id, pedido) {
        if (abierto || !PANTALLAS[id]) return;
        ponerEstilo();
        var P = PANTALLAS[id];
        var raiz = document.createElement('div');
        raiz.id = 'tutorial';
        raiz.innerHTML = '<div class="tuto-foco"></div><div class="tuto-cartel" role="dialog" aria-modal="true" aria-labelledby="tuto-titulo" tabindex="-1"></div>';
        document.body.appendChild(raiz);
        var intro = { intro: true, t: id === 'inicio' && !pedido ? '¡Bienvenido!' : 'Tutorial: ' + P.nombre, x: P.intro };
        abierto = {
            id: id, pasos: [intro].concat(P.pasos()), i: -1, pedido: !!pedido, raiz: raiz,
            foco: raiz.querySelector('.tuto-foco'), cartel: raiz.querySelector('.tuto-cartel'), antesFoco: document.activeElement
        };
        // Los clics del cartel no llegan a la pantalla
        ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick', 'contextmenu'].forEach(function (t) {
            raiz.addEventListener(t, function (e) { e.stopPropagation(); if (t === 'contextmenu') e.preventDefault(); });
        });
        raiz.addEventListener('mousedown', function (e) { if (!e.target.closest('button')) e.preventDefault(); });
        raiz.addEventListener('click', function (e) {
            var b = e.target.closest('button[data-que]');
            if (b) hacer(b.dataset.que);
        });
        raiz.addEventListener('wheel', function (e) {
            var c = e.target.closest('.tuto-cuerpo');
            if (!c || c.scrollHeight <= c.clientHeight) e.preventDefault();
        }, { passive: false });
        abierto.reloj = setInterval(ubicar, 150);   // si algo se mueve (letra que carga, ventana que cambia), el foco lo sigue
        mover(1);
    }

    function hacer(que) {
        if (que === 'sig') mover(1);
        else if (que === 'ant') mover(-1);
        else if (que === 'omitir') terminar(true);
        else if (que === 'todos') { omitirTodos(); terminar(true); }
        else if (que === 'fin') terminar(false);
        else if (que === 'volver') {
            var yaEsta = abierto.id === 'configuracion';   // en Configuración no hay que cambiar de pantalla
            terminar(false);
            if (yaEsta) tocar('.cfg-fila[data-ventana="ventanaTutoriales"]');
            else location.href = 'config.html#tutoriales';
        }
    }

    // Los pasos con algo que ya no está o está oculto se saltean
    function mover(paso) {
        var a = abierto, i = a.i;
        while (true) {
            if (a.pasos[i] && a.pasos[i].despues) a.pasos[i].despues();
            i += paso;
            var p = a.pasos[i];
            if (!p) { if (paso > 0) terminar(false); return; }
            // Al volver atrás, la pantalla se deja como estaba en ese paso: se repite lo que se fue preparando hasta ahí
            if (paso < 0) a.pasos.slice(0, i).forEach(function (q) { if (q.antes && !q.despues) q.antes(); });
            if (p.antes) p.antes();
            if (!p.en || buscar(p.en)) break;
            console.warn('Tutorial: no se ve ' + p.en);
        }
        a.i = i;
        dibujar();
    }

    function dibujar() {
        var a = abierto, p = a.pasos[a.i], P = PANTALLAS[a.id], ultimo = a.i === a.pasos.length - 1, total = a.pasos.length - 1;
        var lista = p.lista ? '<div class="tuto-lista">' + p.lista.map(function (f) {
            return '<div class="tuto-et">' + f[0] + '</div><div>' + f[1] + '</div>';
        }).join('') + '</div>' : '';
        var pie = '';
        if (p.intro) pie = '<button type="button" class="tuto-omitir" data-que="omitir">Omitir</button><button type="button" class="tuto-sig" data-que="sig">Empezar</button>';
        else {
            pie = ultimo ? (a.pedido ? '<button type="button" class="tuto-omitir" data-que="volver">Volver a Tutoriales</button>' : '<span class="tuto-omitir"></span>')
                         : '<button type="button" class="tuto-omitir" data-que="omitir">Omitir</button>';
            pie += '<button type="button" class="tuto-ant" data-que="ant">Anterior</button>' +
                   '<button type="button" class="tuto-sig" data-que="' + (ultimo ? 'fin' : 'sig') + '">' + (ultimo ? 'Terminar' : 'Siguiente') + '</button>';
        }
        a.cartel.innerHTML =
            '<div class="tuto-cab"><span><i class="' + P.icono + '"></i></span><div class="tuto-titulo" id="tuto-titulo">' + p.t + '</div>' +
            (p.intro ? '' : '<div class="tuto-num">' + a.i + ' de ' + total + '</div>') + '</div>' +
            '<div class="tuto-avance"><div style="width:' + (a.i / total * 100) + '%"></div></div>' +
            '<div class="tuto-cuerpo sin-formato">' + (p.x ? '<div>' + p.x + '</div>' : '') + lista + '</div>' +
            '<div class="tuto-pie">' + pie + '</div>' +
            (p.intro && !a.pedido ? '<button type="button" class="tuto-todos" data-que="todos">Omitir los tutoriales de todas las pantallas</button>' : '');
        a.raiz.classList.toggle('centro', !p.en);
        a.ultimo = '';
        if (p.en) traerALaVista(buscar(p.en));
        ubicar();
        a.cartel.focus({ preventScroll: true });
    }

    // Medidas en px del cartel: con el tamaño de letra (zoom en <html>) no son los mismos px que da el navegador
    function medidas() {
        var r = abierto.raiz.getBoundingClientRect();
        return { k: (r.width / abierto.raiz.offsetWidth) || 1, an: abierto.raiz.offsetWidth, al: abierto.raiz.offsetHeight };
    }

    function traerALaVista(el) {
        el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
        var m = medidas(), r = el.getBoundingClientRect(), libre = m.al - r.height / m.k;
        var alto = abierto.cartel.offsetHeight + 40;
        // Si centrado no queda lugar para el cartel, se sube (o se baja) lo que se explica
        if (libre / 2 < alto && r.width / m.k > m.an - abierto.cartel.offsetWidth - 60) {
            var margen = libre > alto ? 20 * m.k : 0;
            window.scrollBy({ top: (r.top - margen) / m.k, behavior: 'instant' });
        }
    }

    function ubicar() {
        var a = abierto;
        if (!a || a.i < 0) return;
        var p = a.pasos[a.i], m = medidas(), c = a.cartel, f = a.foco, ca = c.offsetWidth, cl = c.offsetHeight, M = 12, S = 16;
        var el = p.en && buscar(p.en), caja = null;
        if (el) {
            var r = el.getBoundingClientRect(), b = 6;
            var x1 = Math.max(4, r.left / m.k - b), y1 = Math.max(4, r.top / m.k - b);
            caja = { x: x1, y: y1, x2: Math.min(m.an - 4, r.right / m.k + b), y2: Math.min(m.al - 4, r.bottom / m.k + b) };
        }
        var firma = [m.an, m.al, ca, cl, caja && [caja.x, caja.y, caja.x2, caja.y2].map(Math.round)].join();
        if (firma === a.ultimo) return;
        a.ultimo = firma;

        var x, y;
        var limitar = function (v, tam, max) { return Math.max(M, Math.min(v, max - tam - M)); };
        if (!caja) {
            f.style.cssText = 'left:' + m.an / 2 + 'px;top:' + m.al / 2 + 'px;width:0;height:0';
            x = (m.an - ca) / 2; y = (m.al - cl) / 2;
        } else {
            f.style.cssText = 'left:' + caja.x + 'px;top:' + caja.y + 'px;width:' + Math.max(0, caja.x2 - caja.x) + 'px;height:' + Math.max(0, caja.y2 - caja.y) + 'px';
            var cx = limitar((caja.x + caja.x2 - ca) / 2, ca, m.an), cy = limitar((caja.y + caja.y2 - cl) / 2, cl, m.al);
            var der = m.an - ca - 24, aba = m.al - cl - 24;
            // Abajo, arriba, derecha, izquierda y las esquinas: el primero que no tape lo que se explica, o el que menos tape
            var mejor = null;
            [[cx, caja.y2 + S], [cx, caja.y - S - cl], [caja.x2 + S, cy], [caja.x - S - ca, cy], [der, aba], [24, aba], [der, 24], [24, 24]].forEach(function (l) {
                var lx = limitar(l[0], ca, m.an), ly = limitar(l[1], cl, m.al);
                var tapa = Math.max(0, Math.min(lx + ca, caja.x2) - Math.max(lx, caja.x)) * Math.max(0, Math.min(ly + cl, caja.y2) - Math.max(ly, caja.y));
                if (!mejor || tapa < mejor.tapa) mejor = { x: lx, y: ly, tapa: tapa };
            });
            x = mejor.x; y = mejor.y;
        }
        c.style.left = Math.max(M, x) + 'px';
        c.style.top = Math.max(M, y) + 'px';
    }

    function terminar(omitido) {
        var a = abierto;
        if (!a) return;
        var p = a.pasos[a.i];
        if (p && p.despues) p.despues();
        // La pantalla queda en la pestaña y el tipo con los que abre
        if (a.id === 'registrar') { tocar('.tab[data-tab="principal"]'); tocar('.reg-tipo[data-tipo="fiado"]'); }
        if (a.id === 'clientes') tocar('.tab[data-tab="clientes"]');
        if (a.id === 'caja') tocar('.caja-tabs .tab[data-caja="efectivo"]');
        clearInterval(a.reloj);
        a.raiz.remove();
        abierto = null;
        marcarVisto(a.id);
        window.scrollTo({ top: 0, behavior: 'instant' });
        if (a.antesFoco && a.antesFoco !== document.body && visible(a.antesFoco)) a.antesFoco.focus({ preventScroll: true });
        if (omitido && !a.pedido) avisar('Podés verlo cuando quieras en Configuración, en <b>Tutoriales</b>.');
    }

    function avisar(html) {
        var d = document.createElement('div');
        d.id = 'tuto-aviso'; d.innerHTML = html;
        document.body.appendChild(d);
        setTimeout(function () { d.remove(); }, 5000);
    }

    // ---------- Teclado: mientras está abierto, ninguna tecla llega al programa ----------
    // (en window y en captura: va antes que los atajos de Registrar y los de cada pantalla)
    function alTeclear(e) {
        if (!abierto) return;
        e.stopImmediatePropagation();
        e.preventDefault();
        if (e.type !== 'keydown' || e.ctrlKey || e.altKey || e.metaKey) return;
        var botones = Array.prototype.slice.call(abierto.cartel.querySelectorAll('button')), i = botones.indexOf(document.activeElement);
        if (e.key === 'Tab') { botones[(i + (e.shiftKey ? -1 : 1) + botones.length) % botones.length].focus(); return; }
        if (e.repeat) return;
        if (e.key === 'Escape') hacer('omitir');
        else if (e.key === 'ArrowLeft') { if (abierto.i > 0) hacer('ant'); }
        else if (e.key === 'ArrowRight') { if (abierto.i < abierto.pasos.length - 1) hacer('sig'); }
        else if (e.key === 'Enter' || e.key === ' ') hacer(i >= 0 ? botones[i].dataset.que : abierto.i === abierto.pasos.length - 1 ? 'fin' : 'sig');
    }
    ['keydown', 'keypress', 'keyup'].forEach(function (t) { window.addEventListener(t, alTeclear, true); });
    // Si la pantalla quiere llevar el cursor a un campo, vuelve al cartel
    window.addEventListener('focusin', function (e) {
        if (abierto && !abierto.raiz.contains(e.target)) abierto.cartel.focus({ preventScroll: true });
    }, true);

    // ---------- Arranque ----------
    function hayVentanaAbierta() {
        return ['#custom-modal', '#password-modal', '#respaldo-modal', '#extra-modal', '.cfg-ventana.abierta'].some(function (s) { return visible($(s)); });
    }
    // Espera a que no haya ningún cartel del programa (ej. el que pide el nombre de la agencia la primera vez)
    function cuandoEsteLibre(hacerlo) {
        var libres = 0;
        var t = setInterval(function () {
            libres = hayVentanaAbierta() ? 0 : libres + 1;
            if (libres < 3) return;
            clearInterval(t);
            hacerlo();
        }, 200);
    }

    function iniciar() {
        var id = pantallaActual();
        if (!id) return;
        var pedido = sessionStorage.getItem(PEDIDO);
        if (pedido) sessionStorage.removeItem(PEDIDO);
        if (pedido === id) { cuandoEsteLibre(function () { empezar(id, true); }); return; }

        // Antes de decidir se esperan las preferencias de la base (personalizar.js las copia y, si cambiaron, recarga la pantalla)
        var listo = function () {
            var g = leer();
            if (g.omitirTodos || g.vistos[id]) return;
            cuandoEsteLibre(function () { empezar(id, false); });
        };
        var ipc = null;
        try { ipc = require('electron').ipcRenderer; } catch (e) {}
        if (!ipc) { listo(); return; }
        ipc.invoke('get-config', CLAVE_BD).then(listo, listo);
    }

    window.Tutorial = {
        // Para la lista de Configuración
        lista: function () {
            var g = leer();
            return ORDEN.map(function (id) {
                var P = PANTALLAS[id];
                return { id: id, nombre: P.nombre, icono: P.icono, clave: !!P.clave, visto: !!g.vistos[id] };
            });
        },
        // Va a esa pantalla y abre su tutorial
        pedir: function (id) {
            sessionStorage.setItem(PEDIDO, id);
            var hoja = PANTALLAS[id].url;
            if (pantallaActual() === id) location.reload(); else location.href = hoja;
        },
        // Todos vuelven a aparecer solos, como la primera vez
        reiniciar: function () { guardar({ vistos: {} }); },
        omitidos: function () { return !!leer().omitirTodos; }
    };

    if (document.readyState === 'complete') iniciar();
    else window.addEventListener('load', iniciar);
})();
