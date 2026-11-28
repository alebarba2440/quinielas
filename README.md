# Quinielas en vivo

Web moderna que muestra los resultados de la quiniela **número por número, a medida que salen en el sorteo**, sin esperar el PDF del extracto oficial.

## Cómo funciona

```
 Operador mira el sorteo (TV / YouTube oficial)
        │  tipea cada número en /admin
        ▼
 server.js  ──guarda──▶ data/AAAA-MM-DD.json
        │
        │  Server-Sent Events (/api/stream)
        ▼
 Todos los visitantes ven el número aparecer al instante
```

- **Sitio público** (`/`): cabezas del día de todas las loterías, pestañas por sorteo (La Previa, La Primera, Matutina, Vespertina, Nocturna) y los 20 números de cada jurisdicción. Cada número nuevo aparece al instante y se resalta. Si se corta la conexión, reconecta solo y vuelve a traer todo.
- **Panel de carga** (`/admin`): protegido con clave. Se elige lotería y sorteo, y se tipean los números: con 4 cifras se publica y salta a la siguiente posición. También se pueden pegar los 20 juntos (por ejemplo, para corregir con el extracto oficial).
- **Sin dependencias**: solo Node 18 o superior.

## Probar en tu compu

```bash
ADMIN_PASSWORD=miclave npm start
# Abrí http://localhost:3000 y, en otra pestaña, http://localhost:3000/admin
```

## Publicar online (Render, gratis)

1. Entrá a https://render.com con tu cuenta de GitHub.
2. **New → Blueprint** y elegí este repositorio. Render lee `render.yaml`.
3. En **Environment** vas a ver `ADMIN_PASSWORD` (se genera sola; podés cambiarla).
4. Listo: te da una URL tipo `https://quinielas-en-vivo.onrender.com`.

> En el plan gratis el disco se borra en cada reinicio y el servicio "duerme" si nadie entra en 15 minutos. Sirve para probar. Para producción conviene un plan pago con disco persistente (`DATA_DIR`) o una base de datos.

## Variables de entorno

| Variable | Para qué | Por defecto |
|---|---|---|
| `ADMIN_PASSWORD` | Clave del panel `/admin` | `cambiame` |
| `PORT` | Puerto | `3000` |
| `DATA_DIR` | Carpeta donde se guardan los resultados | `./data` |

## API

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/config` | Loterías y sorteos |
| GET | `/api/resultados?fecha=AAAA-MM-DD` | Resultados del día |
| GET | `/api/stream` | Eventos en vivo (`numero`, `sorteo`) |
| POST | `/api/admin/numero` | `{jurisdiccion, sorteo, posicion, numero}` con `Authorization: Bearer <clave>` |
| POST | `/api/admin/sorteo` | `{jurisdiccion, sorteo, numeros: [20]}` |

Como la carga es por API, más adelante se puede sumar un script que lea los números de una fuente automática y los publique con `POST /api/admin/numero`, sin tocar el sitio.
