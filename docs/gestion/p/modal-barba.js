/* =========================================================
   MODAL DE AVISOS Y CONFIRMACIÓN — modelo C con fondo blanco
   Lo carga personalizar.js en todas las pantallas.
   No cambia cómo funciona mostrarModal() de cada pantalla:
   solo agrega el ícono y marca el tipo (data-tipo) según el título,
   y barba.css le da los colores:
     ok     = verde   (Éxito, guardado, descarga completa...)
     aviso  = naranja (Atención, falta, sin datos...)
     error  = rojo    (Error, no se pudo...)
     conf   = color de Personalización (preguntas con Cancelar / contraseña)
     info   = color de Personalización (cualquier otro aviso)
   data-peligro = la confirmación borra o reemplaza algo (botón rojo).
   ========================================================= */
(function () {
    var ICONOS = {
        ok:    '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
        aviso: '<path d="M12 6v8"/><path d="M12 18.5v.01"/>',
        error: '<path d="M7 7l10 10M17 7L7 17"/>',
        conf:  '<path d="M9.2 9a3 3 0 1 1 4 2.8c-.8.4-1.2 1-1.2 1.9v.3"/><path d="M12 18v.01"/>',
        info:  '<path d="M12 11v7"/><path d="M12 6.5v.01"/>'
    };

    function sinAcentos(t) {
        return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }
    function seVe(el) {
        return !!el && getComputedStyle(el).display !== 'none';
    }

    function tipoDelModal(modal) {
        var titulo = sinAcentos((modal.querySelector('#modal-title') || {}).textContent);
        var cancelar = modal.querySelector('#modal-btn-cancel');
        var campo = modal.querySelector('#modal-input-container, .modal-input-container');
        var pregunta = seVe(cancelar) || seVe(campo);

        if (/error|no se pudo|fallo|incorrect/.test(titulo)) return 'error';
        if (/exito|exitos|complet|guardad|agregad|actualizad|cargad|quitad|descargad|correct|listo/.test(titulo)) return 'ok';
        if (/atencion|aviso|cuidado|falta|sin datos|advertencia/.test(titulo)) return 'aviso';
        return pregunta ? 'conf' : 'info';
    }

    function esPeligro(modal) {
        var btn = modal.querySelector('#modal-btn-confirm');
        var titulo = sinAcentos((modal.querySelector('#modal-title') || {}).textContent);
        return (btn && btn.classList.contains('btn-danger')) ||
               /elimin|borr|reset|restaur|quitar|vaciar/.test(titulo);
    }

    function actualizar(modal) {
        var caja = modal.querySelector('.modal-content');
        if (!caja) return;
        var tipo = tipoDelModal(modal);
        caja.setAttribute('data-tipo', tipo);
        if (tipo === 'conf' && esPeligro(modal)) caja.setAttribute('data-peligro', '');
        else caja.removeAttribute('data-peligro');
        var svg = caja.querySelector('.modal-icono svg');
        if (svg) svg.innerHTML = ICONOS[tipo];
    }

    function preparar() {
        var modal = document.getElementById('custom-modal');
        if (!modal || modal.hasAttribute('data-barba')) return;
        var caja = modal.querySelector('.modal-content');
        var titulo = modal.querySelector('#modal-title');
        if (!caja || !titulo) return;
        modal.setAttribute('data-barba', '');
        caja.classList.add('modal-barba');

        var icono = document.createElement('div');
        icono.className = 'modal-icono';
        icono.innerHTML = '<span><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" ' +
                          'stroke-linecap="round" stroke-linejoin="round"></svg></span>';
        titulo.parentNode.insertBefore(icono, titulo);

        // Cada vez que el modal se abre (clase "visible"), se recalcula el tipo
        new MutationObserver(function () {
            if (modal.classList.contains('visible')) actualizar(modal);
        }).observe(modal, { attributes: true, attributeFilter: ['class'] });
        actualizar(modal);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', preparar);
    else preparar();
})();
