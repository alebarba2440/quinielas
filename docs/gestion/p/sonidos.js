/* =========================================================
   SONIDOS (estilo moderno): efectos cortos generados en el momento
   (Web Audio, sin archivos ni internet).
   - Toque suave al tocar botones.
   - Éxito / error / aviso al abrir los cartelitos (modal) según su título.
   Lo único que se configura es el volumen (Configuración > Sonidos).
   Volumen en 0 = sin sonido. Se guarda en esta PC (localStorage, clave 'sonidos').
   Uso desde cualquier pantalla: Sonidos.reproducir('exito' | 'error' | 'aviso' | 'clic' | 'abrir' | 'pop')
   ========================================================= */
(function () {
    if (window.Sonidos) return;
    var CLAVE = 'sonidos';
    var PREDETERMINADO = { volumen: 0.5 };

    function leer() {
        var v = PREDETERMINADO.volumen;
        try {
            var g = JSON.parse(localStorage.getItem(CLAVE) || '{}');
            if (typeof g.volumen === 'number') v = g.volumen;
        } catch (e) {}
        return { volumen: Math.max(0, Math.min(1, v)) };
    }
    var cfg = leer();
    function guardar(nueva) { cfg = Object.assign({}, cfg, nueva); localStorage.setItem(CLAVE, JSON.stringify(cfg)); return cfg; }
    function activo() { return cfg.volumen > 0; }
    // Si se cambia en otra ventana, tomar el cambio
    window.addEventListener('storage', function (e) { if (e.key === CLAVE) cfg = leer(); });

    var ctx = null, salida = null;
    function contexto() {
        if (!ctx) {
            var AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;
            ctx = new AC();
            salida = ctx.createGain();
            salida.connect(ctx.destination);
        }
        if (ctx.state === 'suspended') ctx.resume();
        return ctx;
    }

    // Nota redonda con filtro pasa-bajos
    function notaSuave(c, frec, inicio, dur, vol, frecFin, corte) {
        var t = c.currentTime + inicio;
        var o = c.createOscillator(), g = c.createGain(), fl = c.createBiquadFilter();
        o.type = 'sine';
        o.frequency.setValueAtTime(frec, t);
        if (frecFin) o.frequency.exponentialRampToValueAtTime(frecFin, t + Math.min(dur, 0.08));
        fl.type = 'lowpass'; fl.frequency.value = corte || 2500;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(fl); fl.connect(g); g.connect(salida);
        o.start(t); o.stop(t + dur + 0.02);
    }
    // Golpecito de ruido filtrado (clic tipo pantalla táctil)
    var bufRuido = null;
    function toque(c, inicio, dur, vol, frec) {
        if (!bufRuido) {
            bufRuido = c.createBuffer(1, Math.floor(c.sampleRate * 0.05), c.sampleRate);
            var d = bufRuido.getChannelData(0);
            for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        }
        var t = c.currentTime + inicio;
        var src = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
        src.buffer = bufRuido;
        fl.type = 'bandpass'; fl.frequency.value = frec || 3000; fl.Q.value = 1.2;
        g.gain.setValueAtTime(vol, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        src.connect(fl); fl.connect(g); g.connect(salida);
        src.start(t); src.stop(t + dur + 0.01);
    }

    var SONIDOS = {
        clic:  function (c) { toque(c, 0, 0.025, 0.35, 3200); },
        abrir: function (c) { notaSuave(c, 480, 0, 0.12, 0.35, 760, 1800); },
        // Pop tipo burbuja (al entrar a las tarjetas del inicio)
        pop:   function (c) { notaSuave(c, 320, 0, 0.11, 0.7, 1250, 4000); toque(c, 0, 0.018, 0.25, 2200); },
        exito: function (c) { notaSuave(c, 1046.5, 0, 0.14, 0.4, 0, 3000); notaSuave(c, 1318.5, 0.06, 0.14, 0.35, 0, 3000); notaSuave(c, 1568, 0.12, 0.3, 0.35, 0, 3000); },
        aviso: function (c) { notaSuave(c, 740, 0, 0.18, 0.45, 0, 2000); notaSuave(c, 1480, 0, 0.1, 0.1, 0, 3000); },
        error: function (c) { notaSuave(c, 260, 0, 0.16, 0.6, 190, 900); notaSuave(c, 220, 0.14, 0.26, 0.6, 150, 900); }
    };

    var ultimo = {};
    function reproducir(nombre) {
        if (!activo()) return;
        var f = SONIDOS[nombre]; if (!f) return;
        var ahora = Date.now();
        if (ultimo[nombre] && ahora - ultimo[nombre] < 60) return;   // evitar dobles
        ultimo[nombre] = ahora;
        try {
            var c = contexto(); if (!c) return;
            salida.gain.value = cfg.volumen * 0.6;
            f(c);
        } catch (e) { /* sin sonido, no pasa nada */ }
    }

    // ---- Toque suave en botones ----
    var SELECTOR_CLIC = 'button, .btn, a[href], summary, [role="button"], input[type="button"], input[type="submit"], input[type="checkbox"], input[type="radio"], label.perso-switch';
    document.addEventListener('pointerdown', function (e) {
        if (!activo() || e.button !== 0) return;
        var el = e.target && e.target.closest ? e.target.closest(SELECTOR_CLIC) : null;
        if (!el || el.disabled || el.hasAttribute('data-sin-sonido')) return;
        reproducir('clic');
    }, true);

    // ---- Cartelitos (modal): sonido según el título ----
    function tipoPorTitulo(t) {
        t = String(t || '').toLowerCase();
        if (/error|no se pudo|fall[oó]|incorrect/.test(t)) return 'error';
        if (/éxito|exito|exitos|completad|guardad|registrad|eliminad|quitado|bienvenid|descarga|listo/.test(t)) return 'exito';
        return 'aviso';
    }
    function alAbrirse(el) {
        var titulo = el.querySelector && el.querySelector('#modal-title, .modal-title, h2, h3');
        if (titulo && titulo.textContent.trim()) reproducir(tipoPorTitulo(titulo.textContent));
        else reproducir('abrir');
    }
    function iniciarObservador() {
        if (!document.body) return;
        new MutationObserver(function (muts) {
            if (!activo()) return;
            for (var i = 0; i < muts.length; i++) {
                var m = muts[i], el = m.target;
                if (!el.classList || !el.classList.contains('visible')) continue;
                if (/\bvisible\b/.test(m.oldValue || '')) continue;          // ya estaba abierto
                if (!/modal/i.test((el.id || '') + ' ' + el.className)) continue; // solo ventanas tipo modal
                alAbrirse(el);
                break;
            }
        }).observe(document.body, { attributes: true, attributeFilter: ['class'], attributeOldValue: true, subtree: true });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciarObservador);
    else iniciarObservador();

    window.Sonidos = {
        PREDETERMINADO: PREDETERMINADO, SONIDOS: Object.keys(SONIDOS),
        leer: leer, guardar: guardar, reproducir: reproducir
    };
})();
