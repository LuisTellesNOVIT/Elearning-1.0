import type { NextConfig } from 'next';

/**
 * La web llama a la API en el mismo dominio, con rutas relativas `/v1/...` (sin CORS y con las
 * cookies del refresh en el mismo sitio). En Vercel lo resuelve el `vercel.json` de la raíz
 * (Services: `/v1/*` va al servicio «api»). En local, este rewrite reenvía `/v1/*` a la API.
 * El código de servidor usa `process.env.API_URL` (binding de Vercel; en local, la API local).
 */
const URL_API_LOCAL = process.env.API_URL ?? 'http://localhost:4000';

const configuracion: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  rewrites() {
    if (process.env.VERCEL) return Promise.resolve([]);
    return Promise.resolve([{ source: '/v1/:ruta*', destination: `${URL_API_LOCAL}/v1/:ruta*` }]);
  },
};

export default configuracion;
