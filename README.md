# Quinielas en vivo

Web que muestra los resultados de la quiniela **a medida que salen en el sorteo**, leyéndolos automáticamente de la fuente oficial. No hace falta esperar el PDF ni cargar nada a mano.

Se publica gratis con **GitHub Pages**: `https://alebarba2440.github.io/quinielas/`

## Cómo funciona

```
quiniela.loteriadelaciudad.gob.ar   (fuente oficial, publica todas las loterías)
        │  GitHub Actions la revisa cada 20 s durante cada sorteo
        ▼
docs/data/AAAA-MM-DD.json  ──commit──▶  GitHub Pages
        │
        ▼
La página revisa cada 20 s y muestra los números nuevos resaltados
```

- **Fuente**: la Lotería de la Ciudad publica en `quiniela.loteriadelaciudad.gob.ar/includes/resultados-data.php?sorteo=N` los 20 números de Ciudad, Buenos Aires, Santa Fe, Córdoba, Entre Ríos y Mendoza. El número de sorteo `N` sale de la lista de la página principal (o se calcula: 5 por día, de lunes a sábado).
- **Siempre con datos**: si hoy todavía no hubo sorteos, la página muestra el último día con resultados y cambia sola cuando salen los de hoy. El lector también completa los 2 días anteriores.
- **Actualización**: `.github/workflows/resultados.yml` arranca 15 minutos antes de cada sorteo (La Previa 10:15, La Primera 12:00, Matutina 15:00, Vespertina 18:00, Nocturna 21:00), revisa durante 50 minutos y guarda cada cambio.
- **Demora**: entre que sale un número y que aparece en la web pasan aproximadamente 1 a 2 minutos (lectura + publicación de GitHub Pages + revisión de la página). Los horarios programados de GitHub a veces arrancan unos minutos tarde.

## Activar GitHub Pages (una sola vez)

En el repo: **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main` / carpeta `/docs` → Save**.

## Correr a mano

```bash
npm run actualizar                        # una pasada para hoy
node scripts/actualizar.js --fecha 2026-11-27
node scripts/actualizar.js --vigilar 50   # revisa durante 50 minutos
npm test
```

También se puede lanzar desde GitHub: **Actions → Resultados en vivo → Run workflow**.

## Pendiente

- **Oro (Montevideo)**: la fuente de la Lotería de la Ciudad no lo publica. Hay que sumar la fuente uruguaya.
