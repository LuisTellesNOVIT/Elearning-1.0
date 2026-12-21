# Mediciones de §11 (T-66 #385)

Miden los requisitos no funcionales de §11 que no caben en la CI: pantallas del trabajador en 3G y escala de Emifast. El control de 250 KB de JavaScript inicial sí corre en la CI (`scripts/verificar-js-inicial.mjs`), y las pruebas del trabajador en Firefox y WebKit corren en el flujo «Navegadores».

## Reglas

- Corren contra una base PostgreSQL propia y descartable. **Nunca** contra la base de Neon del `.env` ni contra la de calidad: la de escala crea 50 empresas y más de 16,000 usuarios.
- Usan el build de producción (`next start` y la API compilada), en puertos que no choquen con otros servidores locales.
- La de 3G limita la red y la CPU por CDP: solo en Chromium.

## Cómo correrlas

```sh
# 1. Base propia con la zona horaria UTC, las migraciones y la semilla.
#    pg_stat_statements es opcional: la de escala cuenta con él las sentencias SQL de cada lote.
export DATABASE_URL=postgresql://usuario@localhost:55440/novit
pnpm --filter @novit/db migrate:deploy
APP_ENTORNO=pruebas pnpm --filter @novit/db semilla

# 2. Build. La web fija el destino de /v1 al compilar: compílala con el puerto de la API.
pnpm turbo run build --filter=@novit/api
(cd apps/web && API_URL=http://localhost:4385 npx next build)

# 3. Mediciones (Playwright levanta la API y la web con las variables de la e2e).
cd e2e
export E2E_URL_API=http://localhost:4385 E2E_URL_WEB=http://localhost:3385 E2E_RENDIMIENTO=1
npx playwright test --project=rendimiento escala-emifast --workers=1
npx playwright test --project=rendimiento red-3g --workers=1
```

Los resultados quedan en `e2e/test-results/rendimiento/` (`red-3g.md`, `red-3g.json` y `escala-emifast.md`).

Variables:

| Variable                  | Por defecto | Uso                                                                                          |
| ------------------------- | ----------- | -------------------------------------------------------------------------------------------- |
| `E2E_REPETICIONES`        | 3           | Cargas medidas por pantalla y perfil (se informa la mediana).                                |
| `E2E_PANTALLAS`           | todas       | Rutas o nombres, separados por comas (`/rutas,Perfil`). T-86 (#445).                         |
| `E2E_VARIANTES`           | todas       | Red y CPU a medir: `3g-rapido-1`, `3g-rapido-4`, `3g-4`. T-86 (#445).                        |
| `E2E_DETALLE`             | —           | Con `1`, `red-3g.json` guarda cada solicitud de cada carga (URL, tipo, bytes, inicio y fin). |
| `E2E_ESCALA_EMPRESAS`     | 50          | Empresas que genera la prueba de escala.                                                     |
| `E2E_ESCALA_TRABAJADORES` | 200         | Trabajadores por empresa.                                                                    |

## Perfiles de red

La especificación no fija qué es «3G». Se miden los perfiles de Chrome DevTools:

| Perfil                                                                     | Bajada    | Subida   | Latencia por solicitud |
| -------------------------------------------------------------------------- | --------- | -------- | ---------------------- |
| 3G rápido («Slow 4G» en DevTools, antes «Fast 3G»; el de Lighthouse móvil) | 1,44 Mbps | 675 kbps | 562,5 ms               |
| 3G                                                                         | 400 kbps  | 400 kbps | 2 s                    |

El 3G rápido se mide con la CPU normal y con la CPU 4 veces más lenta (la de Lighthouse para un teléfono de gama media); el 3G, solo con la CPU 4 veces más lenta.
