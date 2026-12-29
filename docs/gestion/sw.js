// Guarda la app entera en el celular: abre sin internet. Los datos de la agencia NO pasan por acá.
const CACHE = 'mq-1.0.0-75d9af33fa';
const LISTA = {"./app.js":"401e115efa2243b6","./icono-180.png":"9771b5c2e8a42fce","./icono-192.png":"aca095daa2f601ee","./icono-512-lleno.png":"38c4bdd86877cd41","./icono-512.png":"c2b1edc107a1ed1d","./index.html":"8fbce66865246811","./inicio.css":"a37b04479431e6e5","./logo.png":"92b3b3bb3467c6c8","./manifest.webmanifest":"6f4a13893af9bc8f","./p/assets/fondo.png":"278dca029562ca21","./p/assets/fonts/inter-latin-wght-normal.woff2":"7607354f1c7c3aff","./p/assets/fonts/montserrat-latin-wght-normal.woff2":"06b16db7a969135d","./p/assets/fonts/nunito-latin-wght-italic.woff2":"6cfcc3786d5ba3b5","./p/assets/fonts/nunito-latin-wght-normal.woff2":"ba344451eab25b21","./p/assets/fonts/open-sans-latin-wght-normal.woff2":"d8e4fe0452aa2076","./p/assets/fonts/poppins-latin-400-normal.woff2":"7d93459d86585bfc","./p/assets/fonts/poppins-latin-600-normal.woff2":"f4e80d9dfd374d02","./p/assets/fonts/poppins-latin-700-normal.woff2":"9338e65fc077355c","./p/assets/fonts/poppins-latin-800-normal.woff2":"60bf0aba6526436f","./p/assets/fonts/quicksand-latin-wght-normal.woff2":"2add7d60b1cd2ab8","./p/assets/fonts/raleway-latin-wght-normal.woff2":"b1bef1f03a77a36f","./p/assets/fonts/roboto-latin-wght-normal.woff2":"1404ca348bd75ef8","./p/assets/fonts/rubik-latin-wght-normal.woff2":"691cd1d9b4c0cdf3","./p/assets/libs/chart.umd.min.js":"48444a82d4edcb5b","./p/assets/libs/fontawesome/css/all.min.css":"e2b76f3a6bda64a8","./p/assets/libs/fontawesome/webfonts/fa-brands-400.ttf":"523dc72caa42687c","./p/assets/libs/fontawesome/webfonts/fa-regular-400.ttf":"e47616185481b0ec","./p/assets/libs/fontawesome/webfonts/fa-solid-900.ttf":"1c210c134c340a11","./p/assets/libs/fontawesome/webfonts/fa-v4compatibility.ttf":"a77fc4d94850e5a9","./p/assets/libs/jspdf.plugin.autotable.min.js":"23aa87399c6e353b","./p/assets/libs/jspdf.umd.min.js":"98ccf17aa10c20bb","./p/assets/logo-mundoquiniela.png":"0da3d9c36e5399d9","./p/barba.css":"e7d8227862c504d1","./p/caja.html":"bd90af0a8a8f230b","./p/comisiones.html":"950ba8eb9231d37f","./p/config.html":"44dfbf9bdf46c424","./p/control-cliente.html":"35506d2d14ef8d04","./p/diferencias.html":"3350b127721b6774","./p/estadisticas.html":"f5d2da9c20093700","./p/fijos.html":"3797cd0666cbc1e9","./p/fuente.css":"a44e30c1378319fc","./p/index.html":"fab39209fc642340","./p/licencia.html":"1915e1d803eb36f7","./p/modal-barba.js":"9616a869d46d93ae","./p/movil.css":"14debc7474a18bae","./p/movil.js":"5cf0840a492696db","./p/pagoscentro.html":"7087aae9b920c9e4","./p/personalizar.js":"d88314dde9bd58ef","./p/sonidos.js":"b7d87520b372c361","./p/tutorial.js":"553f9a371159e1da","./sql-wasm.wasm":"6918fd54c1192011"};
self.addEventListener('install', e => e.waitUntil(bajar()));
// Cada archivo se comprueba con su huella: si la subida quedó a medias no se instala nada y se prueba la próxima vez
async function bajar() {
    const c = await caches.open(CACHE);
    try {
        await Promise.all(Object.keys(LISTA).map(async u => {
            const r = await fetch(u, { cache: 'reload' });
            if (!r.ok) throw new Error(u + ' ' + r.status);
            const h = new Uint8Array(await crypto.subtle.digest('SHA-256', await r.clone().arrayBuffer()));
            if ([...h.slice(0, 8)].map(b => b.toString(16).padStart(2, '0')).join('') !== LISTA[u]) throw new Error('Versión a medias: ' + u);
            await c.put(u, r);
        }));
    } catch (x) { await caches.delete(CACHE); throw x; }
}
self.addEventListener('message', e => { if (e.data === 'usar') self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k.startsWith('mq-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
    if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
    e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || (e.request.url === self.registration.scope ? caches.match('./index.html') : null)).then(r => r || fetch(e.request)));
});
