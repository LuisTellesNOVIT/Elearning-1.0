import { marcaPorClave } from '@novit/reglas';

/** Aplicación instalada de Grandia (T-178 #634): la de app/manifest.ts con su nombre, color e íconos. */
export const dynamic = 'force-static';

const m = marcaPorClave('grandia');
const icono = (archivo: string, lado: number, purpose = 'any') => ({
  src: `/iconos/${archivo}.png`,
  sizes: `${String(lado)}x${String(lado)}`,
  type: 'image/png',
  purpose,
});

export function GET() {
  return new Response(
    JSON.stringify({
      id: '/grandia',
      name: `${m.nombrePortal} · ${m.nombre}`,
      short_name: m.nombrePortal,
      description: 'Cursos de seguridad y salud en el trabajo. Funciona sin señal.',
      lang: 'es-PE',
      start_url: '/inicio?marca=grandia',
      scope: '/',
      display: 'standalone',
      orientation: 'portrait',
      background_color: '#FFFFFF',
      theme_color: m.colores.primario,
      icons: [
        icono('grandia-192', 192),
        icono('grandia-512', 512),
        icono('grandia-512', 512, 'maskable'),
      ],
    }),
    { headers: { 'content-type': 'application/manifest+json' } },
  );
}
