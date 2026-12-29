// Va primero en cada pantalla: le da a la pantalla el mismo "electron" que tenía en la PC, pero de la app
(function () {
    var N = null;
    try { N = parent !== window && parent.Nucleo; } catch (e) {}
    if (!N) { location.replace('../index.html'); return; }
    var esLicencia = /licencia\.html$/.test(location.pathname);
    if (!N.entra() && !esLicencia) { location.replace('./licencia.html'); return; }
    document.documentElement.classList.add('movil');
    document.documentElement.dataset.pantalla = location.pathname.split('/').pop().replace('.html', '');

    // El resultado se copia para que sea de esta pantalla (como hacía Electron)
    var electron = {
        ipcRenderer: {
            invoke: function () { return N.invoke.apply(N, arguments).then(function (r) { return r === undefined ? r : structuredClone(r); }); },
            send: function () { N.send.apply(N, arguments); }
        },
        shell: { openExternal: function (u) { N.openExternal(u); } }
    };
    window.require = function (n) {
        if (n === 'electron') return electron;
        if (/package\.json$/.test(n)) return { version: N.version };
        throw new Error('No existe ' + n);
    };
    // PDF: en vez de elegir carpeta, se manda o se guarda en el celular
    window.guardarPDF = function (doc, nombre) { return N.guardarPDF(new Uint8Array(doc.output('arraybuffer')), nombre); };
    addEventListener('pageshow', function () { N.llegar(location.href); });

    // Teclado de números en los importes
    function teclado(raiz) {
        raiz.querySelectorAll && raiz.querySelectorAll('input:not([inputmode])').forEach(function (i) {
            var t = i.type;
            if (t === 'number' || (t === 'text' && (/^(monto|importe|precio|valor)/i.test(i.id) || i.matches('.nada')))) i.setAttribute('inputmode', 'decimal');
            i.setAttribute('autocomplete', 'off');
        });
    }
    addEventListener('DOMContentLoaded', function () {
        var ojo = document.getElementById('btnOjoUltimos'), panel = document.getElementById('regPanel');
        if (ojo && panel) {      // el ojo acompaña a la franja; si la lista está oculta, queda abajo del formulario
            var cab = panel.querySelector('.reg-ultimos-cab');
            var ubicar = function () { var d = panel.classList.contains('sin-ultimos') ? panel : cab; if (ojo.parentNode !== d) d.appendChild(ojo); };
            new MutationObserver(ubicar).observe(panel, { attributes: true, attributeFilter: ['class'] }); ubicar();
        }
        teclado(document);
        new MutationObserver(function (m) { m.forEach(function (x) { x.addedNodes.forEach(function (n) { if (n.nodeType === 1) teclado(n.parentNode || n); }); }); }).observe(document.body, { childList: true, subtree: true });
    });
})();
