import { marca } from '@novit/ui';
import type { MetadataRoute } from 'next';

/**
 * Manifiesto de la PWA instalable (HU-T13 #86, DF §4.13; CP-PRO-21): se instala con el nombre y el
 * ícono de la Escuela de Prevención y abre en Inicio del trabajador. El service worker (public/sw.js)
 * guarda lo necesario para ver los cursos descargados sin conexión (RN-PRO-07).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Escuela de Prevención · FeSeguros',
    short_name: 'Escuela de Prevención',
    description:
      'Capacitación en seguridad y salud en el trabajo de FeSeguros. Funciona sin señal.',
    lang: 'es-PE',
    start_url: '/inicio',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#FFFFFF',
    theme_color: marca.colores.primario,
    icons: [
      { src: '/iconos/icono-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/iconos/icono-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      {
        src: '/iconos/icono-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
