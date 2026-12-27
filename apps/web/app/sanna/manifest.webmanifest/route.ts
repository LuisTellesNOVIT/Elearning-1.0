import { marcaPorClave } from '@novit/reglas';

/** Aplicación instalada de SANNA (T-173 #626): la de app/manifest.ts con su nombre, color e íconos. */
export const dynamic = 'force-static';

const m = marcaPorClave('sanna');
const icono = (archivo: string, lado: number, purpose = 'any') => ({
  src: `/iconos/${archivo}.png`,
  sizes: `${String(lado)}x${String(lado)}`,
  type: 'image/png',
  purpose,
});

export function GET() {
  return new Response(
    JSON.stringify({
      id: '/sanna',
      name: `${m.nombrePortal} · ${m.nombre}`,
      short_name: m.nombrePortal,
      description: 'Cursos de salud para ti y tu familia. Funciona sin señal.',
      lang: 'es-PE',
      start_url: '/inicio?marca=sanna',
      scope: '/',
      display: 'standalone',
      orientation: 'portrait',
      background_color: '#FFFFFF',
      theme_color: m.colores.primario,
      icons: [
        icono('sanna-192', 192),
        icono('sanna-512', 512),
        icono('sanna-512', 512, 'maskable'),
      ],
    }),
    { headers: { 'content-type': 'application/manifest+json' } },
  );
}
