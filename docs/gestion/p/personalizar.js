/* =========================================================
   PREFERENCIAS EN LA BASE DE DATOS (dic 2026)
   Todo lo que el programa guarda en esta PC (localStorage: fondo, letra,
   colores de movimientos, atajos, orden de tarjetas y pestañas, volumen...)
   se copia también a la base de datos (tabla configuraciones, clave
   'preferencias_pc'), así viaja con los respaldos y con el programa a otra PC.
   - Cada cambio se sube solo a la base (300 ms después).
   - Al abrir una pantalla se lee la base: si tiene algo distinto (ej. después
     de restaurar un respaldo o en una PC nueva) se copia acá y se recarga una vez.
   No se copian datos del momento: turno del día y últimos archivos de respaldo.
   ========================================================= */
(function () {
    var ipc;
    try { ipc = require('electron').ipcRenderer; } catch (e) { return; }
    if (!ipc || !window.localStorage) return;

    var CLAVE_BD = 'preferencias_pc';
    var NO_GUARDAR = /^(turnoDelDia|respaldo_)/;
    var setOriginal = Storage.prototype.setItem;
    var removeOriginal = Storage.prototype.removeItem;
    var cargado = false, pendiente = false, timer = null;

    function juntar() {
        var o = {};
        for (var i = 0; i < localStorage.length; i++) {
            var k = localStorage.key(i);
            if (k != null && !NO_GUARDAR.test(k)) o[k] = localStorage.getItem(k);
        }
        return o;
    }
    function subir() {
        if (!cargado) { pendiente = true; return; }
        clearTimeout(timer);
        timer = setTimeout(function () {
            ipc.invoke('save-config', { clave: CLAVE_BD, valor: JSON.stringify(juntar()) }).catch(function () {});
        }, 300);
    }

    Storage.prototype.setItem = function (k, v) {
        setOriginal.call(this, k, v);
        if (this === window.localStorage && !NO_GUARDAR.test(String(k))) subir();
    };
    Storage.prototype.removeItem = function (k) {
        removeOriginal.call(this, k);
        if (this === window.localStorage && !NO_GUARDAR.test(String(k))) subir();
    };
    // Si ya se está saliendo de la pantalla (ej. se tocó Inicio/Volver), no recargar:
    // la recarga cancelaba el cambio de pantalla y había que tocar Volver otra vez.
    var saliendo = false;
    window.addEventListener('pagehide', function () { saliendo = true; });
    // Al salir de la pantalla: subir lo que haya quedado pendiente
    window.addEventListener('beforeunload', function () {
        saliendo = true;
        if (timer) { clearTimeout(timer); ipc.invoke('save-config', { clave: CLAVE_BD, valor: JSON.stringify(juntar()) }).catch(function () {}); }
    });

    ipc.invoke('get-config', CLAVE_BD).then(function (r) {
        // Si la base no respondió bien, no se toca nada (ni se sube, para no pisarla)
        if (!r || !r.success) return;
        var bd = null;
        try { bd = r && r.success && r.valor ? JSON.parse(r.valor) : null; } catch (e) { bd = null; }
        if (!bd || typeof bd !== 'object') {
            // Primera vez: la base todavía no tiene preferencias, se suben las de esta PC
            cargado = true; subir(); return;
        }
        var local = juntar(), cambio = false;
        Object.keys(bd).forEach(function (k) {
            if (NO_GUARDAR.test(k) || typeof bd[k] !== 'string') return;
            if (local[k] !== bd[k]) { setOriginal.call(localStorage, k, bd[k]); cambio = true; }
        });
        cargado = true;
        if (pendiente) subir();
        if (cambio) {
            // Se recarga UNA vez por cada versión distinta de la base (nunca en bucle)
            var marca = String(r.valor.length) + ':' + r.valor.slice(0, 40) + r.valor.slice(-40);
            if (!saliendo && sessionStorage.getItem('prefsBD') !== marca) {
                sessionStorage.setItem('prefsBD', marca);
                location.reload();
            }
        }
    }).catch(function () { cargado = true; if (pendiente) subir(); });
})();

/* =========================================================
   BOTÓN INICIO / VOLVER (.btn-volver) que a veces no andaba
   Es un link (<a>) y Chromium deja "arrastrar" los links: si el mouse se
   movía apenas al hacer clic, empezaba un arrastre y el clic se perdía.
   - Se le saca el arrastre (como a las tarjetas del inicio).
   - Si se apretó y soltó sobre el botón, se cambia de pantalla aunque el
     navegador no haya mandado el clic.
   ========================================================= */
(function () {
    var SEL = 'a.btn-volver[href]';
    var st = document.createElement('style');
    st.textContent = SEL + '{-webkit-user-drag:none;user-select:none;}';
    (document.head || document.documentElement).appendChild(st);

    var apretado = null, yendo = false;
    function ir(a) {
        if (yendo) return;
        yendo = true;
        setTimeout(function () { yendo = false; }, 1500);   // por si la pantalla no cambió
        window.location.href = a.href;
    }
    document.addEventListener('dragstart', function (e) {
        if (e.target && e.target.closest && e.target.closest(SEL)) e.preventDefault();
    }, true);
    document.addEventListener('pointerdown', function (e) {
        apretado = (e.button === 0 && e.target && e.target.closest) ? e.target.closest(SEL) : null;
    }, true);
    document.addEventListener('pointerup', function (e) {
        var a = apretado; apretado = null;
        if (!a || e.button !== 0 || e.ctrlKey || e.shiftKey || e.metaKey) return;
        var r = a.getBoundingClientRect();
        // con zoom en <html> las medidas pueden no coincidir: se acepta también si el elemento bajo el mouse es el botón
        var bajo = e.target && e.target.closest ? e.target.closest(SEL) : null;
        if (bajo === a || (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom)) ir(a);
    }, true);
    document.addEventListener('click', function (e) {
        var a = e.target && e.target.closest ? e.target.closest(SEL) : null;
        if (!a || e.button !== 0 || e.ctrlKey || e.shiftKey || e.metaKey) return;
        e.preventDefault();
        ir(a);
    }, true);
})();

/* =========================================================
   PERSONALIZACIÓN: color de fondo, fuente, tamaño y grosor.
   Lo elegido se guarda en esta PC (localStorage) y se aplica
   al abrir cada pantalla. Se cambia en Configuración > Personalización.
   ========================================================= */
(function () {
    var CLAVE = 'personalizacion';

    var FONDOS = {
        azul:     { nombre: 'Índigo', luz: '57, 73, 171', luz2: '37, 47, 111', base: '#070915' },  // #3949ab
        rojo:     { nombre: 'Carmesí', luz: '198, 40, 40', luz2: '129, 26, 26', base: '#180505' },
        verde:    { nombre: 'Verde', luz: '46, 125, 50', luz2: '30, 81, 33', base: '#060f06' },
        violeta:  { nombre: 'Púrpura', luz: '123, 31, 162', luz2: '80, 20, 105', base: '#0f0413' },
        naranja:  { nombre: 'Naranja', luz: '230, 81, 0', luz2: '150, 53, 0', base: '#1c0a00' },
        celeste:  { nombre: 'Turquesa', luz: '0, 131, 143', luz2: '0, 85, 93', base: '#001011' },
        dorado:   { nombre: 'Dorado', luz: '199, 145, 0', luz2: '129, 94, 0', base: '#181100' },
        gris:     { nombre: 'Azul gris', luz: '84, 110, 122', luz2: '55, 72, 79', base: '#0a0d0f' },
        madera:   { nombre: 'Madera (anterior)' }
    };

    // Color elegido a mano (Personalizado): arma luz, luz oscura y base desde un #hex
    function colorDesdeHex(hex) {
        var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
        var n = parseInt(m ? m[1] : '3949ab', 16);
        var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
        function mult(k) { return [Math.round(r * k), Math.round(g * k), Math.round(b * k)]; }
        var osc = mult(0.7), base = mult(0.12);
        return {
            luz: r + ', ' + g + ', ' + b,
            luz2: osc.join(', '),
            base: 'rgb(' + base.join(', ') + ')'
        };
    }

    var FUENTES = ['Nunito', 'Inter', 'Montserrat', 'Poppins', 'Roboto', 'Open Sans', 'Raleway', 'Quicksand', 'Rubik', 'Segoe UI'];

    var GROSORES = {
        normal:  { nombre: 'Normal',       normal: 400, negrita: 700 },
        medio:   { nombre: 'Semi negrita', normal: 600, negrita: 800 },
        negrita: { nombre: 'Negrita',      normal: 700, negrita: 900 }
    };

    var PREDETERMINADO = { fondo: 'azul', fuente: 'Nunito', tamano: 1.12, grosor: 'negrita', rendimiento: false };

    function leer() {
        try {
            var g = JSON.parse(localStorage.getItem(CLAVE) || '{}');
            return Object.assign({}, PREDETERMINADO, g);
        } catch (e) { return Object.assign({}, PREDETERMINADO); }
    }

    function aplicar(cfg) {
        var r = document.documentElement;
        var f = cfg.fondo === 'personalizado' ? colorDesdeHex(cfg.colorPropio) : (FONDOS[cfg.fondo] || FONDOS.azul);
        if (cfg.fondo === 'madera') {
            r.setAttribute('data-fondo', 'madera');
        } else {
            r.removeAttribute('data-fondo');
            r.style.setProperty('--fondo-luz', f.luz);
            r.style.setProperty('--fondo-luz2', f.luz2);
            r.style.setProperty('--fondo-base', f.base);
        }
        r.style.setProperty('--fuente-programa', "'" + cfg.fuente + "'");
        r.style.setProperty('--tamano-programa', String(cfg.tamano));
        var g = GROSORES[cfg.grosor] || GROSORES.negrita;
        r.style.setProperty('--peso-normal', String(g.normal));
        r.style.setProperty('--peso-negrita', String(g.negrita));
        // Modo rendimiento: barba.css saca fondo dibujado, sombras, desenfoques y animaciones
        if (cfg.rendimiento) r.setAttribute('data-rendimiento', '');
        else r.removeAttribute('data-rendimiento');
    }

    function guardar(cfg) {
        localStorage.setItem(CLAVE, JSON.stringify(cfg));
        aplicar(cfg);
    }

    function restablecer() {
        localStorage.removeItem(CLAVE);
        aplicar(PREDETERMINADO);
        return Object.assign({}, PREDETERMINADO);
    }

    // ---------- COLORES POR TIPO DE MOVIMIENTO Y SALDO ----------
    // Se eligen en Configuración > Personalización > "Colores de movimientos".
    // Cada uno queda como variable CSS en <html> (ej. --tipo-fiado) y barba.css arma
    // de ahí el tono oscuro (--tipo-fiado-osc) y el claro (--tipo-fiado-claro).
    var CLAVE_COLORES = 'coloresMovimientos';
    var COLORES_TIPO = {
        fiado:      { nombre: 'Fiados',                  color: '#424a57', variable: '--tipo-fiado' },
        pago:       { nombre: 'Pagos efectivo',          color: '#2e7d32', variable: '--tipo-pago' },
        pagoTransf: { nombre: 'Pagos transferencia',     color: '#0277bd', variable: '--tipo-pagotransf' },
        ventaTransf:{ nombre: 'Ventas por transferencia',color: '#7b1fa2', variable: '--tipo-ventatransf' },
        premio:     { nombre: 'Premios descontados',     color: '#e67300', variable: '--tipo-premio' },
        gasto:      { nombre: 'Gastos',                  color: '#7a1f3d', variable: '--tipo-gasto' },
        retiro:     { nombre: 'Retiros de saldo',        color: '#c2185b', variable: '--tipo-retiro' },
        favor:      { nombre: 'Saldo a favor',           color: '#2e7d32', variable: '--saldo-favor' },
        deudor:     { nombre: 'Saldo deudor',            color: '#c62828', variable: '--saldo-deudor' },
        cero:       { nombre: 'Saldo en 0',              color: '#757b87', variable: '--saldo-cero' }
    };
    function hexValido(h) { return /^#[0-9a-f]{6}$/i.test(String(h || '').trim()); }
    function leerColores() {
        var g = {};
        try { g = JSON.parse(localStorage.getItem(CLAVE_COLORES) || '{}'); } catch (e) {}
        if (String(g.gasto).toLowerCase() === '#795548') delete g.gasto; // marrón: era el predeterminado de Gastos antes del bordó
        var r = {};
        Object.keys(COLORES_TIPO).forEach(function (k) { r[k] = hexValido(g[k]) ? g[k].trim() : COLORES_TIPO[k].color; });
        return r;
    }
    function aplicarColores(c) {
        var r = document.documentElement;
        Object.keys(COLORES_TIPO).forEach(function (k) { r.style.setProperty(COLORES_TIPO[k].variable, c[k] || COLORES_TIPO[k].color); });
    }
    function guardarColores(c) {
        localStorage.setItem(CLAVE_COLORES, JSON.stringify(c));
        aplicarColores(leerColores());
    }
    function restablecerColores() {
        localStorage.removeItem(CLAVE_COLORES);
        var c = leerColores();
        aplicarColores(c);
        return c;
    }
    // Para los PDF (jsPDF): color de un tipo como [r, g, b]. oscurecer 0..1 lo mezcla con negro.
    function colorRGB(clave, oscurecer) {
        var hex = leerColores()[clave] || '#000000';
        var n = parseInt(hex.slice(1), 16), k = 1 - (oscurecer || 0);
        return [Math.round(((n >> 16) & 255) * k), Math.round(((n >> 8) & 255) * k), Math.round((n & 255) * k)];
    }

    // ---------- ATAJOS DE TECLADO (Control de Clientes > Ingresos) ----------
    // 'atajos2': al cambiar el orden de las teclas (dic 2026) se dejó de usar lo guardado en 'atajos'
    var CLAVE_ATAJOS = 'atajos2';
    var ATAJOS = {
        fiado:         { nombre: 'Fiado',                   tecla: 'F1' },
        pago:          { nombre: 'Pago efectivo',           tecla: 'F2' },
        pagoTransf:    { nombre: 'Pago transferencia',      tecla: 'F3' },
        premio:        { nombre: 'Premio descontado',       tecla: 'F4' },
        retiro:        { nombre: 'Retiro de saldo',         tecla: 'F5' },
        transferencia: { nombre: 'Venta por transferencia', tecla: 'F6' },
        gastos:        { nombre: 'Gasto',                   tecla: 'F7' }
    };
    // Se puede usar cualquier tecla, sola o con Ctrl / Alt / Shift, menos las que hacen falta para cargar datos.
    var TECLAS_RESERVADAS = ['Enter', 'Tab', 'Escape', 'Backspace', 'Delete', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
    var COMBINACIONES_RESERVADAS = ['Ctrl+A', 'Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+Y', 'Ctrl+Z', 'Ctrl+R', 'Ctrl+W', 'Alt+F4'];
    var TECLAS_SIN_USO = ['Control', 'Shift', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'NumLock', 'ScrollLock', 'Dead', 'Process', 'Unidentified'];
    var NOMBRES_TECLA = { ' ': 'Espacio', Home: 'Inicio', End: 'Fin', PageUp: 'Re Pág', PageDown: 'Av Pág', Insert: 'Insert', Pause: 'Pausa', ContextMenu: 'Menú' };

    // Nombre de la tecla apretada ("F1", "T", "Ctrl+T", "Num +"); '' si sola no sirve (Ctrl, Shift, Bloq Mayús...)
    function nombreTecla(e) {
        if (!e.key || TECLAS_SIN_USO.indexOf(e.key) >= 0 || e.metaKey) return '';
        var altGr = !!(e.getModifierState && e.getModifierState('AltGraph'));   // AltGr+2 = "@", no es Ctrl+Alt
        var ctrl = e.ctrlKey && !altGr, alt = e.altKey && !altGr;
        var caracter = e.key.length === 1;
        var n = NOMBRES_TECLA[e.key] || (caracter ? e.key.toUpperCase() : e.key);
        if (caracter && /^Numpad/.test(e.code || '')) n = 'Num ' + n;
        var shift = e.shiftKey && (!caracter || e.key === ' ' || ctrl || alt);
        return (ctrl ? 'Ctrl+' : '') + (alt ? 'Alt+' : '') + (shift ? 'Shift+' : '') + n;
    }
    function teclaReservada(e) {
        return TECLAS_RESERVADAS.indexOf(e.key) >= 0 || COMBINACIONES_RESERVADAS.indexOf(nombreTecla(e)) >= 0;
    }
    // true si esa tecla está escribiendo en el campo: ahí el atajo no tiene que saltar.
    // En los montos solo se escriben números, así que las letras sí funcionan como atajo.
    function teclaEscribe(e) {
        var el = e.target;
        if (!el || !e.key || e.key.length !== 1) return false;
        if (/^Numpad(Add|Subtract|Multiply|Divide)$/.test(e.code || '')) return false;
        var altGr = !!(e.getModifierState && e.getModifierState('AltGraph'));
        if ((e.ctrlKey || e.altKey) && !altGr) return false;
        if (el.isContentEditable || el.nodeName === 'TEXTAREA') return true;
        if (el.nodeName !== 'INPUT' || /^(checkbox|radio|button|submit|range|color)$/.test(el.type)) return false;
        return /^monto/i.test(el.id) ? /[\d.,\-]/.test(e.key) : true;
    }

    function leerAtajos() {
        var r = {};
        var g = {};
        try { g = JSON.parse(localStorage.getItem(CLAVE_ATAJOS) || '{}'); } catch (e) {}
        Object.keys(ATAJOS).forEach(function (k) { r[k] = g[k] || ATAJOS[k].tecla; });
        return r;
    }
    function guardarAtajos(a) { localStorage.setItem(CLAVE_ATAJOS, JSON.stringify(a)); }
    function restablecerAtajos() {
        localStorage.removeItem(CLAVE_ATAJOS);
        return leerAtajos();
    }


    // ===== Formato de montos =====
    // Saca ",00" cuando el monto es entero y muestra los decimales al 80% cuando los hay.
    // Se aplica solo al texto visible (no toca inputs). Para excluir algo: class="sin-formato".
    var RE_MONTO = /(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})(?![\d,])/g;
    var SALTEAR = { INPUT: 1, TEXTAREA: 1, SELECT: 1, OPTION: 1, SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TITLE: 1 };

    function formatoMonto(n) {
        var num = Number(n) || 0;
        var neg = num < 0;
        var partes = Math.abs(num).toFixed(2).split('.');
        var entero = partes[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
        return (neg ? '-' : '') + entero + (partes[1] === '00' ? '' : ',' + partes[1]);
    }
    function textoMonto(t) {
        return String(t).replace(RE_MONTO, function (m, e, d) { return d === '00' ? e : m; });
    }
    function seSaltea(el) {
        for (; el && el.nodeType === 1; el = el.parentNode) {
            if (SALTEAR[el.nodeName] || el.isContentEditable) return true;
            if (el.classList && (el.classList.contains('sin-formato') || el.classList.contains('decimales'))) return true;
        }
        return false;
    }
    function formatearNodoTexto(nodo) {
        var t = nodo.nodeValue;
        if (!t || t.indexOf(',') < 0 || !nodo.parentNode || seSaltea(nodo.parentNode)) return;
        RE_MONTO.lastIndex = 0;
        if (!RE_MONTO.test(t)) return;
        RE_MONTO.lastIndex = 0;
        var frag = document.createDocumentFragment();
        var ultimo = 0, m, cambio = false;
        while ((m = RE_MONTO.exec(t))) {
            // no tocar números pegados a otro dígito/punto por delante (ej. códigos)
            var antes = t.charAt(m.index - 1);
            if (antes && /[\d.,]/.test(antes)) continue;
            frag.appendChild(document.createTextNode(t.slice(ultimo, m.index) + m[1]));
            if (m[2] !== '00') {
                var sp = document.createElement('span');
                sp.className = 'decimales';
                sp.textContent = ',' + m[2];
                frag.appendChild(sp);
            }
            ultimo = m.index + m[0].length;
            cambio = true;
        }
        if (!cambio) return;
        frag.appendChild(document.createTextNode(t.slice(ultimo)));
        nodo.parentNode.replaceChild(frag, nodo);
    }
    function formatearMontos(raiz) {
        raiz = raiz || document.body;
        if (!raiz) return;
        if (raiz.nodeType === 3) { formatearNodoTexto(raiz); return; }
        if (raiz.nodeType !== 1 || seSaltea(raiz)) return;
        var w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, null), lista = [], n;
        while ((n = w.nextNode())) lista.push(n);
        lista.forEach(formatearNodoTexto);
    }
    function iniciarFormatoMontos() {
        if (!document.getElementById('estilo-decimales')) {
            var st = document.createElement('style');
            st.id = 'estilo-decimales';
            st.textContent = '.decimales{font-size:.8em;font-weight:inherit;}';
            document.head.appendChild(st);
        }
        formatearMontos(document.body);
        formatearPlaceholders(document.body);
        var pendientes = [], programado = false;
        function anotar(muts) {
            muts.forEach(function (mu) {
                if (mu.type === 'characterData') pendientes.push(mu.target);
                else for (var i = 0; i < mu.addedNodes.length; i++) pendientes.push(mu.addedNodes[i]);
            });
        }
        function procesar() {
            programado = false;
            anotar(obs.takeRecords());   // no perder cambios que llegaron justo antes
            obs.disconnect();
            var p = pendientes; pendientes = [];
            p.forEach(function (x) { if (x.isConnected) { formatearMontos(x); if (x.nodeType === 1) formatearPlaceholders(x); } });
            obs.observe(document.body, { childList: true, subtree: true, characterData: true });
        }
        var obs = new MutationObserver(function (muts) {
            anotar(muts);
            if (!programado) { programado = true; Promise.resolve().then(procesar); }
        });
        obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
    // Campos (inputs): si el programa pone un monto entero como "1.234,00", se muestra "1.234".
    // No se toca mientras se está escribiendo en el campo, ni los campos con class="sin-formato".
    var RE_CERO = /^(-?\$?\s?(?:\d{1,3}(?:\.\d{3})+|\d+)),00$/;
    var TIPOS_TEXTO = { text: 1, search: 1, tel: 1, '': 1 };
    var descValor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    if (descValor && descValor.set) {
        Object.defineProperty(HTMLInputElement.prototype, 'value', {
            configurable: true,
            enumerable: descValor.enumerable,
            get: function () { return descValor.get.call(this); },
            set: function (v) {
                if (typeof v === 'string' && v.slice(-3) === ',00' && TIPOS_TEXTO[this.type] &&
                    document.activeElement !== this && !(this.classList && this.classList.contains('sin-formato'))) {
                    var m = RE_CERO.exec(v);
                    if (m) v = m[1];
                }
                descValor.set.call(this, v);
            }
        });
    }
    // Textos de ejemplo de los campos: "0,00" pasa a "0".
    // Y campos armados con HTML (value="1.500,00"), que no pasan por el setter de arriba.
    function formatearPlaceholders(raiz) {
        if (!raiz || !raiz.querySelectorAll) return;
        var lista = raiz.matches && raiz.matches('[placeholder], input') ? [raiz] : [];
        lista = lista.concat(Array.prototype.slice.call(raiz.querySelectorAll('[placeholder], input')));
        lista.forEach(function (el) {
            var p = el.getAttribute('placeholder');
            if (p && p.indexOf(',00') >= 0) el.setAttribute('placeholder', textoMonto(p));
            if (el.nodeName === 'INPUT' && descValor && TIPOS_TEXTO[el.type]) {
                var v = descValor.get.call(el);
                if (v && v.slice(-3) === ',00') el.value = v;   // el setter saca el ",00"
            }
        });
    }

    /* ---- Horario de los turnos (Configuración > Horario de los turnos) ----
       Lo usan Registrar (control-cliente.html) y Caja. Se guarda la hora en que EMPIEZA cada turno.
       Mañana: desde 'manana' hasta 'tarde'. Tarde: desde 'tarde' hasta 'manana' del día siguiente.
       El día de trabajo cambia cuando empieza la mañana: antes de esa hora sigue siendo el día anterior. */
    var CLAVE_TURNOS = 'horario-turnos';
    var TURNOS_FABRICA = { manana: '05:00', tarde: '15:00' };
    function minutosDe(hhmm) {
        var m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm || ''));
        return m ? +m[1] * 60 + +m[2] : -1;
    }
    function turnosValidos(t) {
        return !!t && minutosDe(t.manana) >= 0 && minutosDe(t.tarde) > minutosDe(t.manana);
    }
    function leerTurnos() {
        try {
            var g = JSON.parse(localStorage.getItem(CLAVE_TURNOS) || 'null');
            if (turnosValidos(g)) return { manana: g.manana, tarde: g.tarde };
        } catch (e) {}
        return { manana: TURNOS_FABRICA.manana, tarde: TURNOS_FABRICA.tarde };
    }
    // Devuelve false (y no guarda nada) si la tarde no empieza después que la mañana
    function guardarTurnos(t) {
        if (!turnosValidos(t)) return false;
        localStorage.setItem(CLAVE_TURNOS, JSON.stringify({ manana: t.manana, tarde: t.tarde }));
        return true;
    }
    function restablecerTurnos() {
        localStorage.removeItem(CLAVE_TURNOS);
        return leerTurnos();
    }
    function turnoPorHora() {
        var t = leerTurnos(), d = new Date(), min = d.getHours() * 60 + d.getMinutes();
        return (min >= minutosDe(t.manana) && min < minutosDe(t.tarde)) ? 'mañana' : 'tarde';
    }
    function fechaJornada() {
        return new Date(Date.now() - minutosDe(leerTurnos().manana) * 60 * 1000);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciarFormatoMontos);
    else iniciarFormatoMontos();

    window.Personalizacion = {
        FONDOS: FONDOS, colorDesdeHex: colorDesdeHex, FUENTES: FUENTES, GROSORES: GROSORES, PREDETERMINADO: PREDETERMINADO,
        leer: leer, guardar: guardar, aplicar: aplicar, restablecer: restablecer,
        ATAJOS: ATAJOS, nombreTecla: nombreTecla, teclaReservada: teclaReservada, teclaEscribe: teclaEscribe,
        leerAtajos: leerAtajos, guardarAtajos: guardarAtajos, restablecerAtajos: restablecerAtajos,
        leerTurnos: leerTurnos, guardarTurnos: guardarTurnos, restablecerTurnos: restablecerTurnos, turnosValidos: turnosValidos,
        turnoPorHora: turnoPorHora, fechaJornada: fechaJornada,
        formatoMonto: formatoMonto, textoMonto: textoMonto, formatearMontos: formatearMontos,
        COLORES_TIPO: COLORES_TIPO, leerColores: leerColores, guardarColores: guardarColores,
        restablecerColores: restablecerColores, aplicarColores: aplicarColores, colorRGB: colorRGB
    };

    aplicar(leer());
    aplicarColores(leerColores());
})();

/* ===== Sonidos: carga sonidos.js en todas las pantallas (ver sonidos.js) ===== */
(function () {
    if (window.Sonidos || document.querySelector('script[data-sonidos]')) return;
    var actual = document.currentScript;
    var s = document.createElement('script');
    s.src = actual && actual.src ? actual.src.replace(/personalizar\.js(\?.*)?$/, 'sonidos.js') : './sonidos.js';
    s.setAttribute('data-sonidos', '');
    (document.head || document.documentElement).appendChild(s);
})();

/* ===== Modal de avisos (modelo A): carga modal-barba.js en todas las pantallas ===== */
(function () {
    if (document.querySelector('script[data-modal-barba]')) return;
    var actual = document.currentScript;
    var s = document.createElement('script');
    s.src = actual && actual.src ? actual.src.replace(/personalizar\.js(\?.*)?$/, 'modal-barba.js') : './modal-barba.js';
    s.setAttribute('data-modal-barba', '');
    (document.head || document.documentElement).appendChild(s);
})();

/* ===== Tutorial de cada pantalla: carga tutorial.js en todas las pantallas (ver tutorial.js) ===== */
(function () {
    if (window.Tutorial || document.querySelector('script[data-tutorial]')) return;
    var actual = document.currentScript;
    var s = document.createElement('script');
    s.src = actual && actual.src ? actual.src.replace(/personalizar\.js(\?.*)?$/, 'tutorial.js') : './tutorial.js';
    s.setAttribute('data-tutorial', '');
    (document.head || document.documentElement).appendChild(s);
})();
