/** Nombre, manifiesto e íconos de la aplicación instalada, por marca (T-173 #626). */
import type { MarcaPortal } from '@novit/reglas';
import type { Metadata } from 'next';

interface AppInstalada {
  manifiesto: string;
  icono: string;
  iconoApple: string;
}

const BASE: AppInstalada = {
  manifiesto: '/manifest.webmanifest',
  icono: '/iconos/icono-192.png',
  iconoApple: '/iconos/apple-touch-icon.png',
};
const POR_MARCA: Readonly<Record<string, AppInstalada | undefined>> = {
  sanna: {
    manifiesto: '/sanna/manifest.webmanifest',
    icono: '/iconos/sanna-192.png',
    iconoApple: '/iconos/sanna-apple-touch-icon.png',
  },
  grandia: {
    manifiesto: '/grandia/manifest.webmanifest',
    icono: '/iconos/grandia-192.png',
    iconoApple: '/iconos/grandia-apple-touch-icon.png',
  },
};

export const appDe = (clave: string): AppInstalada => POR_MARCA[clave] ?? BASE;

/** Metadatos de las páginas propias de una marca (su login y su landing), ya en el HTML. */
export function metadatosDeMarca(m: MarcaPortal): Metadata {
  const app = appDe(m.clave);
  return {
    applicationName: m.nombrePortal,
    appleWebApp: { capable: true, title: m.nombrePortal, statusBarStyle: 'default' },
    manifest: app.manifiesto,
    icons: {
      icon: [{ url: app.icono, sizes: '192x192', type: 'image/png' }],
      apple: [{ url: app.iconoApple, sizes: '180x180' }],
    },
    ...(m.tipo === 'iafas'
      ? { description: 'Cursos cortos de salud para los afiliados y sus familias.' }
      : {}),
  };
}
